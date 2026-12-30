import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';

const root = dirname(fileURLToPath(import.meta.url));
const dist = join(root, '..', 'apps', 'web', 'dist');
const worker = await readFile(join(dist, 'service-worker.js'), 'utf8');
const manifest = JSON.parse(await readFile(join(dist, 'manifest.webmanifest'), 'utf8'));
const asset = '/assets/' + (await readdir(join(dist,'assets'))).find(name=>name.endsWith('.js'));

function workerHarness() {
  const listeners = new Map();
  const stored = new Map();
  const deleted = [];
  const fetched = [];
  let skip = false;
  let claimed = false;
  let unavailable = false;
  const origin='https://nexo.example';
  const key = request => typeof request === 'string' ? new URL(request,origin).href : request.url;
  const cache = {
    addAll: async paths => { for(const path of paths) stored.set(key(path),{name:path}); },
    match: async request => stored.get(key(request)),
    put: async (request,response) => { stored.set(key(request),response); },
  };
  const fakeResponse = {ok:true,type:'basic',redirected:false,clone(){return this;}};
  runInNewContext(worker,{
    URL,Response,
    self:{
      location:{origin},
      addEventListener:(type,handler)=>listeners.set(type,handler),
      clients:{claim:async()=>{claimed=true;}},
      skipWaiting:async()=>{skip=true;},
    },
    caches:{
      open:async()=>cache,
      keys:async()=>['nexo-static-anterior','unrelated-app'],
      delete:async name=>{deleted.push(name);return true;},
    },
    fetch:async (request,options)=>{fetched.push({request,options});if(unavailable)throw Error('offline');return fakeResponse;},
  });
  async function dispatch(type,data={}){
    let result;
    const event={...data,waitUntil:promise=>{result=promise;},respondWith:promise=>{result=promise;}};
    listeners.get(type)(event);return result;
  }
  return {dispatch,stored,deleted,fetched,get skip(){return skip;},get claimed(){return claimed;},offline:()=>{unavailable=true;},origin};
}
test('manifest declares required installation icons with actual PNG dimensions',async()=>{
  assert.equal(manifest.display,'standalone');
  assert.equal(manifest.start_url,'/#descubrir');
  for(const icon of manifest.icons){
    const bytes=await readFile(join(dist,icon.src.slice(1)));
    const [width,height]=icon.sizes.split('x').map(Number);
    assert.equal(bytes.readUInt32BE(16),width);
    assert.equal(bytes.readUInt32BE(20),height);
  }
  assert(manifest.icons.some(icon=>icon.purpose==='maskable'));
});
test('service worker precaches only offline resources, retires only own old versions and waits for explicit update',async()=>{
  const h=workerHarness();
  await h.dispatch('install');
  assert.deepEqual([...h.stored.keys()].sort(),['/brand.svg','/favicon.svg','/offline.html','/offline.js'].map(path=>new URL(path,h.origin).href).sort());
  assert.equal(h.skip,false);
  await h.dispatch('activate');
  assert.deepEqual(h.deleted,['nexo-static-anterior']);
  assert(h.claimed);
  await h.dispatch('message',{data:{type:'SKIP_WAITING'}});
  assert(h.skip);
});
test('API and unknown or external requests are never handled or added to cache',async()=>{
  const h=workerHarness();
  for(const url of ['/api/atlas','/api/routes?origin=a&destination=b','/data/local/records.jsonl','/private/token','https://third.example/asset']){
    assert.equal(await h.dispatch('fetch',{request:{url:new URL(url,h.origin).href,method:'GET',mode:'cors'}}),undefined);
  }
  assert.equal(h.stored.size,0);
  assert.equal(h.fetched.length,0);
});
test('static resources are cached lazily and navigation remains network-only with offline fallback',async()=>{
  const h=workerHarness();await h.dispatch('install');
  const request={url:new URL(asset,h.origin).href,method:'GET',mode:'cors'};
  await h.dispatch('fetch',{request});
  await h.dispatch('fetch',{request});
  assert.equal(h.fetched.length,1);
  const navigation={url:h.origin+'/#atlas',method:'GET',mode:'navigate'};
  await h.dispatch('fetch',{request:navigation});
  assert.equal(h.fetched.at(-1).options.cache,'no-store');
  assert(!h.stored.has(navigation.url));
  h.offline();
  assert.equal((await h.dispatch('fetch',{request:navigation})).name,'/offline.html');
});
test('production entry does not preload legacy deck.gl or peer page chunks and no private data files are emitted', async()=>{
  const html=await readFile(join(dist,'index.html'),'utf8');
  assert(!html.includes('legacy-deck-'));
  assert(!html.includes('AtlasRenderer-'));
  assert(!html.includes('ResearchDetail-'));
  assert(!html.includes('LibraryPage-'));
  assert(!html.includes('Atlas-'));
  const files=await readdir(dist,{recursive:true});
  assert(files.every(name=>!/(\.env|\.sqlite|\.jsonl|records\.json|data[\\/]local)/i.test(name)));
});
