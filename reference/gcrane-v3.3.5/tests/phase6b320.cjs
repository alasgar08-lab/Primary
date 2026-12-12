// DOM integration tests without a browser; graphics context is stubbed.
const fs=require('fs'),path=require('path'),vm=require('vm'),assert=require('node:assert/strict');
const {JSDOM,VirtualConsole}=require('jsdom');
const root=path.resolve(__dirname,'..'),html=fs.readFileSync(path.join(root,'dist/index.html'),'utf8'),errors=[],urls=new Map();
const consoleProxy=new VirtualConsole();consoleProxy.on('jsdomError',e=>{if(!/navigation/.test(e.message)){errors.push(e);console.error(e.message,e.detail?.stack||'');}});consoleProxy.on('error',e=>console.error('APP',e));
let id=0;const dom=new JSDOM(html,{url:'https://local.test/',runScripts:'dangerously',pretendToBeVisual:true,virtualConsole:consoleProxy,beforeParse(w){
 w.confirm=()=>true;w.alert=()=>{};w.matchMedia=()=>({matches:false,addListener(){},removeListener(){},addEventListener(){}});w.ResizeObserver=class{observe(){}disconnect(){}};
 w.HTMLElement.prototype.scrollIntoView=function(){};w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};w.HTMLDialogElement.prototype.close=function(){this.open=false;};w.HTMLElement.prototype.setPointerCapture=function(){};
 const context=new Proxy({measureText:t=>({width:String(t).length*7}),createLinearGradient:()=>({addColorStop(){}}),createRadialGradient:()=>({addColorStop(){}}),getImageData:()=>({data:new Uint8ClampedArray(4)}),canvas:null},{get:(o,k)=>k in o?o[k]:()=>{},set:(o,k,v)=>(o[k]=v,true)});
 w.HTMLCanvasElement.prototype.getContext=function(type){context.canvas=this;return type==='2d'?context:null;};
 Object.defineProperty(w.HTMLElement.prototype,'clientWidth',{get(){return this.tagName==='CANVAS'?800:1000;}});Object.defineProperty(w.HTMLElement.prototype,'clientHeight',{get(){return this.id==='simTimeline280'?125:500;}});
 w.HTMLElement.prototype.getBoundingClientRect=function(){return {x:0,y:0,left:0,top:0,right:800,bottom:500,width:800,height:500};};
 w.Blob=Blob;w.URL.createObjectURL=blob=>{const url='blob:test'+(++id);urls.set(url,blob);return url;};w.URL.revokeObjectURL=()=>{};
 w.Worker=class{constructor(url){this.dead=false;this.ready=urls.get(url).text().then(code=>{const c=vm.createContext({console,performance,setTimeout,clearTimeout});c.self=c;c.postMessage=data=>{if(!this.dead)this.onmessage?.({data:JSON.parse(JSON.stringify(data))});};vm.runInContext(code,c);return c;});}postMessage(data){this.ready.then(c=>{if(!this.dead)c.onmessage({data:JSON.parse(JSON.stringify(data))});}).catch(e=>this.onerror?.(e));}terminate(){this.dead=true;}};
}});
const w=dom.window,ev=s=>w.eval(s),wait=ms=>new Promise(r=>setTimeout(r,ms));
async function waitFor(fn,attempts=100){for(let i=0;i<attempts;i++){if(fn())return;await wait(30);}throw Error('Timed out waiting for worker');}

async function main(){
 await wait(150);assert.equal(errors.length,0);
 w.restoredState(w.makeDemo320());w.setPage('optimization');w.renderSettings263();
 const result=ev(`(()=>{const p=GenCraneAdapterV25.buildProblem(projectInput25(),opts25()),a=GenCraneAdapterV25.createAdapter(p,opts25());const direct=a.seedVector.slice(),stock=direct.slice();for(let i=stock.length-p.routing320.choices.length;i<stock.length;i++)stock[i]=.4;const rd=a.evaluate(a.decode(direct)),rs=a.evaluate(a.decode(stock));return {p,aDim:a.dimensions,direct,stock,rd,rs};})()`);
 assert.equal(result.rd.result.schedule.length,13);assert.equal(result.rs.result.schedule.length,23);assert.equal(result.rd.result.truckTrips.length,12);assert.equal(result.rs.result.truckTrips.length,12);assert.equal(result.rd.result.inventory300.length,1);assert.equal(result.rs.result.inventory300.length,11);
 console.log('PASS independent counts: 12 pieces + 1 / 11 stock unloads = 13 / 23 lifts; both 12 trucks');
 assert.ok(result.rd.feasible,JSON.stringify(result.rd.result.violations));assert.ok(result.rs.feasible,JSON.stringify(result.rs.result.violations));
 console.log('PASS direct and selected-yard variants feasible with readiness, binding and capacity');
 w._p320=JSON.parse(JSON.stringify(result.p));w._b320=JSON.parse(JSON.stringify(result.stock));const yardB=ev(`(()=>{const a=GenCraneAdapterV25.createAdapter(_p320,opts25()),v=_b320.slice();for(let i=v.length-10;i<v.length;i++)v[i]=.99;return a.evaluate(a.decode(v));})()`);assert.ok(yardB.result.routing320.every(r=>r.yardId==='YARD-B'));assert.equal(yardB.result.inventory300.filter(r=>r.yardId==='YARD-B').length,10);
 for(const r of [result.rs.result,yardB.result]){assert.ok(r.yardMetrics300.every(y=>y.peak<=y.capacity));assert.equal(r.metrics.costBreakdown.stockHandling,330);for(const i of r.inventory300)assert.ok(i.consumed>=i.arrived);}
 console.log('PASS second allowed yard, inventory timing/capacity and hand-calculated handling cost: 11 × 30 = 330 THB');
 assert.throws(()=>ev(`(()=>{const d=JSON.parse(JSON.stringify(projectInput25()));d.elements.find(e=>e.planning300?.route==='optimize').planning300.allowedYardIds320=['NO-YARD'];return GenCraneAdapterV25.buildProblem(d,opts25());})()`),/unknown stockyard/);
 console.log('PASS missing user-selected yard is rejected');

 const saved=JSON.stringify(result.p);w._saved320=JSON.parse(saved);w._v320=JSON.parse(JSON.stringify(result.stock));const replay=ev('GenCraneAdapterV25.createAdapter(_saved320,opts25());');const rr=replay.evaluate(replay.decode(w._v320));assert.equal(rr.result.schedule.length,23);assert.equal(rr.result.objectives.time,result.rs.result.objectives.time);console.log('PASS serialized optimization problem replays route genes deterministically');
 w.document.getElementById('runOptimization').click();await waitFor(()=>!!ev('state.analysis'),1200);assert.ok(ev('state.solutions.some(s=>s.feasible)'));assert.ok(ev('selectedEvaluation25().routing320.length')===10);console.log('PASS worker optimizer searches per-item route genes and returns selected routing');
 assert.equal(w.document.querySelectorAll('#routingTable320 tbody tr').length,10);
 w.openSimulation280(0);assert.ok(ev('playback280.result.schedule.length')>=13);w.seekPlayback280(ev('playback280.max'));assert.equal(w.document.getElementById('simCompleted280').textContent,'12 / 12');console.log('PASS optimized route simulation completes all 12 installations');
 w.setPage('cranes');w.loadCraneForm();assert.equal(w.document.querySelector('.fit-panel254').hidden,false);assert.ok(w.document.querySelector('#fitRadius320'));const known=ev('GCMath254.fit([[1,9],[2,8],[3,7]],"linear")');assert.ok(Math.abs(known.coefficients[0]-10)<1e-9);assert.ok(Math.abs(known.coefficients[1]+1)<1e-9);assert.equal(known.r2,1);console.log('PASS restored fitting: C(r)=10-r, R²=1 on hand-computed points');
 const lib=JSON.parse(fs.readFileSync(path.join(root,'data/Crane_Library_v3.2.0.json')));w.importLibrary311(lib);assert.equal(ev('state.cranes.length'),310);assert.equal(ev('state.craneModels26.length'),11);assert.ok(w.document.getElementById('start320').textContent.includes('310'));console.log('PASS external PDF data fills editable forms: 11 models / 310 configurations from 10 PDFs');
 assert.equal(errors.length,0);console.log('10 Phase 6B integration checks passed');process.exit(0);
}
main().catch(e=>{console.error(e);console.error(w.document.getElementById('optStatus')?.textContent);process.exit(1)});
