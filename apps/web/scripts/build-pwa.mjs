import { readFile, readdir, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const web = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const dist = join(web, 'dist');
const template = await readFile(join(web, 'scripts', 'service-worker.template.js'), 'utf8');
const assets = (await readdir(join(dist, 'assets'), { withFileTypes: true }))
  .filter(entry => entry.isFile())
  .map(entry => '/assets/' + entry.name)
  .sort();
const icons = (await readdir(join(dist, 'icons'), { withFileTypes: true }))
  .filter(entry => entry.isFile())
  .map(entry => '/icons/' + entry.name)
  .sort();
const allowed = [...assets, ...icons, '/manifest.webmanifest', '/brand.svg', '/favicon.svg'];
const hash = createHash('sha256').update(template);
for (const path of [...allowed, '/offline.html', '/offline.js', '/index.html']) {
  hash.update(path).update(await readFile(join(dist, path.slice(1))));
}
const version = hash.digest('hex').slice(0, 16);
const worker = template.replace('__VERSION__', JSON.stringify(version))
  .replace('__STATIC_ASSETS__', JSON.stringify(allowed));
await writeFile(join(dist, 'service-worker.js'), worker);
console.log('PWA version ' + version + ' · ' + allowed.length + ' public static assets eligible for cache');
