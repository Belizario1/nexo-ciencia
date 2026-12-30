import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";
const routeURL=new URL("../docs/design/prototypes/immersive/route.js",import.meta.url);
const fixtureURL=new URL("../docs/design/prototypes/workspace/fixture.js",import.meta.url);
const source=await readFile(routeURL,"utf8");
const fixture=await readFile(fixtureURL,"utf8");
const context={};
runInNewContext(source+"\n"+fixture+"\nglobalThis.fixture=NEXO_FIXTURE;",context);
const {documents,edges}=context.fixture;
const shortest=(a,b)=>context.NexoRoutes.shortestPath(documents,edges,a,b);
test("known synthetic bridge uses three minimum-hop edges",()=>{
  const result=shortest("DEMO-01","DEMO-22");
  assert.equal(result.hops,3);
  assert.deepEqual([...result.nodes],["DEMO-01","DEMO-05","DEMO-21","DEMO-22"]);
  for(let i=0;i<result.edges.length;i++){
    const e=result.edges[i];assert(e.weight>=.35);assert.equal(e.type,"synthetic_tfidf_cosine");
    assert(new Set([e.source,e.target]).has(result.nodes[i]));
    assert(new Set([e.source,e.target]).has(result.nodes[i+1]));
  }
});
test("disconnected pair returns no path",()=>assert.equal(shortest("DEMO-04","DEMO-19"),null));
test("unknown IDs rejected and same endpoint gives zero hops",()=>{
  assert.equal(shortest("UNKNOWN","DEMO-01"),null);
  assert.equal(shortest("DEMO-01","DEMO-01").hops,0);
});
test("direct edge is preferred to indirect chains",()=>{
  const e=edges[0];assert.equal(shortest(e.source,e.target).hops,1);
});
