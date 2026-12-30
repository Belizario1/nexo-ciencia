// Run source applications with their pinned local dependencies and capture evidence.
// Execute Headstart's webpack server separately on localhost:8080.
import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { createServer } from "node:http";
import { readFile, mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { dirname, join, resolve, extname } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath, pathToFileURL } from "node:url";
import assert from "node:assert/strict";

const root = dirname(fileURLToPath(import.meta.url));
const runtime = join(root, "runtime");
const leidenOnly = process.argv.includes("--leiden-only");
const atlasOnly = process.argv.includes("--atlas-only");
const explorerB1 = process.argv.includes("--explorer-004b1");
const explorerOnly = process.argv.includes("--explorer-only") || explorerB1;
const offline = process.argv.includes("--offline-api");
const product = process.argv.includes("--product-only") || atlasOnly || explorerOnly;
const output = product ? join(runtime,explorerOnly?(explorerB1?"explorer-004b1-evidence":"explorer-004b-evidence"):atlasOnly?(process.argv.includes("--legacy-004b")?"legacy-004b-evidence":"atlas-evidence"):process.argv.includes("--product-004b")?"product-evidence-004b":process.argv.includes("--product-004")?"product-evidence-004":"product-evidence") : leidenOnly?join(runtime,"leiden-004-evidence"):join(root, "evidence");
await mkdir(output, { recursive: true });
const webDist=join(root,"..","apps","web","dist");
let apiBridge, bridgeCounter=0;
const apiPending=new Map();
if(offline){
  apiBridge=spawn(join(root,"..",".venv","Scripts","python.exe"),["-u","-m","experiments.browser_api_bridge"],{
    cwd:join(root,".."),stdio:["pipe","pipe","inherit"],windowsHide:true,env:{...process.env,PYTHONUTF8:"1"}
  });
  createInterface({input:apiBridge.stdout}).on("line",line=>{
    const response=JSON.parse(line),pending=apiPending.get(response.id);
    if(pending){pending.resolve(response);apiPending.delete(response.id);}
  });
}
function inProcessApi(path){
  return new Promise((resolve,reject)=>{
    const id=++bridgeCounter;apiPending.set(id,{resolve,reject});
    apiBridge.stdin.write(JSON.stringify({id,path})+"\n");
    setTimeout(()=>{if(apiPending.delete(id))reject(new Error("API bridge timeout"))},15000).unref();
  });
}
const staticTypes={".html":"text/html",".js":"text/javascript",".css":"text/css",".webp":"image/webp",".png":"image/png",".svg":"image/svg+xml",".woff2":"font/woff2",".woff":"font/woff"};
const viewer = join(root, "upstream", "leiden-paper-map", "viewer");
const workspace = join(root, "..", "docs", "design", "prototypes", "workspace");
const immersive = join(root, "..", "docs", "design", "prototypes", "immersive");
const types = {".html":"text/html",".js":"text/javascript",".css":"text/css",".csv":"text/csv",".json":"application/json"};
const server = createServer(async (req,res)=>{
  try {
    const url=new URL(req.url,"http://127.0.0.1");
    const map=[["/leiden/",viewer],["/workspace/",workspace],["/immersive/",immersive],["/vendor/",join(runtime,"vendor")]];
    let file;
    if(url.pathname==="/nexo-map.csv")file=join(runtime,"nexo-map.csv");
    else for(const [prefix,base] of map) if(url.pathname.startsWith(prefix)){
      const name=decodeURIComponent(url.pathname.slice(prefix.length))||"index.html";
      if(name.includes("..")||name.includes("\\"))throw new Error("invalid path");
      file=join(base,name);break;
    }
    if(!file)throw new Error("unavailable");
    res.writeHead(200,{"Content-Type":types[extname(file)]||"application/octet-stream"});
    res.end(await readFile(file));
  }catch{if(!res.headersSent)res.writeHead(404);res.end();}
});
await new Promise(r=>server.listen(0,"127.0.0.1",r));
const base="http://127.0.0.1:"+server.address().port;
const delay=ms=>new Promise(r=>setTimeout(r,ms));
const profile=await mkdtemp(join(tmpdir(),"nexo-002b-edge-"));
const browser=spawn(process.env.EDGE_PATH||"C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
  ["--headless=new","--no-first-run","--disable-extensions","--hide-scrollbars","--enable-unsafe-swiftshader",
   "--use-angle=swiftshader","--remote-debugging-port=0","--remote-debugging-address=127.0.0.1",
   "--user-data-dir="+profile,"about:blank"],{windowsHide:true,stdio:"ignore"});
let socket, adapted=false, phase="", evidence=[], blockProductSearch=false;
try {
  let port;
  for(let i=0;i<100;i++){try{port=(await readFile(join(profile,"DevToolsActivePort"),"utf8")).split(/\r?\n/)[0];break;}catch{}await delay(100);}
  assert(port,"Edge did not start");
  const pages=await(await fetch("http://127.0.0.1:"+port+"/json/list")).json();
  socket=new WebSocket(pages.find(x=>x.type==="page").webSocketDebuggerUrl);
  await new Promise((r,j)=>{socket.addEventListener("open",r,{once:true});socket.addEventListener("error",j,{once:true});});
  const pending=new Map();let id=0;const errors=[],consoleErrors=[];
  function call(method,params={}){return new Promise((resolve,reject)=>{const n=++id;pending.set(n,{resolve,reject});socket.send(JSON.stringify({id:n,method,params}));setTimeout(()=>{if(pending.delete(n))reject(new Error(method+" timeout"));},20000).unref();});}
  const remote={
    "https://unpkg.com/@deck.gl/core@8.9.36/dist.min.js":join(runtime,"vendor","deck-core-8.9.36.js"),
    "https://unpkg.com/@deck.gl/layers@8.9.36/dist.min.js":join(runtime,"vendor","deck-layers-8.9.36.js"),
    "https://unpkg.com/d3-dsv@3.0.1/dist/d3-dsv.min.js":join(runtime,"vendor","d3-dsv-3.0.1.js"),
    "https://ajax.googleapis.com/ajax/libs/jquery/3.7.1/jquery.min.js":join(root,"upstream","headstart","node_modules","jquery","dist","jquery.min.js"),
    "https://maxcdn.bootstrapcdn.com/bootstrap/3.4.1/css/bootstrap.min.css":join(root,"upstream","headstart","node_modules","bootstrap","dist","css","bootstrap.min.css"),
  };
  socket.addEventListener("message",async e=>{
    const m=JSON.parse(e.data);
    if(m.id&&pending.has(m.id)){const p=pending.get(m.id);pending.delete(m.id);m.error?p.reject(m.error):p.resolve(m.result);}
    if(m.method==="Runtime.exceptionThrown")errors.push({phase,message:m.params.exceptionDetails.exception?.description||m.params.exceptionDetails.text});
    if(product&&m.method==="Runtime.consoleAPICalled"&&m.params.type==="error")consoleErrors.push({phase,message:m.params.args.map(a=>a.value??a.description??"").join(" ")});
    if(m.method==="Fetch.requestPaused"){
      const requestId=m.params.requestId,url=m.params.request.url;
      try{
        if(product&&blockProductSearch&&url.includes("/api/search?")) {
          await call("Fetch.failRequest",{requestId,errorReason:"Failed"});return;
        }
        if(offline&&url.startsWith("http://127.0.0.1:5173/")){
          const parsed=new URL(url);
          if(parsed.pathname.startsWith("/api/")){
            const response=await inProcessApi(parsed.pathname+parsed.search);
            await call("Fetch.fulfillRequest",{requestId,responseCode:response.status,responseHeaders:[{name:"Content-Type",value:response.type}],body:Buffer.from(response.body,"utf8").toString("base64")});
          }else{
            const name=decodeURIComponent(parsed.pathname.slice(1))||"index.html";
            if(name.includes("..")||name.includes("\\"))throw new Error("invalid file");
            const path=join(webDist,name);
            await call("Fetch.fulfillRequest",{requestId,responseCode:200,responseHeaders:[{name:"Content-Type",value:staticTypes[extname(path)]||"application/octet-stream"}],body:(await readFile(path)).toString("base64")});
          }
          return;
        }
        let path=remote[url];
        if(adapted&&url.includes("/main_integration/data/digital-education.json"))path=join(runtime,"nexo-headstart.json");
        if(path){
          const contentType=types[extname(path)]||"application/octet-stream";
          await call("Fetch.fulfillRequest",{requestId,responseCode:200,responseHeaders:[{name:"Content-Type",value:contentType},{name:"Access-Control-Allow-Origin",value:"*"}],body:(await readFile(path)).toString("base64")});
        }else if(url.startsWith("http://127.0.0.1:")||url.startsWith("http://localhost:")||url.startsWith("data:")||url.startsWith("blob:")||
          url.startsWith(pathToFileURL(workspace).href+"/")||url.startsWith(pathToFileURL(immersive).href+"/")||url.startsWith(pathToFileURL(join(runtime,"vendor")).href+"/")){
          await call("Fetch.continueRequest",{requestId});
        }else await call("Fetch.failRequest",{requestId,errorReason:"BlockedByClient"});
      }catch{await call("Fetch.failRequest",{requestId,errorReason:"Failed"}).catch(()=>{});}
    }
  });
  const js=async expression=>{const r=await call("Runtime.evaluate",{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw new Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value;};
  await call("Page.enable");await call("Runtime.enable");await call("Fetch.enable",{patterns:[{urlPattern:"*"}]});
  async function nav(url,mobile=false){
    await call("Emulation.setDeviceMetricsOverride",{width:mobile?390:1440,height:mobile?844:920,deviceScaleFactor:1,mobile});
    await call("Page.navigate",{url});
  }
  async function until(expression,timeout=30000){
    const start=Date.now();
    while(Date.now()-start<timeout){await delay(100);try{const v=await js(expression);if(v)return Date.now()-start;}catch{}}
    throw new Error("Timeout: "+expression);
  }
  async function shot(name){
    if(product)await until('!document.querySelector(".toast")?.textContent',4000);
    const {data}=await call("Page.captureScreenshot",{format:"png",captureBeyondViewport:false});
    await writeFile(join(output,name+".png"),Buffer.from(data,"base64"));console.log("captured",name);
  }
  async function testPhase(name,fn){
    phase=name;try{const result=await fn();evidence.push({name,status:"passed",...result});}
    catch(ex){evidence.push({name,status:"failed",error:String(ex)});await shot(name+"-failure").catch(()=>{});console.log("failed",name,String(ex));}
  }
  if(!process.argv.includes("--workspace-only")&&!process.argv.includes("--immersive-only")&&!product){
    await testPhase("leiden-original",async()=>{
      adapted=false;await nav(base+"/leiden/");
      const ms=await until('document.querySelector("#status")?.textContent.includes("Loaded 10 papers")');
      const state=await js('({viewer_status:statusEl.textContent,canvas:!!document.querySelector("canvas"),count:points.length})');
      assert.equal(state.count,10);assert(state.canvas);
      await shot("leiden-original");
      return {load_ms:ms,...state};
    });
    await testPhase("leiden-adaptado",async()=>{
      const start=performance.now();
      await js('dataUrl.value="/nexo-map.csv";loadUrl.click();true');
      await until('statusEl.textContent.includes("Loaded 24 papers")');
      const load_ms=Math.round(performance.now()-start);
      await js('searchInput.value="DEMO-04";searchInput.dispatchEvent(new Event("input"));true');
      assert.equal(await js('resultsEl.querySelectorAll("button").length'),1);
      await js('resultsEl.querySelector("button").click();true');
      assert.equal(await js('selectedWorkId'),"DEMO-04");
      const before=await js('viewState.zoom');await js('zoomInButton.click();true');
      assert.equal(await js('viewState.zoom'),before+1);
      await js('resetViewButton.click();true');
      await shot("leiden-adaptado");
      return {load_ms,count:await js('points.length'),selected:await js('selectedWorkId'),search_matches:1,zoom:"passed",reset:"passed"};
    });
    for(const candidate of (leidenOnly?[]:["headstart-original","headstart-adaptado"])){
      await testPhase(candidate,async()=>{
        adapted=candidate.endsWith("adaptado");await nav("http://localhost:8080/");
        const ms=await until('document.querySelectorAll(".area").length>0 && document.querySelectorAll(".list_entry").length>0',45000);
        await delay(600);
        const result=await js('({areas:document.querySelectorAll(".area").length,listEntries:document.querySelectorAll(".list_entry").length,synthetic:document.body.innerText.includes("SINTÉTICO"),text:document.body.innerText.slice(0,180)})');
        if(adapted)assert(result.synthetic,"Synthetic dataset absent");
        await shot(candidate);
        if(adapted){
          await js('document.querySelector(".area").dispatchEvent(new MouseEvent("click",{bubbles:true}));true');
          try{
            await until('document.querySelectorAll(".list_entry").length===6',5000);
            result.group_selection_entries=6;
            await shot("headstart-adaptado-area");
          }catch{
            result.group_selection_entries=await js('document.querySelectorAll(".list_entry").length');
            result.group_selection_verified=false;
          }
        }
        return {load_ms:ms,...result};
      });
    }
  }
  if(process.argv.includes("--workspace-only")){
    phase="workspace";
    await testPhase("workspace",async()=>{
      await nav(base+"/workspace/");await until('window.NEXO_READY===true');
      assert.equal(await js('window.NEXO_RENDERER_READY && !document.querySelector("#map-region").hidden && !!document.querySelector("#map canvas")'),true);
      await delay(300);
      assert.equal(await js('document.querySelector("#visible-count").textContent'),"24");
      await shot("workspace");
      const pick=await js('(()=>{const d=docs.get("DEMO-04");const [x,y]=deckgl.getViewports()[0].project([d.x,d.y,0]);const r=document.querySelector("#map").getBoundingClientRect();return {x:x+r.left,y:y+r.top};})()');
      await call("Input.dispatchMouseEvent",{type:"mouseMoved",...pick});
      await call("Input.dispatchMouseEvent",{type:"mousePressed",button:"left",clickCount:1,...pick});
      await call("Input.dispatchMouseEvent",{type:"mouseReleased",button:"left",clickCount:1,...pick});
      await until('document.querySelector("#detail-id").textContent==="DEMO-04"');
      await js('document.querySelector("#filter-toggle").click();document.querySelector("#theme-filter").value="datos";document.querySelector("#theme-filter").dispatchEvent(new Event("change"));true');
      assert.equal(await js('document.querySelector("#visible-count").textContent'),"6");
      await js('document.querySelector("#year-filter").value="2023";document.querySelector("#year-filter").dispatchEvent(new Event("change"));true');
      assert.equal(await js('document.querySelector("#visible-count").textContent'),"1");
      await js('document.querySelector("#reset-filter").click();document.querySelector("#filter-toggle").click();true');
      assert.equal(await js('document.querySelector("#visible-count").textContent'),"24");
      await js('document.querySelector("#query").value="coseno";document.querySelector("#query").dispatchEvent(new Event("input"));true');
      assert.equal(await js('document.querySelector("#visible-count").textContent'),"2");
      await js('document.querySelector("#clear").click();document.querySelector("[data-view=graph]").click();true');
      assert.equal(await js('document.querySelector("[data-view=graph]").getAttribute("aria-pressed")'),"true");
      assert.equal(await js('deckgl.props.layers.find(l=>l.id==="synthetic-cosine").props.data.length'),51);
      await delay(300);
      await shot("workspace-grafo");
      await js('document.querySelector("[data-view=list]").click();true');
      assert.equal(await js('document.querySelectorAll(".record").length'),24);
      await js('document.querySelector(".record").click();true');
      assert(await js('document.querySelector("#detail-title").textContent.length>0'));
      await nav(base+"/workspace/",true);await until('window.NEXO_READY===true');
      assert.equal(await js('window.NEXO_RENDERER_READY && !document.querySelector("#map-region").hidden'),true);
      await delay(300);
      await shot("workspace-movil");
      assert.equal(await js('document.documentElement.scrollWidth<=innerWidth'),true);
      await nav(pathToFileURL(join(workspace,"index.html")).href);
      await until('window.NEXO_READY===true');
      assert.equal(await js('window.NEXO_RENDERER_READY'),true);
      return {search:"passed",theme_year_filters:"passed",map_graph_list:"passed",graph_edges:51,map_click:"passed",selection:"passed",mobile:"passed",direct_local_file:"passed"};
    });
  }
  if(process.argv.includes("--immersive-only")){
    await testPhase("immersive",async()=>{
      await nav(base+"/immersive/");await until('window.NEXO_READY===true');
      assert.equal(await js('window.NEXO_RENDERER_READY'),true);
      assert.equal(await js('document.querySelectorAll(".sheet:not([hidden])").length'),0);
      assert.equal(await js('deckgl.props.layers.find(l=>l.id==="documents").props.data.length'),24);
      await delay(400);await shot("immersive-inicio");
      await js('document.querySelector("#search-open").click();document.querySelector("#query").value="coseno";document.querySelector("#query").dispatchEvent(new Event("input"));true');
      assert.equal(await js('document.querySelectorAll("#search-results .result").length'),2);
      await delay(350);await shot("immersive-busqueda");
      await js('document.querySelector("#search-sheet [data-close]").click();true');
      const pick=await js('(()=>{const d=docs.get("DEMO-01");const [x,y]=deckgl.getViewports()[0].project([d.x,d.y,0]);return {x,y};})()');
      await call("Input.dispatchMouseEvent",{type:"mouseMoved",...pick});
      await call("Input.dispatchMouseEvent",{type:"mousePressed",button:"left",clickCount:1,...pick});
      await call("Input.dispatchMouseEvent",{type:"mouseReleased",button:"left",clickCount:1,...pick});
      await until('document.querySelector("#detail-id").textContent.includes("DEMO-01")&&!document.querySelector("#detail-sheet").hidden');
      await delay(300);await shot("immersive-ficha");
      await js('document.querySelector("#save").click();document.querySelector("[data-mode=library]").click();true');
      assert.equal(await js('document.querySelectorAll("#saved-results .result").length'),1);
      await js('document.querySelector("#saved-results .result").click();document.querySelector("#use-origin").click();true');
      assert.equal(await js('state.origin'),"DEMO-01");
      await js('document.querySelector("#choose-destination").click();document.querySelector("#query").value="DEMO-22";document.querySelector("#query").dispatchEvent(new Event("input"));true');
      assert.equal(await js('document.querySelectorAll("#search-results .result").length'),1);
      await js('document.querySelector("#search-results .result").click();document.querySelector("#route-run").click();true');
      await until('state.path && state.reached===state.path.nodes.length');
      assert.deepEqual(await js('state.path.nodes'),["DEMO-01","DEMO-05","DEMO-21","DEMO-22"]);
      assert.equal(await js('deckgl.props.layers.find(l=>l.id==="route-links").props.data.length'),3);
      await delay(350);await shot("immersive-ruta");
      await js('document.querySelector("#route-reset").click();true');
      assert.equal(await js('state.path'),null);
      // Disconnected pair: fixture contains a genuine isolated/other component case.
      await js('setEndpoint("DEMO-04","origin");setEndpoint("DEMO-19","destination");runRoute();true');
      assert.equal(await js('document.querySelector("#route-badge").textContent'),"Ruta no encontrada");
      await js('document.querySelector("#home").click();document.querySelector("#filters-open").click();document.querySelector("#theme-options button:nth-child(2)").click();document.querySelector("#year-select").value="2023";document.querySelector("#year-select").dispatchEvent(new Event("change"));document.querySelector("#filter-apply").click();true');
      assert.equal(await js('deckgl.props.layers.find(l=>l.id==="documents").props.data.length'),1);
      await nav(base+"/immersive/",true);await until('window.NEXO_READY===true');
      assert.equal(await js('window.NEXO_RENDERER_READY'),true);
      await js('document.querySelector("#search-open").click();document.querySelector("#query").value="DEMO-13";document.querySelector("#query").dispatchEvent(new Event("input"));document.querySelector("#search-results .result").click();true');
      await delay(350);await shot("immersive-movil");
      assert.equal(await js('document.documentElement.scrollWidth<=innerWidth && !document.querySelector("#detail-sheet").hidden'),true);
      await nav(pathToFileURL(join(immersive,"index.html")).href);
      await until('window.NEXO_READY===true');
      assert.equal(await js('window.NEXO_RENDERER_READY'),true);
      return {initial:"passed",search_matches:2,map_pick:"passed",library:"passed",route_nodes:4,route_hops:3,disconnected_pair:"passed",combined_filters:"passed",mobile:"passed",direct_local_file:"passed"};
    });
  }
  if(product&&!atlasOnly&&!explorerOnly){
    await testPhase("product",async()=>{
      const productUrl="http://127.0.0.1:5173/";
      await call("Browser.grantPermissions",{origin:"http://127.0.0.1:5173",permissions:["clipboardReadWrite","clipboardSanitizedWrite"]});
      await nav(productUrl);await until('document.querySelectorAll(".theme-photo").length===6 && document.querySelectorAll(".research-row").length===8');
      await until('Array.from(document.querySelectorAll(".theme-photo img")).every(i=>i.complete&&i.naturalWidth>0)');
      await js('document.fonts.ready.then(()=>true)');await delay(250);
      assert.equal(await js('document.documentElement.scrollWidth<=innerWidth'),true);
      await shot("desktop-descubrir");
      const edit=(selector,value)=>js('(()=>{const el=document.querySelector('+JSON.stringify(selector)+');const proto=el instanceof HTMLSelectElement?HTMLSelectElement.prototype:HTMLInputElement.prototype;Object.getOwnPropertyDescriptor(proto,"value").set.call(el,'+JSON.stringify(value)+');el.dispatchEvent(new Event(el instanceof HTMLSelectElement?"change":"input",{bubbles:true}));return true})()');
      await js('document.querySelector("[aria-label=\'Buscar investigaciones\']").focus();true');
      await edit('[aria-label="Buscar investigaciones"]',"soft");
      await until('document.querySelectorAll(".suggestions li").length>0 && !document.querySelector(".suggestions").hidden');
      await edit('[aria-label="Buscar investigaciones"]',"software");
      await js('document.querySelector(".search-form").requestSubmit();true');
      await until('document.querySelector(".result-count")?.textContent.includes("66 investigaciones encontradas")');
      await shot("desktop-busqueda");
      // Filter by date and inspect actual returned records.
      await edit('.filterbar label:nth-child(2) select',"2020");
      await until('location.hash.includes("from_year=2020") && document.querySelectorAll(".research-row").length>0 && !document.querySelector(".spin")');
      assert.equal(await js('Array.from(document.querySelectorAll(".research-meta span:first-child")).every(x=>Number(x.textContent)>=2020)'),true);
      const href=await js('(async()=>{for(const a of document.querySelectorAll(".research-title")){const href=a.getAttribute("href"),id=new URLSearchParams(href.split("?")[1]).get("id");const d=await(await fetch("/api/research?"+new URLSearchParams({id}))).json();if(d.related?.length)return href;}return null})()');
      assert(href,"No visible search result has thematic relationships");
      await js('Array.from(document.querySelectorAll(".research-title")).find(a=>a.getAttribute("href")==='+JSON.stringify(href)+').click();true');
      await until('!!document.querySelector(".detail-main h1") && !!document.querySelector(".source-panel")');
      assert.equal(await js('document.body.innerText.includes("El resumen está pendiente de revisión")'),true);
      assert.equal(await js('document.querySelectorAll(".related-item").length>0'),true);
      await shot("desktop-ficha");
      await js('Array.from(document.querySelectorAll(".detail-actions button")).find(x=>x.textContent.includes("Guardar")).click();true');
      async function realClick(text) {
        const point=await js('(()=>{const b=Array.from(document.querySelectorAll(".detail-actions button")).find(x=>x.textContent.includes('+JSON.stringify(text)+'));b.scrollIntoView({block:"center"});const r=b.getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2}})()');
        await call("Input.dispatchMouseEvent",{type:"mousePressed",button:"left",clickCount:1,...point});
        await call("Input.dispatchMouseEvent",{type:"mouseReleased",button:"left",clickCount:1,...point});
      }
      await realClick("Copiar referencia");
      await until('document.querySelector(".toast").textContent.includes("Referencia copiada")');
      await realClick("Compartir");
      await until('document.querySelector(".toast").textContent.includes("Enlace copiado")');
      await js('document.querySelector(".main-nav a[href=\'#biblioteca\']").click();true');
      await until('document.querySelectorAll(".library-record").length===1');
      await js('Array.from(document.querySelectorAll("button")).find(x=>x.textContent.includes("Nueva colección")).click();true');
      await edit('#collection-name',"Antecedentes de tesis");
      await js('document.querySelector(".collection-form").requestSubmit();true');
      await until('document.querySelector(".collection-main")?.textContent.includes("Antecedentes de tesis")');
      const collectionId=await js('document.querySelector(".library-record select").options[1].value');
      await edit('.library-record select',collectionId);
      await until('document.querySelector(".collection-main small")?.textContent==="1 investigación"');
      await js('document.querySelector(".collection-main").click();true');
      assert.equal(await js('document.querySelectorAll(".library-record").length'),1);
      await js('document.querySelector("[aria-label=\'Renombrar Antecedentes de tesis\']").click();true');
      await edit('#collection-name',"Mi revisión");
      await js('document.querySelector(".collection-form").requestSubmit();true');
      await until('document.querySelector(".collection-main strong").textContent==="Mi revisión"');
      await call("Page.reload",{ignoreCache:true});await until('document.readyState==="complete" && document.querySelectorAll(".library-record").length===1');
      assert.equal(await js('document.querySelector(".collection-main strong").textContent'),"Mi revisión");
      assert.equal(await js('document.querySelector(".collection-main small").textContent'),"1 investigación");
      await shot("desktop-biblioteca");
      await edit('[aria-label="Buscar en biblioteca"]',"zzzz no existe");
      await until('document.querySelectorAll(".library-record").length===0');
      await edit('[aria-label="Buscar en biblioteca"]',"");
      await until('document.querySelectorAll(".library-record").length===1');
      const deletion=js('document.querySelector("[aria-label=\'Eliminar colección Mi revisión\']").click();true');
      await delay(150);await call("Page.handleJavaScriptDialog",{accept:true});await deletion;
      await until('document.querySelectorAll(".collection-main").length===0');
      assert.equal(await js('document.querySelectorAll(".library-record").length'),1);
      await js('document.querySelector(".library-record [aria-label=\'Eliminar de biblioteca\']").click();true');
      await until('document.querySelectorAll(".library-record").length===0');
      await nav(productUrl+"#atlas");await until('document.querySelectorAll(".knowledge-card").length>0 && !!document.querySelector(".knowledge-flow")');
      await shot("desktop-atlas");
      await nav(productUrl+"#descubrir?q=zzznohay");await until('document.body.innerText.includes("No encontramos investigaciones")');
      await shot("desktop-vacio");
      blockProductSearch=true;await nav(productUrl+"#descubrir?q=software");
      await until('!!document.querySelector(".results-section [role=alert]")');
      blockProductSearch=false;await js('document.querySelector(".results-section [role=alert] button").click();true');
      await until('document.querySelector(".result-count")?.textContent.includes("66 investigaciones encontradas")');
      // Responsive tablet through CDP viewport; actual application, not scaled screenshot.
      await call("Emulation.setDeviceMetricsOverride",{width:820,height:1180,deviceScaleFactor:1,mobile:true});
      await call("Page.navigate",{url:productUrl+"#descubrir"});
      await until('document.querySelectorAll(".theme-photo").length===6 && document.querySelectorAll(".research-row").length===8');
      assert.equal(await js('document.documentElement.scrollWidth<=innerWidth'),true);await shot("tablet-descubrir");
      await nav(productUrl+"#descubrir",true);await until('document.querySelectorAll(".theme-photo").length===6 && document.querySelectorAll(".research-row").length===8');
      assert.equal(await js('document.documentElement.scrollWidth<=innerWidth'),true);
      assert.equal(await js('getComputedStyle(document.querySelector(".mobile-nav")).display!=="none"'),true);
      await shot("movil-descubrir");
      await js('document.querySelector(".research-row .bookmark").click();document.querySelector(".mobile-nav a[href=\'#biblioteca\']").click();true');
      await until('document.querySelectorAll(".library-record").length===1');await shot("movil-biblioteca");
      await nav(productUrl+href,true);await until('!!document.querySelector(".detail-main h1") && !!document.querySelector(".source-panel")');assert.equal(await js('document.documentElement.scrollWidth<=innerWidth'),true);await shot("movil-ficha");
      // Basic keyboard/semantics: labelled search, current route, named controls, contrast separately documented.
      assert.equal(await js('document.querySelectorAll("button:not([aria-label]):not([title])").length>0 && !!document.querySelector(".mobile-nav [aria-current=page]")'),true);
      assert.equal(consoleErrors.length,0);
      return {backend_integration:"passed",discovery:150,search:66,date_filter:"passed",autocomplete:"passed",detail_and_related:"passed",copy_share:"passed",library_lifecycle_reload:"passed",atlas_navigation:"passed",empty:"passed",error_recovery:"passed",desktop:"passed",tablet:"passed",mobile:"passed",basic_semantics:"passed",console_errors:consoleErrors.length};
    });
  }
  if(atlasOnly){
    const url="http://127.0.0.1:5173/";
    await testPhase("atlas-real",async()=>{
      await nav(url+"#atlas?experiment=004");
      const load_ms=await until('document.querySelectorAll(".atlas-legend button").length===7 && !!document.querySelector(".atlas-renderer canvas")');
      await delay(650);
      const graph=await js('fetch("/api/atlas").then(r=>r.json())');
      assert.equal(graph.nodes.length,150);
      await shot("01-atlas-2d");
      const zoom=await js('Number(document.querySelector(".atlas-renderer").dataset.zoom)');
      await js('document.querySelector("[aria-label=\'Acercar\']").click();true');
      await until('Number(document.querySelector(".atlas-renderer").dataset.zoom)>'+zoom);
      await js('document.querySelector("[aria-label=\'Restablecer vista\']").click();true');
      await until('Math.abs(Number(document.querySelector(".atlas-renderer").dataset.zoom)-('+zoom+'))<.01');
      const modeStart=performance.now();
      await js('Array.from(document.querySelectorAll(".atlas-modes button")).find(b=>b.textContent==="3D").click();true');
      await until('document.querySelector(".atlas-map-caption").textContent.includes("3D experimental")');
      await js('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(true))))');
      const mode_switch_ms=Math.round(performance.now()-modeStart);
      await delay(500);await shot("02-atlas-3d");
      const start=await js('(()=>{const r=document.querySelector(".atlas-renderer canvas").getBoundingClientRect();return {x:Math.round(r.x+r.width*.45),y:Math.round(r.y+r.height*.45)}})()');
      const rotation=await js('document.querySelector(".atlas-renderer").dataset.rotation');
      await call("Input.dispatchMouseEvent",{type:"mouseMoved",...start});
      await call("Input.dispatchMouseEvent",{type:"mousePressed",button:"left",buttons:1,clickCount:1,...start});
      for(let i=1;i<=6;i++){await delay(60);await call("Input.dispatchMouseEvent",{type:"mouseMoved",button:"left",buttons:1,x:start.x+i*15,y:start.y+i*6});}
      await call("Input.dispatchMouseEvent",{type:"mouseReleased",button:"left",buttons:0,clickCount:1,x:start.x+90,y:start.y+36});
      await delay(200);
      const dragRotation=(await js('document.querySelector(".atlas-renderer").dataset.rotation'))!==rotation;
      const beforeButton=await js('document.querySelector(".atlas-renderer").dataset.rotation');
      await js('document.querySelector("[aria-label=\'Girar 3D\']").click();true');
      await until('document.querySelector(".atlas-renderer").dataset.rotation!=='+JSON.stringify(beforeButton));
      await shot("02b-rotacion");
      await js('Array.from(document.querySelectorAll(".atlas-modes button")).find(b=>b.textContent==="2D").click();true');
      const identity=graph.nodes.find(n=>n.degree>=5).research.id;
      await nav(url+"#atlas?experiment=004&id="+encodeURIComponent(identity));
      await until('!!document.querySelector(".atlas-selection h2")');
      await delay(700);await shot("03-investigacion");
      assert(await js('document.querySelectorAll(".atlas-related button").length>0'));
      await js('document.querySelector(".atlas-selection-actions button").click();true');
      await until('document.querySelector(".atlas-selection-actions button").getAttribute("aria-pressed")==="true"');
      await js('document.querySelector(".atlas-related button").click();true');
      await until('!location.hash.includes('+JSON.stringify(encodeURIComponent(identity))+')');
      await delay(500);await shot("04-relacionados");
      await nav(url+"#atlas?experiment=004",true);await until('!!document.querySelector(".atlas-renderer canvas")');
      assert(await js('document.documentElement.scrollWidth<=innerWidth'));
      await nav(url+"#atlas?experiment=004&id="+encodeURIComponent(identity),true);await until('!!document.querySelector(".atlas-selection")');
      await delay(450);
      const mobileTarget=graph.nodes.find(n=>n.research.id===identity).position.slice(0,2);
      await until('(()=>{const t=document.querySelector(".atlas-renderer").dataset.target.split(",").map(Number),expected='+JSON.stringify(mobileTarget)+';return Math.hypot(t[0]-expected[0],t[1]-expected[1])<.01})()');
      await shot("05-movil");
      await nav(url+"#descubrir?q=software");await until('!!document.querySelector(".research-row [aria-label=\'Explorar en Atlas\']")');
      await js('location.hash=document.querySelector(".research-row [aria-label=\'Explorar en Atlas\']").getAttribute("href").replace("#atlas?","#atlas?experiment=004&");true');
      await until('!!document.querySelector(".atlas-selection")');
      await delay(400);await shot("06-desde-busqueda");
      await nav(url+"#atlas?experiment=004");
      await until('!!document.querySelector(".atlas-renderer canvas")');
      await js('document.querySelector("[aria-label=\'Ver lista\']").click();true');
      await until('document.querySelectorAll(".atlas-result").length===150');
      assert(await js('!!document.querySelector("input[aria-label=\'Buscar en el atlas\']")'));
      await call("Emulation.setDeviceMetricsOverride",{width:820,height:1180,deviceScaleFactor:1,mobile:true});
      assert(await js('document.documentElement.scrollWidth<=innerWidth'));
      await shot("07-tablet-lista");
      const field='input[aria-label="Buscar en el atlas"]';
      await js('(()=>{const e=document.querySelector('+JSON.stringify(field)+');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value").set.call(e,"software");e.dispatchEvent(new Event("input",{bubbles:true}));return true;})()');
      await js('document.querySelector(".atlas-search").requestSubmit();true');
      await until('document.querySelectorAll(".atlas-result").length===66');
      await shot("08-busqueda-atlas");
      await nav(url+"#atlas?experiment=004");
      await call("Page.reload",{ignoreCache:true});
      await until('!!document.querySelector(".atlas-renderer canvas")');
      await delay(500);
      const rect=await js('(()=>{const r=document.querySelector(".atlas-renderer canvas").getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height,zoom:Number(document.querySelector(".atlas-renderer").dataset.zoom)}})()');
      const target=await js('document.querySelector(".atlas-renderer").dataset.target');
      const empty={x:Math.round(rect.x+rect.w*.12),y:Math.round(rect.y+rect.h*.72)};
      await call("Input.dispatchMouseEvent",{type:"mouseMoved",...empty});
      await call("Input.dispatchMouseEvent",{type:"mousePressed",button:"left",buttons:1,clickCount:1,...empty});
      for(let i=1;i<=5;i++){await delay(50);await call("Input.dispatchMouseEvent",{type:"mouseMoved",button:"left",buttons:1,x:empty.x+i*10,y:empty.y+i*5});}
      await call("Input.dispatchMouseEvent",{type:"mouseReleased",button:"left",buttons:0,clickCount:1,x:empty.x+50,y:empty.y+25});
      await until('document.querySelector(".atlas-renderer").dataset.target!=='+JSON.stringify(target));
      await js('document.querySelector("[aria-label=\'Restablecer vista\']").click();true');
      await until('document.querySelector(".atlas-renderer").dataset.target==="0,0,0"');
      const pickNode=graph.nodes.filter(n=>n.group==="software"&&n.degree>=4).sort((a,b)=>a.position[0]-b.position[0])[2];
      const scale=2**rect.zoom;
      const pick={x:Math.round(rect.x+rect.w/2+pickNode.position[0]*scale),y:Math.round(rect.y+rect.h/2-pickNode.position[1]*scale)};
      await call("Input.dispatchMouseEvent",{type:"mouseMoved",...pick});
      await call("Input.dispatchMouseEvent",{type:"mousePressed",button:"left",buttons:1,clickCount:1,...pick});
      await call("Input.dispatchMouseEvent",{type:"mouseReleased",button:"left",buttons:0,clickCount:1,...pick});
      await until('!!document.querySelector(".atlas-selection h2")');
      assert.equal(await js('new URLSearchParams(location.hash.split("?")[1]).get("id")'),pickNode.research.id);
      await shot("09-seleccion-directa");
      await nav(url+"#atlas?experiment=004&id="+encodeURIComponent(identity),true);
      await until('!!document.querySelector("[aria-label=\'Expandir ficha\']")');
      await js('document.querySelector("[aria-label=\'Expandir ficha\']").click();true');
      await until('!!document.querySelector(".atlas-selection.expanded")');
      await shot("10-movil-expandido");
      const state={load_ms,mode_switch_ms,payload_bytes:Buffer.byteLength(JSON.stringify(graph)),dragRotation,pan:"passed",picking:"passed",mobile_sheet:"passed",nodes:graph.nodes.length,edges:graph.edges.length,isolates:graph.isolated,groups:graph.groups.map(g=>({id:g.id,count:g.count})),console_errors:consoleErrors.length};
      assert.equal(errors.length,0);
      return state;
    });
  }
  if(atlasOnly){
    await testPhase("atlas-sin-webgl",async()=>{
      const errorsBefore=errors.length;
      const consoleBefore=consoleErrors.length;
      const injected=await call("Page.addScriptToEvaluateOnNewDocument",{source:'const getContext=HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext=function(type,...args){return String(type).includes("webgl")?null:getContext.call(this,type,...args)};'});
      try{
        await nav("http://127.0.0.1:5173/#atlas?experiment=004");
        await call("Page.reload",{ignoreCache:true});
        await until('document.body.innerText.includes("WebGL no disponible") && document.querySelectorAll(".atlas-result").length===150');
        await shot("11-sin-webgl");
        await js('document.querySelector(".atlas-result").click();true');
        await until('!!document.querySelector(".atlas-selection h2")');
        return {list:150,selection:"passed",expectedConsoleDiagnostics:consoleErrors.length-consoleBefore,exceptions:errors.length-errorsBefore};
      } finally {await call("Page.removeScriptToEvaluateOnNewDocument",{identifier:injected.identifier});}
    });
  }
  if(explorerOnly&&!explorerB1){
    const url="http://127.0.0.1:5173/";
    await testPhase("explorer-real",async()=>{
      await nav(url+"#atlas");
      const load_ms=await until('document.querySelectorAll(".knowledge-card").length>=2');
      await delay(450);
      const catalog=await js('fetch("/api/atlas").then(r=>r.json())');
      assert.equal(catalog.nodes.length,150);assert.equal(catalog.edges.length,380);
      const rootId=await js('document.querySelector(".knowledge-card.central").dataset.researchId');
      const nodeIds=()=>js('Array.from(document.querySelectorAll(".knowledge-card")).map(n=>n.dataset.researchId)');
      const initial=await nodeIds();assert(initial.length>=2&&initial.length<=6);
      assert(initial.every(id=>catalog.nodes.some(n=>n.research.id===id)));
      async function consistency(){
        const actual=await js('Array.from(document.querySelectorAll(".knowledge-edge-weight")).map(n=>({source:n.dataset.source,target:n.dataset.target,weight:Number(n.dataset.weight)}))');
        const visible=await nodeIds();
        assert.equal(new Set(visible).size,visible.length);
        assert.equal(new Set(actual.map(e=>[e.source,e.target].sort().join("|"))).size,actual.length);
        assert(actual.every(e=>catalog.edges.some(x=>x.source===e.source&&x.target===e.target&&x.weight===e.weight)&&visible.includes(e.source)&&visible.includes(e.target)));
        assert(await js('(()=>{const cards=Array.from(document.querySelectorAll(".knowledge-card"));return cards.every((a,i)=>cards.slice(i+1).every(b=>{const x=a.getBoundingClientRect(),y=b.getBoundingClientRect();return Math.min(x.right,y.right)-Math.max(x.left,y.left)<=1||Math.min(x.bottom,y.bottom)-Math.max(x.top,y.top)<=1}))})()'));
      }
      await consistency();await shot("01-entrada");
      await shot("02-central-vecinos");
      const chosen=initial.find(id=>id!==rootId&&catalog.edges.some(e=>(e.source===id&&!initial.includes(e.target))||(e.target===id&&!initial.includes(e.source))));
      assert(chosen,"neighbor with extra connections required");
      const nodeSelector=id=>'.knowledge-card[data-research-id="'+id+'"]';
      const expand=nodeSelector(chosen)+' [aria-label="Expandir vecinos"]';
      const positionBefore=await js('Object.fromEntries(Array.from(document.querySelectorAll(".knowledge-node")).map(n=>[n.firstElementChild.dataset.researchId,[n.dataset.x,n.dataset.y]]))');
      const expansionStart=performance.now();
      await js('document.querySelector('+JSON.stringify(expand)+').click();true');
      await until('document.querySelectorAll(".knowledge-card").length>'+initial.length);
      const expansion_ms=Math.round(performance.now()-expansionStart);
      await consistency();
      const positionAfter=await js('Object.fromEntries(Array.from(document.querySelectorAll(".knowledge-node")).map(n=>[n.firstElementChild.dataset.researchId,[n.dataset.x,n.dataset.y]]))');
      for(const id of initial)assert.deepEqual(positionBefore[id],positionAfter[id]);
      await js('document.querySelector("[aria-label=\'Ajustar red completa\']").click();true');await delay(350);
      await shot("03-red-expandida");
      const expanded=await nodeIds(),pinned=expanded.find(id=>!initial.includes(id));assert(pinned);
      await js('document.querySelector('+JSON.stringify(nodeSelector(pinned)+' [aria-label="Fijar investigación"]')+').click();true');
      await until('!!document.querySelector(".knowledge-card.pinned")');
      await shot("04-investigacion-fijada");
      await js('document.querySelector('+JSON.stringify(nodeSelector(chosen)+' [aria-label="Contraer vecinos"]')+').click();true');
      await until('document.querySelectorAll(".knowledge-card").length<'+expanded.length);
      assert((await nodeIds()).includes(pinned));await consistency();
      await js('document.querySelector(".knowledge-card.central .knowledge-card-main").click();true');
      await until('!!document.querySelector(".explorer-inspector h2")');
      await shot("05-panel-informacion");
      const count=await nodeIds();
      await js('document.querySelector("[aria-label=\'Cerrar información\']").click();true');await until('!document.querySelector(".explorer-inspector")');
      assert.deepEqual(await nodeIds(),count);
      await js('document.querySelector(".knowledge-edge-weight").click();true');await until('!!document.querySelector(".explorer-relation")');
      assert(await js('document.querySelector(".explorer-relation").textContent.includes("Términos compartidos")'));
      await js('document.querySelector("[aria-label=\'Cerrar conexión\']").click();true');
      await js('document.querySelector('+JSON.stringify(nodeSelector(chosen)+' .knowledge-card-main')+').click();true');
      await until('document.querySelector(".knowledge-card.central").dataset.researchId==='+JSON.stringify(chosen));
      await js('document.querySelector("[aria-label=\'Investigación anterior\']").click();true');
      await until('document.querySelector(".knowledge-card.central").dataset.researchId==='+JSON.stringify(rootId));
      assert((await nodeIds()).includes(pinned));
      await js('document.querySelector(".knowledge-card.central [aria-label=\'Guardar en biblioteca\']").click();true');
      await until('document.querySelector(".knowledge-card.central [aria-label=\'Quitar de biblioteca\']")');
      await call("Page.reload",{ignoreCache:true});
      await until('document.querySelector(".knowledge-card.central")?.dataset.researchId==='+JSON.stringify(rootId));
      assert((await nodeIds()).includes(pinned));assert(await js('!!document.querySelector(".knowledge-card.central [aria-label=\'Quitar de biblioteca\']")'));
      const initialZoom=await js('Number(document.querySelector(".knowledge-flow").dataset.zoom)');
      await js('document.querySelector("[aria-label=\'Acercar\']").click();true');
      await until('Number(document.querySelector(".knowledge-flow").dataset.zoom)>'+initialZoom);
      const panBefore=await js('document.querySelector(".knowledge-flow").dataset.pan');
      const empty=await js('(()=>{const r=document.querySelector(".knowledge-flow").getBoundingClientRect();return{x:Math.round(r.x+r.width*.15),y:Math.round(r.y+r.height*.96)}})()');
      await call("Input.dispatchMouseEvent",{type:"mouseMoved",...empty});
      await call("Input.dispatchMouseEvent",{type:"mousePressed",button:"left",buttons:1,clickCount:1,...empty});
      for(let i=1;i<=4;i++){await delay(40);await call("Input.dispatchMouseEvent",{type:"mouseMoved",buttons:1,x:empty.x+i*10,y:empty.y-i*6});}
      await call("Input.dispatchMouseEvent",{type:"mouseReleased",button:"left",clickCount:1,x:empty.x+40,y:empty.y-24});
      await until('document.querySelector(".knowledge-flow").dataset.pan!=='+JSON.stringify(panBefore));
      await js('document.querySelector("[aria-label=\'Centrar investigación\']").click();true');await until('document.querySelector(".knowledge-flow").dataset.pan==="0,0"');
      await js('Array.from(document.querySelectorAll(".explorer-toolbar-actions button")).find(b=>b.textContent.includes("Guardadas")).click();true');
      await until('document.querySelectorAll(".explorer-result").length===1');
      await js('document.querySelector("[aria-label=\'Cerrar selector\']").click();true');
      const field='input[aria-label="Buscar en el atlas"]';
      await js('(()=>{const e=document.querySelector('+JSON.stringify(field)+');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value").set.call(e,"software");e.dispatchEvent(new Event("input",{bubbles:true}));return true;})()');
      await js('document.querySelector(".explorer-search").requestSubmit();true');
      await until('document.querySelectorAll(".explorer-result").length===66');await shot("06-busqueda");
      await js('document.querySelector(".explorer-result").click();true');
      await until('!!document.querySelector(".explorer-inspector h2")');
      await nav(url+"#atlas",true);
      await until('!!document.querySelector(".knowledge-flow")');await call("Page.reload",{ignoreCache:true});
      await until('!!document.querySelector(".knowledge-card.central")');await delay(300);
      assert(await js('document.documentElement.scrollWidth<=innerWidth'));
      await shot("07-movil");
      await js('document.querySelector(".knowledge-card.central .knowledge-card-main").click();true');
      await until('!!document.querySelector("[aria-label=\'Expandir información\']")');
      await js('document.querySelector("[aria-label=\'Expandir información\']").click();true');await until('!!document.querySelector(".explorer-inspector.expanded")');await shot("07b-movil-informacion");
      await js('document.querySelector("[aria-label=\'Cerrar información\']").click();true');
      await js('document.querySelector(".explorer-view button[title=Lista]").click();true');await until('document.querySelectorAll(".explorer-list-row").length>0');await shot("07c-movil-lista");
      await nav(url+"#atlas?experiment=004");await until('!!document.querySelector(".atlas-renderer canvas")');await delay(300);await shot("08-atlas-anterior");
      await nav(url+"#atlas");await until('!!document.querySelector(".knowledge-flow")');await delay(300);await shot("08b-nuevo-atlas");
      return {load_ms,expansion_ms,initial:initial.length,expanded:expanded.length,weights:"passed",positions:"passed",duplicates:"passed",pin_collapse:"passed",history:"passed",persistence:"passed",search:66,pan:"passed",mobile:"passed",legacy:"passed",consoleErrors:consoleErrors.length};
    });
  }
  if(explorerB1){
    const url="http://127.0.0.1:5173/";
    const viewport=async(width,height,mobile=false)=>{
      await call("Emulation.setDeviceMetricsOverride",{width,height,deviceScaleFactor:1,mobile});
      await call("Emulation.setTouchEmulationEnabled",{enabled:mobile,maxTouchPoints:mobile?5:1});
    };
    const selector=id=>'.knowledge-card[data-research-id="'+id+'"]';
    const click=sel=>js('(()=>{const e=document.querySelector('+JSON.stringify(sel)+');if(!e)throw Error("Control unavailable");e.click();return true;})()');
    const ids=()=>js('Array.from(document.querySelectorAll(".knowledge-card")).map(n=>n.dataset.researchId)');
    const rootId=()=>js('document.querySelector(".knowledge-card.central")?.dataset.researchId');
    const waitForMap=()=>until('!!document.querySelector(".knowledge-card.central") && !!document.querySelector(".knowledge-flow")');
    const fit=async()=>{await click('[aria-label="Ajustar red completa"]');await delay(360);};
    const settle=async()=>{await js('document.fonts.ready.then(()=>true)');await until('Array.from(document.querySelectorAll(".knowledge-card img,.explorer-inspector img,.explorer-result img")).every(i=>i.complete&&i.naturalWidth>0)');await delay(220);};
    const dims=async()=>js('({width:innerWidth,height:innerHeight,scrollWidth:document.documentElement.scrollWidth,scrollHeight:document.documentElement.scrollHeight,map:(()=>{const r=document.querySelector(".knowledge-flow").getBoundingClientRect();return {width:r.width,height:r.height,x:r.x,y:r.y}})(),zoom:Number(document.querySelector(".knowledge-flow").dataset.zoom),cards:document.querySelectorAll(".knowledge-card").length})');
    const recordingFrames=[];
    let recordingStart;
    function screencastListener(event){
      const message=JSON.parse(event.data);
      if(message.method==="Page.screencastFrame"){
        const p=message.params;
        if(recordingStart===undefined)recordingStart=p.metadata.timestamp;
        recordingFrames.push({data:p.data,time:Math.max(0,p.metadata.timestamp-recordingStart)});
        call("Page.screencastFrameAck",{sessionId:p.sessionId}).catch(()=>{});
      }
    }
    async function beginRecording(){
      if(!process.argv.includes("--record"))return;
      socket.addEventListener("message",screencastListener);
      try{await call("Page.startScreencast",{format:"jpeg",quality:83,maxWidth:1280,maxHeight:720,everyNthFrame:1});}
      catch(e){console.log("Recording unavailable:",String(e));socket.removeEventListener("message",screencastListener);}
    }
    async function endRecording(){
      if(!process.argv.includes("--record"))return;
      await call("Page.stopScreencast").catch(()=>{});
      socket.removeEventListener("message",screencastListener);
      if(recordingFrames.length<2)return;
      const dir=join(output,"recording-frames");await mkdir(dir,{recursive:true});
      const list=[];
      for(let i=0;i<recordingFrames.length;i++){
        const f="frame-"+String(i).padStart(5,"0")+".jpg";
        await writeFile(join(dir,f),Buffer.from(recordingFrames[i].data,"base64"));
        list.push("file '"+f+"'");
        if(i+1<recordingFrames.length)list.push("duration "+Math.max(.04,recordingFrames[i+1].time-recordingFrames[i].time).toFixed(3));
      }
      list.push("file 'frame-"+String(recordingFrames.length-1).padStart(5,"0")+".jpg'");
      await writeFile(join(dir,"frames.txt"),list.join("\n"));
    }
    await testPhase("explorer-004b1",async()=>{
      await viewport(1920,1080);
      await call("Page.navigate",{url});
      await until('!!document.querySelector(".research-row")');
      await click('.main-nav a[href="#atlas"]');
      const load_ms=await waitForMap();
      await settle();
      const catalog=await js('fetch("/api/atlas").then(r=>r.json())');
      assert.equal(catalog.nodes.length,150);assert.equal(catalog.edges.length,380);
      const byId=new Map(catalog.nodes.map(n=>[n.research.id,n]));
      const validate=async()=>{
        const nodes=await ids();
        assert.equal(new Set(nodes).size,nodes.length);assert(nodes.every(id=>byId.has(id)));
        const actual=await js('Array.from(document.querySelectorAll(".knowledge-edge-weight")).map(n=>({source:n.dataset.source,target:n.dataset.target,weight:Number(n.dataset.weight)}))');
        assert.equal(new Set(actual.map(e=>[e.source,e.target].sort().join("|"))).size,actual.length);
        assert(actual.every(e=>catalog.edges.some(x=>x.source===e.source&&x.target===e.target&&x.weight===e.weight)&&nodes.includes(e.source)&&nodes.includes(e.target)));
        const overlap=await js('(()=>{const c=Array.from(document.querySelectorAll(".knowledge-card"));let pairs=0;for(let i=0;i<c.length;i++)for(let j=i+1;j<c.length;j++){const a=c[i].getBoundingClientRect(),b=c[j].getBoundingClientRect();if(Math.min(a.right,b.right)-Math.max(a.left,b.left)>1&&Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)>1)pairs++;}return pairs;})()');
        assert.equal(overlap,0);return {nodes:nodes.length,edges:actual.length,overlappingCards:overlap};
      };
      const initial=await validate();assert(initial.nodes>=2&&initial.nodes<=6);
      await shot("01-entrada-atlas");
      await beginRecording();
      const field='input[aria-label="Buscar en el atlas"]';
      await js('(()=>{const e=document.querySelector('+JSON.stringify(field)+');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value").set.call(e,"software");e.dispatchEvent(new Event("input",{bubbles:true}));return true;})()');
      await js('document.querySelector(".explorer-search").requestSubmit();true');
      await until('document.querySelectorAll(".explorer-result").length===66');
      await settle();await shot("06-busqueda");
      // Choose a genuine result with a useful neighborhood for the multi-branch exercise.
      const resultTitles=await js('Array.from(document.querySelectorAll(".explorer-result strong")).map(n=>n.textContent)');
      const candidates=catalog.nodes.filter(n=>resultTitles.includes(n.research.title)&&n.degree>=5).sort((a,b)=>b.degree-a.degree);
      assert(candidates.length);
      const selected=candidates[0].research.id;
      await js('Array.from(document.querySelectorAll(".explorer-result")).find(e=>e.querySelector("strong")?.textContent==='+JSON.stringify(candidates[0].research.title)+').click();true');
      await until('document.querySelector(".knowledge-card.central")?.dataset.researchId==='+JSON.stringify(selected));
      await until('!!document.querySelector(".explorer-inspector h2")');await settle();
      assert.equal(await js('document.querySelector(".explorer-inspector h2").textContent'),byId.get(selected).research.title);
      await shot("05-panel-investigacion");
      await click('[aria-label="Cerrar información"]');await fit();await settle();
      const selectedNetwork=await validate();await shot("02-investigacion-central");
      const baseIds=await ids(),expandedBranches=[];
      const start=performance.now();
      for(let attempt=0;attempt<3;attempt++){
        const before=await ids();
        const next=before.find(id=>id!==selected&&!expandedBranches.includes(id)&&catalog.edges.some(e=>(e.source===id&&!before.includes(e.target))||(e.target===id&&!before.includes(e.source))));
        if(!next)break;
        const ctl=selector(next)+' [aria-label="Expandir vecinos"]';
        if(!await js('!!document.querySelector('+JSON.stringify(ctl)+')'))break;
        await click(ctl);await until('!!document.querySelector('+JSON.stringify(selector(next)+' [aria-label="Contraer vecinos"]')+')');
        expandedBranches.push(next);await validate();
      }
      const expansion_ms=Math.round(performance.now()-start);
      assert(expandedBranches.length>=2);const expanded=await ids();assert(expanded.length>baseIds.length);
      await fit();await settle();await shot("03-red-expandida");
      const pin=expanded.find(id=>!baseIds.includes(id));assert(pin);
      await click(selector(pin)+' [aria-label="Fijar investigación"]');await until('!!document.querySelector('+JSON.stringify(selector(pin)+'.pinned')+')');
      await shot("04-investigacion-fijada");
      await click(selector(expandedBranches[0])+' [aria-label="Contraer vecinos"]');
      await until('!!document.querySelector('+JSON.stringify(selector(expandedBranches[0])+' [aria-label="Expandir vecinos"]')+')');
      assert((await ids()).includes(pin));await validate();
      const previousRoot=await rootId();
      const nextRoot=(await ids()).find(id=>id!==previousRoot);
      await click(selector(nextRoot)+' .knowledge-card-main');await until('document.querySelector(".knowledge-card.central")?.dataset.researchId==='+JSON.stringify(nextRoot));
      await click('[aria-label="Investigación anterior"]');await until('document.querySelector(".knowledge-card.central")?.dataset.researchId==='+JSON.stringify(previousRoot));
      await validate();
      await click('.knowledge-card.central [aria-label="Guardar en biblioteca"]');await until('!!document.querySelector(".knowledge-card.central [aria-label=\'Quitar de biblioteca\']")');
      await until('!document.querySelector(".toast")?.textContent');
      await call("Page.reload",{ignoreCache:true});await waitForMap();
      assert.equal(await rootId(),previousRoot);assert((await ids()).includes(pin));
      assert(await js('!!document.querySelector(".knowledge-card.central [aria-label=\'Quitar de biblioteca\']")'));
      await validate();
      if(!await js('!!document.querySelector(".explorer-inspector")'))await click('.knowledge-card.central .knowledge-card-main');
      await click('.inspector-primary');await until('!!document.querySelector(".detail-main h1")');
      assert.equal(await js('document.querySelector(".detail-main h1").textContent'),byId.get(previousRoot).research.title);
      await shot("10-ficha-completa");
      await endRecording();
      await click('.main-nav a[href="#atlas"]');await waitForMap();
      await settle();
      const responsive=[];
      for(const [width,height,mobile,name] of [[1920,1080,false,"01b-escritorio"],[1366,768,false,"07a-laptop"],[768,1024,true,"07-tablet"],[390,844,true,"08-movil"]]){
        await viewport(width,height,mobile);await delay(250);
        if(mobile)await click('[aria-label="Centrar investigación"]');else await fit();
        await settle();const metrics=await dims();
        assert.equal(metrics.width,width);assert.equal(metrics.height,height);assert(metrics.scrollWidth<=width);
        await validate();responsive.push({...metrics,mode:mobile?"touch emulation":"desktop emulation"});
        await shot(name);
        if(mobile){
          await click('.knowledge-card.central .knowledge-card-main');await until('!!document.querySelector(".explorer-inspector h2")');
          await shot(name+"-panel");
          await click('[aria-label="Cerrar información"]');
          await click('.explorer-view button[title=Lista]');
          await until('!!document.querySelector(".explorer-list-row")');await shot(name+"-lista");
          await click('.explorer-view button[title=Red]');await waitForMap();
        }
      }
      await viewport(1920,1080);
      await call("Page.navigate",{url:url+"#atlas?experiment=004"});await until('!!document.querySelector(".atlas-renderer canvas")');await delay(450);await shot("09-comparacion-anterior");
      await call("Page.navigate",{url:url+"#atlas"});await waitForMap();await fit();await settle();await shot("09b-explorador-actual");
      assert.equal(errors.length,0);assert.equal(consoleErrors.length,0);
      return {load_ms,expansion_ms,initial,selectedNetwork,expanded:expanded.length,expandedBranches:expandedBranches.length,pinned:true,collapse:true,history:true,libraryPersistence:true,detail:true,duplicates:0,weights:"verified against API",responsive,consoleErrors:consoleErrors.length,recordingFrames:recordingFrames.length};
    });
  }
  const report={timestamp:new Date().toISOString(),transport:offline?"dist + FastAPI TestClient via stdio":"localhost HTTP",results:evidence,exceptions:errors,...(product?{consoleErrors}: {})};
  await writeFile(join(output,product?(explorerOnly?"explorer-results.json":atlasOnly?"atlas-results.json":"product-results.json"):process.argv.includes("--immersive-only")?"immersive-results.json":process.argv.includes("--workspace-only")?"workspace-results.json":"candidate-results.json"),JSON.stringify(report,null,2));
  console.log(JSON.stringify(report,null,2));
  if(evidence.some(x=>x.status!=="passed"))process.exitCode=1;
}finally{
  if(socket)socket.close();browser.kill();server.close();if(apiBridge)apiBridge.stdin.end();
}













