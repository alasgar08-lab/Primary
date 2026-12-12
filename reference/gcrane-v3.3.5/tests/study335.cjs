// DOM integration tests without a browser; graphics context is stubbed.
const fs=require('fs'),path=require('path'),vm=require('vm'),assert=require('node:assert/strict');
const {JSDOM,VirtualConsole}=require('jsdom');
const root=path.resolve(__dirname,'..'),html=fs.readFileSync(path.join(root,'dist/index.html'),'utf8'),errors=[],urls=new Map();
const consoleProxy=new VirtualConsole();consoleProxy.on('jsdomError',e=>{if(!/navigation/.test(e.message)){errors.push(e);console.error(e.message,e.detail?.stack||'');}});consoleProxy.on('error',e=>console.error('APP',e));
let id=0;const dom=new JSDOM(html,{url:'https://local.test/',runScripts:'dangerously',pretendToBeVisual:true,virtualConsole:consoleProxy,beforeParse(w){
 w.localStorage.setItem('iiigcrane_v331',fs.readFileSync(path.join(root,'data/Research_Demo_v3.3.5.json'),'utf8'));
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
 await wait(120);
 const $=id=>w.document.getElementById(id);
 w.restoredState(w.makeDemo320());w.setPage('optimization');
 fs.writeFileSync(path.join(root,'data/Yard_Study_v3.3.5.json'),ev('JSON.stringify(state)'));
 const fixture=fs.readFileSync(path.join(root,'data/Yard_Study_v3.3.5.json'),'utf8');
 const file=$('projectFile311');Object.defineProperty(file,'files',{configurable:true,value:[{name:'Yard_Study_v3.3.5.json',text:async()=>fixture}]});
 await file.onchange({target:file});assert.equal(ev('currentPage'),'bim');w.setPage('optimization');
 const p=ev('A25.buildProblem(projectInput25(),opts25())');
 const model=p.models[0],t=p.trailers[0];t.x=0;t.y=5;t.z=0;
 const lift=p.lifts[0];lift.destination={x:0,y:12,z:18};delete lift.pickup;lift.allowedPickupIds300=[t.id];lift.weight=.9;
 p.lifts=[lift];const initial=p.binding263.slots[0],slot=(id,x,z,h)=>({...initial,id,heights333:{[model.id]:{jib:h+3,hook:h}},pairs:[{...initial.pairs[0],x,y:0,z,configurationId:model.id}]});
 const cases=[];
 for(const n of [1,2,3]){
   p.binding263.slots=[slot('A',-8,0,12),slot('B',6,3,24),slot('C',80,0,24)].slice(0,n);
   const report=w.screenProblem263(p);const rows=Array.from(report.byCrane);
   assert.equal(rows.length,n);assert.ok(rows[0].fail.includes('HOOK_HEIGHT'));assert.equal(rows[0].availableHookZ,12);assert.ok(Math.abs(rows[0].radiusDestination-Math.hypot(8,12))<1e-8);
   if(n>=2){assert.equal(rows[1].status,'pass');assert.equal(rows[1].availableHookZ,27);}if(n===3)assert.ok(rows[2].fail.includes('DESTINATION_RADIUS'));
   cases.push({n,rows});
 }
 lift.weight=1000;const overloaded=w.screenProblem263(p).byCrane;
 assert.ok(overloaded.every(r=>r.status==='fail'));assert.ok(overloaded[1].grossKg>overloaded[1].capacityDestinationKg);cases.push({n:3,case:'overweight',rows:overloaded});
 w.document.getElementById('precheck263').click();assert.ok($('liftScreen263').querySelector('select'));
 ev('panel335.open=true;drawStudy335()');$('start335').click();
 for(let i=0;i<1800&&ev('worker335!==null');i++)await wait(100);
 assert.equal(ev('worker335'),null);const runs=JSON.parse(ev('JSON.stringify(records335)'));
 assert.equal(runs.length,4,$('status335').textContent);
 for(const r of runs){
   assert.ok(r.feasible,JSON.stringify(r.violations));assert.equal(r.trips.length,12);
   const installs=r.items.filter(i=>i.operation==='install');assert.equal(installs.length,12);
   assert.equal(new Set(installs.map(i=>i.id)).size,12);
   assert.equal(installs.find(i=>i.id==='D1').yard,'');assert.equal(installs.find(i=>i.id==='D2').yard,'YARD-A');
   for(const i of installs.filter(v=>v.yard)){assert.ok(['YARD-A','YARD-B'].includes(i.yard));assert.ok(r.items.some(v=>v.id===i.id&&v.operation==='unload'));}
   assert.equal(r.items.length,12+installs.filter(i=>i.yard).length);
   for(const t of r.trips)assert.ok(Math.abs((t.exit-t.entry)*r.rate/60-t.carbon)<1e-7);
   assert.ok(Math.abs(r.trips.reduce((a,t)=>a+t.carbon,0)-r.carbon)<1e-6);
 }
 fs.writeFileSync(path.join(root,'Study_v3.3.5.json'),JSON.stringify({cases,runs},null,2));
 assert.ok($('details335').querySelectorAll('table').length===2);
 let exported;w.download=(name,body)=>{exported=JSON.parse(body);};$('download335').click();
 assert.deepEqual(exported.runs.map(r=>r.minutes),runs.map(r=>r.minutes));assert.equal(exported.inputs.budget,24);assert.equal(exported.inputs.cranes.length,1);
 $('details335').querySelector('select').value='2';$('details335').querySelector('select').dispatchEvent(new w.Event('change'));
 assert.equal(ev('chosen335'),2);$('replay335').click();assert.equal(ev('currentPage'),'simulation');assert.equal(ev('playback280.result.objectives.time'),runs[2].minutes);assert.equal(ev('playback280.result.schedule.length'),runs[2].items.length);
 w.seekPlayback280(ev('playback280.max'));assert.equal($('simCompleted280').textContent,'12 / 12');assert.equal(errors.length,0);
 console.log('PASS',runs.map(r=>[r.seed,r.minutes,r.items.length,r.wait,r.carbon]));process.exit(0);
}
main().catch(e=>{console.error(e);process.exit(1)});
