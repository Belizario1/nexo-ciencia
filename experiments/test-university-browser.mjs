// Render the real React app in a fresh headless browser. Only transport is
// replaced: the response bodies come from FastAPI through browser_api_bridge.
import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { pathToFileURL } from 'node:url';

const repo = resolve(import.meta.dirname, '..');
const web = join(repo, 'apps/web');
const packages = createRequire(join(web, 'package.json'));
const { build } = await import(pathToFileURL(packages.resolve('vite')).href);
const react = (await import(pathToFileURL(packages.resolve('@vitejs/plugin-react')).href)).default;
const temp = await mkdtemp(join(tmpdir(), 'nexo-browser-'));
const edge = process.env.EDGE_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';

async function capture() {
  const python = process.env.NEXO_PYTHON || join(repo, '.venv', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python');
  const bridge = spawn(python, ['-u', '-m', 'experiments.browser_api_bridge'], {
    cwd: repo, windowsHide: true, env: { ...process.env, PYTHONUTF8: '1' }, stdio: ['pipe', 'pipe', 'inherit'],
  });
  const lines = createInterface({ input: bridge.stdout });
  const responses = {};
  async function get(path) {
    const next = once(lines, 'line');
    bridge.stdin.write(JSON.stringify({ id: 1, path }) + '\n');
    const response = JSON.parse((await next)[0]);
    if (response.status !== 200) throw Error('Error de API en ' + path);
    return responses[path] = JSON.parse(response.body);
  }
  try {
    const discovery = await get('/api/discover');
    const atlas = await get('/api/atlas');
    for (const u of discovery.universities) {
      const result = await get('/api/search?q=&university=' + u.id + '&category=&school=&sort=relevance&limit=16&offset=0');
      await get('/api/research?' + new URLSearchParams({id: result.items[0].id}));
    }
    const docs = new Map(atlas.nodes.map(n => [n.research.id, n.research]));
    const pair = atlas.edges.filter(e => docs.get(e.source).university_id !== docs.get(e.target).university_id)
      .sort((a,b) => b.weight-a.weight || a.source.localeCompare(b.source))[0];
    await get('/api/routes?' + new URLSearchParams({origin: pair.source, destination: pair.target}));
    return responses;
  } finally {
    bridge.stdin.end();
  }
}

// Executed inside the test document at both viewport sizes.
async function check() {
  const one = selector => document.querySelector(selector);
  const all = selector => [...document.querySelectorAll(selector)];
  const assert = (ok, label) => { if (!ok) throw Error(label); };
  async function until(predicate, name) {
    for (let i = 0; i < 150; i++) {
      if (predicate()) return;
      await new Promise(resolve => setTimeout(resolve, 15));
    }
    throw Error(name + ' ' + (window.testError || window.missing || document.body.innerText.slice(0,100)));
  }
  const change = (element, value) => {
    element.value = value;
    element.dispatchEvent(new Event('change', {bubbles:true}));
  };
  function fits() {
    if (document.documentElement.scrollWidth <= innerWidth + 1) return;
    const large = all('body *').filter(e => e.getBoundingClientRect().right > innerWidth + 1);
    throw Error('Desborde en ' + location.hash + ' ' + large.slice(0,8)
      .map(e => (e.className || e.tagName) + ':' + Math.round(e.getBoundingClientRect().right)).join(', '));
  }
  const universities = window.responses['/api/discover'].universities;
  assert(universities.length === 7, 'Falta la muestra de siete universidades');
  await until(() => one('.university-options'), 'Buscador');
  for (const u of universities) {
    all('.university-options button').find(b => b.title === u.name).click();
    await until(() => one('.research-meta strong')?.title === u.name, u.label);
    assert(one('.university-source a').href === u.repository_url, 'Repositorio ' + u.label);
    assert(parseInt(one('.result-count').textContent) === u.count, 'Recuento ' + u.label);
    assert(all('.research-meta strong').every(el => el.textContent === u.label), 'Mezcla de resultados');
    fits();
    const link = one('.research-title');
    const record = window.responses['/api/research?' + link.hash.split('?')[1]];
    link.click();
    await until(() => one('.detail-main h1')?.textContent === record.title, 'Ficha ' + u.label);
    assert(one('.source-panel dd a').textContent === u.name, 'Atribución ' + u.label);
    assert(one('.detail-actions a.primary').href === record.original_url, 'Enlace ' + u.label);
    assert((one('.source-panel a[href*="alicia.concytec"]')?.href ?? null) === record.alicia_url, 'ALICIA ' + u.label);
    fits();
    one('.back-link').click();
    await until(() => one('.university-options button[aria-pressed=true]')?.title === u.name, 'Volver ' + u.label);
  }
  location.hash = 'atlas';
  await until(() => one('.atlas-area-card'), 'Atlas');
  for (const u of universities) {
    change(one('.university-select select'), u.id);
    await until(() => all('.atlas-area-card small').reduce((s,e) => s + parseInt(e.textContent),0) === u.count, 'Áreas ' + u.label);
    fits();
    one('.atlas-area-card').click();
    await until(() => one('.explorer-result small'), 'Resultados del Atlas');
    assert(all('.explorer-result small').every(el => el.textContent.startsWith(u.label + ' ·')), 'Área ' + u.label);
    one('.explorer-drawer-head button').click();
    await until(() => one('.atlas-overview .university-select select'), 'Cerrar selector');
  }
  one('[title="Explorar investigación"]').click();
  await until(() => one('.focus-school'), 'Vista de investigación');
  assert(one('.focus-school').textContent.startsWith(universities.at(-1).label), 'La ficha del Atlas ignora la universidad elegida');
  one('.focus-breadcrumb button').click();
  await until(() => one('.atlas-overview .university-select select'), 'Volver al Atlas');
  change(one('.university-select select'), 'uni');
  await until(() => one('.university-select select').value === 'uni', 'Elegir UNI');
  one('[title="Mapa de conexiones"]').click();
  await until(() => one('.knowledge-card.central .knowledge-school'), 'Mapa');
  assert(one('.knowledge-card.central .knowledge-school').textContent === 'UNI', 'Centro del mapa');
  one('[title="Panorama"]').click();
  await until(() => one('.atlas-overview .university-select select'), 'Volver del mapa');
  change(one('.university-select select'), 'unsa');
  await until(() => one('.university-select select').value === 'unsa', 'Elegir UNSA');
  one('.route-toggle').click();
  await until(() => one('.route-endpoint strong'), 'Abrir rutas');
  assert(one('.route-endpoint strong').textContent.endsWith(' · UNSA'), 'Origen incorrecto');
  one('[title="Panorama"]').click();
  await until(() => one('.atlas-overview .university-select select'), 'Volver de rutas');
  change(one('.university-select select'), '');
  one('.explorer-toolbar-actions button:nth-child(2)').click();
  await until(() => one('.interdisciplinary-pair'), 'Conexiones');
  const atlas = window.responses['/api/atlas'];
  const pairCount = () => parseInt(one('.explorer-result-count').textContent);
  const docs = new Map(atlas.nodes.map(n => [n.research.id, n.research]));
  assert(pairCount() === atlas.interuniversity_connections, 'Número de conexiones entre universidades');
  for (const u of universities) {
    const expected = atlas.edges.filter(e => {
      const a = docs.get(e.source).university_id, b = docs.get(e.target).university_id;
      return a !== b && (a === u.id || b === u.id);
    }).length;
    change(one('.university-select select'), u.id);
    await until(() => pairCount() === expected, 'Conexiones de ' + u.label);
    assert(all('.interdisciplinary-pair').every(p => [...p.querySelectorAll('small')].some(
      el => el.textContent.split(' · ')[0] === u.label)), 'Universidad ausente en la conexión');
  }
  const type = one('.explorer-drawer select');
  change(type, 'schools');
  await until(() => pairCount() === atlas.interdisciplinary_connections, 'Conexiones entre escuelas');
  assert(all('.interdisciplinary-pair small').every(el => el.textContent.startsWith('UNA Puno · ')),
    'Se atribuyó una escuela a un registro sin ese dato');
  change(type, 'universities');
  await until(() => pairCount() === atlas.interuniversity_connections, 'Restablecer universidades');
  const pairs = all('.interdisciplinary-pair');
  assert(pairs.every(p => {
    const [a,b] = [...p.querySelectorAll('small')].map(el => el.textContent.split(' · ')[0]);
    return a && b && a !== b;
  }), 'Conexiones dentro de la misma universidad');
  pairs[0].querySelector('.button').click();
  await until(() => one('.route-comparison'), 'Comparar rutas');
  assert(all('.route-endpoint strong').every(el => el.textContent.includes(' · ')), 'Extremos sin universidad');
  one('.route-result-option.dijkstra').click();
  await until(() => one('.route-result-option.dijkstra[aria-pressed=true]'), 'Elegir Dijkstra');
  assert(all('.route-path-node small').length >= 2, 'Falta la procedencia de los pasos de la ruta');
  fits();
  return universities.length + ' universidades, fichas, filtros y rutas a ' + innerWidth + 'px';
}

try {
  const [responses] = await Promise.all([capture(), build({
    root: web, configFile: false, publicDir: false, plugins: [react()], logLevel: 'error',
    define: { 'process.env.NODE_ENV': '"production"' },
    build: { outDir: temp, emptyOutDir: false, lib: {
      entry: join(web, 'src/main.tsx'), name: 'NexoTest', formats: ['iife'],
      fileName: () => 'app.js', cssFileName: 'app',
    }, rolldownOptions: { output: { codeSplitting: false } } },
  })]);
  // Absolute public paths have no HTTP origin in this offline test.
  const bundle = join(temp, 'app.js');
  let script = await readFile(bundle, 'utf8');
  for (const asset of ['brand.svg', 'institution/escudo-una.png', 'institution/ingenieria-sistemas.svg']) {
    const data = await readFile(join(web, 'public', asset), 'base64');
    const mime = asset.endsWith('.svg') ? 'image/svg+xml' : 'image/png';
    script = script.replaceAll('/' + asset, 'data:' + mime + ';base64,' + data);
  }
  await writeFile(bundle, script);
  await writeFile(join(temp, 'responses.js'), 'window.responses=' + JSON.stringify(responses));
  await writeFile(join(temp, 'check.html'), `<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="app.css">
    <div id="root"></div><script src="responses.js"></script><script>
    window.onerror = message => { window.testError=message; parent.postMessage('ERROR ' + message, '*'); };
    window.fetch = async url => {
      if (!(url in responses)) { window.missing=url; throw Error('No response: '+url); }
      return new Response(JSON.stringify(responses[url]), { headers: {'Content-Type':'application/json'} });
    };
    </script><script src="app.js"></script><script>
    (${check})().then(result => parent.postMessage('OK '+result, '*'))
      .catch(err => parent.postMessage('ERROR '+err.message, '*'));
    </script>`);
  for (const width of [1366, 390]) {
    const file = join(temp, 'test.html');
    await writeFile(file, `<!doctype html><output>Pendiente</output>
      <script>onmessage = e => { if (e.source === frames[0]) document.querySelector('output').textContent=e.data; }</script>
      <iframe width="${width}" height="844" src="check.html#descubrir"></iframe>`);
    const dom = execFileSync(edge, ['--headless=new', '--no-first-run', '--disable-extensions',
      '--user-data-dir=' + join(temp, 'profile'), '--virtual-time-budget=18000', '--dump-dom',
      pathToFileURL(file).href], {encoding:'utf8', windowsHide:true, timeout:60000});
    const result = dom.match(/<output>(.*?)<\/output>/)?.[1];
    if (!result?.startsWith('OK ')) throw Error(width + 'px · ' + result);
    console.log(result);
  }
} finally {
  await rm(temp, {recursive:true, force:true, maxRetries:3});
}
