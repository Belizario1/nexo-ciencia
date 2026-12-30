import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {dirname,join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

const repo=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const compiled=join(repo,'experiments','runtime','explorer-compiled');
execFileSync(process.execPath,[join(repo,'apps/web/node_modules/typescript/bin/tsc'),'--ignoreConfig','--target','es2022','--module','esnext','--moduleResolution','bundler','--outDir',compiled,join(repo,'apps/web/src/features/explorer/exploration.ts'),join(repo,'apps/web/src/features/routes/model.ts'),join(repo,'apps/web/src/services/navigation.ts'),'--skipLibCheck'],{cwd:repo,stdio:'inherit'});
function dataModule(source){return 'data:text/javascript;base64,'+Buffer.from(source).toString('base64');}
const model=dataModule(readFileSync(join(compiled,'features/atlas/model.js'),'utf8'));
const source=readFileSync(join(compiled,'features/explorer/exploration.js'),'utf8').replace("'../atlas/model'","'"+model+"'");
const {createExploration,visibleGraph,toggleBranch,togglePin,setRoot,suggestedNodes,persistExploration,readExploration}=await import(dataModule(source));
const {routeView,isSavedRoute,savedRouteKey}=await import(dataModule(readFileSync(join(compiled,'features/routes/model.js'),'utf8')));
const raw=execFileSync(join(repo,'.venv/Scripts/python.exe'),['-c','import json; from apps.api.app.repository import project,SOURCE; from apps.api.app.algorithms import SearchEngine; from apps.api.app.graph import AtlasGraph; print(json.dumps(AtlasGraph(SearchEngine(project(SOURCE))).public(),ensure_ascii=False))'],{cwd:repo,encoding:'utf8',env:{...process.env,PYTHONUTF8:'1'}});
const graph=JSON.parse(raw);
const known=new Set(graph.nodes.map(n=>n.research.id));
const canonical=e=>[e.source,e.target].sort().join('|');
const edgeMap=new Map(graph.edges.map(e=>[canonical(e),e]));
const initial=createExploration(graph);

function verify(state){
  const view=visibleGraph(graph,state);
  assert.equal(view.ids.length,new Set(view.ids).size);
  assert.equal(view.edges.length,new Set(view.edges.map(canonical)).size);
  assert(view.ids.every(id=>known.has(id)));
  for(const e of view.edges){assert.deepEqual(e,edgeMap.get(canonical(e)));assert(view.ids.includes(e.source)&&view.ids.includes(e.target));}
  for(let i=0;i<view.ids.length;i++)for(let j=i+1;j<view.ids.length;j++){
    const a=state.positions[view.ids[i]],b=state.positions[view.ids[j]];
    const aCenter=view.ids[i]===state.root,bCenter=view.ids[j]===state.root;
    const width=((aCenter?290:270)+(bCenter?290:270))/2,height=((aCenter?225:145)+(bCenter?225:145))/2;
    assert(Math.abs(a.x-b.x)>=width || Math.abs(a.y-b.y)>=height);
  }
  return view;
}
test('real catalogue and deterministic suggested central node',()=>{
  assert.equal(graph.nodes.length,150);assert.equal(graph.edges.length,380);
  assert.equal(initial.root,suggestedNodes(graph)[0].research.id);
  assert.equal(verify(initial).ids.length,6);
  assert.deepEqual(initial,createExploration(graph));
});
test('expansion preserves all existing positions and deduplicates real edge weights',()=>{
  let state=initial;
  const initialIds=verify(initial).ids;
  for(const id of initialIds.slice(1))state=toggleBranch(graph,state,id);
  const view=verify(state);
  assert(view.ids.length>initialIds.length);
  for(const id of initialIds)assert.deepEqual(state.positions[id],initial.positions[id]);
});
test('collapse removes unreachable branches, preserving pinned research',()=>{
  const first=verify(initial).ids.find(id=>id!==initial.root&&verify(toggleBranch(graph,initial,id)).ids.length>6);
  assert(first);
  let state=toggleBranch(graph,initial,first);
  const added=verify(state).ids.find(id=>!verify(initial).ids.includes(id));
  assert(added);
  state=togglePin(graph,state,added);
  state=toggleBranch(graph,state,first);
  assert(verify(state).ids.includes(added));
  state=togglePin(graph,state,added);
  assert(!verify(state).ids.includes(added));
});
test('new centre, pinned records remain and isolated research is reachable',()=>{
  const pinned=verify(initial).ids[1];
  const isolated=graph.nodes.find(n=>n.degree===0).research.id;
  const next=setRoot(graph,togglePin(graph,initial,pinned),isolated);
  assert.equal(next.root,isolated);
  assert(verify(next).ids.includes(isolated));
  assert(verify(next).ids.includes(pinned));
});
test('an unclassified research is still explorable',()=>{
  const node=graph.nodes.find(n=>n.group==='other'&&n.degree>0);
  assert(node);
  const visible=verify(createExploration(graph,node.research.id));
  assert(visible.ids.length>1);
});
test('local storage adapter round trips map, and rejects invalid IDs',()=>{
  const storage=new Map();
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:key=>storage.get(key)??null,setItem:(key,value)=>storage.set(key,value)}});
  const state=togglePin(graph,initial,verify(initial).ids[1]);
  assert(persistExploration(state));
  assert.deepEqual(readExploration(graph),state);
  storage.set('nexo-explorer-004b-v1',JSON.stringify({...state,expanded:[...state.expanded,'fake'],pinned:[...state.pinned,'fake']}));
  assert.deepEqual(readExploration(graph),state);
  delete globalThis.localStorage;
});
test('progressive traversal has unique nodes, nonoverlapping slots and original weights',()=>{
  let state=initial;
  const start=performance.now();
  for(let i=0;i<30;i++){
    const next=verify(state).ids.find(id=>!state.expanded.includes(id));
    if(!next)break;
    state=toggleBranch(graph,state,next);
  }
  const view=verify(state);
  assert(view.ids.length>6);
  console.log('real graph progressive exploration:',view.ids.length,'nodes,',view.edges.length,'edges,',Math.round(performance.now()-start),'ms');
});


test('route view retains actual path edges and isolated endpoints without fabricating connections',()=>{
  const edge=graph.edges[0];
  const path={nodes:[edge.source,edge.target],steps:[{...edge,cost:1-edge.weight}],hops:1,cost:1-edge.weight,average_similarity:edge.weight};
  const view=routeView(path,[edge.source,edge.target]);
  assert.deepEqual(view.graph.edges,path.steps);
  assert.deepEqual(view.graph.ids,path.nodes);
  assert.notDeepEqual(view.state.positions[edge.source],view.state.positions[edge.target]);
  const missing=routeView(null,[edge.source,edge.target]);
  assert.equal(missing.graph.edges.length,0);
  assert.deepEqual(missing.graph.ids,path.nodes);
});

test('saved routes validate the directed path and distinguish algorithms',()=>{
  const edge=graph.edges[0];
  const route={origin:edge.source,destination:edge.target,algorithm:'bfs',nodes:[edge.source,edge.target],hops:1,cost:1-edge.weight,average_similarity:edge.weight};
  assert(isSavedRoute(JSON.parse(JSON.stringify(route))));
  assert.notEqual(savedRouteKey(route),savedRouteKey({...route,algorithm:'dijkstra'}));
  assert(!isSavedRoute({...route,cost:Infinity}));
  assert(!isSavedRoute({...route,nodes:[edge.source,edge.source]}));
  assert(!isSavedRoute({...route,hops:0}));
});


test('app links reproduce persistent research and route identifiers without unrelated query parameters', async()=>{
  const {absoluteAppLink,detailLink,routeLink}=await import(dataModule(readFileSync(join(compiled,'services/navigation.js'),'utf8')));
  const base='https://nexo.example/app/?token=discard#atlas';
  const edge=graph.edges[0];
  const detail=new URL(absoluteAppLink(detailLink(edge.source),base));
  assert.equal(detail.search,'');
  assert.equal(detail.pathname,'/app/');
  assert.equal(new URLSearchParams(detail.hash.split('?')[1]).get('id'),edge.source);
  const route=new URL(absoluteAppLink(routeLink(edge.source,edge.target,'dijkstra'),base));
  const params=new URLSearchParams(route.hash.split('?')[1]);
  assert.deepEqual([params.get('route'),params.get('origin'),params.get('destination'),params.get('algorithm')],['1',edge.source,edge.target,'dijkstra']);
});
