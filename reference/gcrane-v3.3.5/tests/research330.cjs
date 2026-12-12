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
 await wait(120);assert.equal(errors.length,0);
 const d=JSON.parse(fs.readFileSync(path.join(root,'data/Research_Demo_v3.3.5.json')));
 assert.ok(ev('ready263'));assert.equal(w.document.getElementById('runOptimization').disabled,false);
 w.setPage('phase5');const rate=w.document.getElementById('rate330');assert.ok(rate.closest('#truckFields321'));rate.value='19.5';rate.dispatchEvent(new w.Event('change',{bubbles:true}));assert.equal(ev('state.site.research330.rate'),19.5);rate.value='18';rate.dispatchEvent(new w.Event('change',{bubbles:true}));assert.equal(ev('state.projectName'),d.projectName);w.setPage('site');
 const blocked=(rect)=>ev('GCPlacement262.blocksOutline('+JSON.stringify(rect)+',planOutline330().buffered)');
 assert.equal(blocked([[13,35],[16,35],[16,38],[13,38]]),false);assert.equal(blocked([[8,31],[11,31],[11,34],[8,34]]),true);
 const $=id=>w.document.getElementById(id);
 $('copyRings330').click();assert.ok(JSON.parse($('ringText330').value).length>0);
 $('ringText330').value=JSON.stringify([[[6,26],[23,26],[23,29],[6,29]]]);$('applyRings330').click();
 assert.ok(ev('state.site.manualRings330?.length'));$('resetRings330').click();
 for(const key of ['power','idlePowerKW','mobilizationCarbon'])ev('state.cranes[0].'+key+'=null');
 for(const field of ['cranePower','craneIdle25','craneMobilization25'])assert.equal($(field),null);assert.ok($('optGridEF').closest('.omit331'));
 const carbon=w.document.querySelector('[data-objective="carbon"]');
 carbon.checked=false;carbon.dispatchEvent(new w.Event('change',{bubbles:true}));assert.ok($('rate330').closest('#truckFields321'));
 ev('state.site.research330.rate=null');const withoutRate=ev('A25.buildProblem(projectInput25(),opts25())');assert.equal(withoutRate.knownObjectives311.carbon,false);
 carbon.checked=true;carbon.dispatchEvent(new w.Event('change',{bubbles:true}));assert.ok(!$('rate330').closest('.omit331'));
 assert.throws(()=>ev('A25.buildProblem(projectInput25(),opts25())'),/trailer emission rate/);
 ev('state.site.research330.rate=18');assert.ok(w.document.querySelector('#navigation button.active .ico svg'));
 const direct=ev('projectInput25()');assert.equal(direct.bindingInput263.slots.length,2);
 w.setPage('optimization');
 assert.equal($('jibZ330'),null);
 const edit=(i,key,value)=>{const input=w.document.querySelector('[data-slot311="'+i+'"] [data-height333="'+key+'"]');input.value=value;input.dispatchEvent(new w.Event('change',{bubbles:true}));};
 edit(0,'installedJibM333','');assert.throws(()=>ev('projectInput25()'),/คู่มือ|installed jib/);
 edit(0,'installedJibM333','27.5');edit(0,'installedHookM333','28');assert.throws(()=>ev('projectInput25()'),/ความสูงตะขอ|hook height/);
 edit(0,'installedHookM333','21');
 ev("state.site.research330.jibZ=9999");assert.equal(ev('projectInput25().bindingInput263.slots.length'),2);
 w.restoredState(JSON.parse(ev('JSON.stringify(state)')));w.setPage('optimization');
 assert.equal(w.document.querySelector('[data-slot311="0"] [data-height333="installedJibM333"]').value,'27.5');
 const probe=ev('A25.buildProblem(projectInput25(),opts25())');
 probe.sites[1].z=4;probe.cranes[1].position.z=4;
 const shifted=w.GenCraneEngine.resolveCranes(probe);
 assert.equal(w.GenCraneEngine.craneStateAt(shifted[1],1,[],shifted,probe.assumptions,0).jibZ,38);
 const high={weightKg:100,halfHeightM:0,destination:{x:40,y:20,z:23}};
 for(const [i,expected] of [[0,'fail'],[1,'pass']]){
   const c=shifted[i],t={x:c.position.x+4,y:c.position.y,z:0};
   const r=w.GenCraneBinding263.liftCheck({...c.model,hookHeight:c.hookHeightM},c.position,{...high,destination:{...high.destination,x:c.position.x+5}},t,{riggingKg:0,riggingHeightM:0});
   assert.equal(r.status,expected);
 }

 ev("state.cranes.push({...state.cranes[0],id:'long330',jib:30,chart:[[2,6000],[30,2000]]})");
 assert.equal(ev('projectInput25().bindingInput263.slots[0].configurationId'),'long330');
 ev("state.cranes.pop()");
 w.setPage('optimization');
 // Saving zero yaw on a linked crane must retain both installation heights.
 w.setPage('site');w.choosePlacement262('CR1');
 $('craneYaw262').value='15';$('craneYaw262').dispatchEvent(new w.Event('input',{bubbles:true}));$('applyCrane262').click();
 $('craneYaw262').value='0';$('applyCrane262').click();
 assert.equal(ev("placedCranes262()[0].crane262.yaw"),0);
 assert.equal(ev("placedCranes262()[0].crane262.installedJibM333"),27.5);
 assert.equal(ev("placedCranes262()[0].crane262.installedHookM333"),21);
 w.setPage('optimization');assert.match($('countHost322').textContent,/CR1.*CR2/);
 assert.equal($('countHost322').parentElement.id,'page-optimization');
 edit(0,'installedHookM333','29');assert.equal(w.document.querySelector('[data-height333="installedHookM333"]').getAttribute('aria-invalid'),'true');
 edit(0,'installedHookM333','21');
 const incomplete=JSON.parse(JSON.stringify(d));incomplete.cranes[0].hook=null;w.restoredState(incomplete);w.setPage('optimization');$('runOptimization').click();await waitFor(()=>!ev('activeRun25')&&!$('fixInput334').hidden);
 $('fixInput334').click();assert.equal(ev('currentPage'),'cranes');assert.equal(w.document.activeElement.id,'craneHook');assert.equal($('craneHook').getAttribute('aria-invalid'),'true');
 w.restoredState(d);w.setPage('optimization');
 ev("placedCranes262()[0].points=[[-10,-10]]");$('runOptimization').click();await waitFor(()=>!ev('activeRun25')&&!$('fixInput334').hidden);
 $('fixInput334').click();assert.equal(ev('currentPage'),'site');assert.equal(ev('selectedPlacement262().id'),'CR1');
 w.restoredState(d);w.setPage('optimization');
 // Generate the manual baseline and search over the identical two fixed foundations.
 const report={};
 for(const manual of [true,false]){
   if(manual)w.runOptimization(true);else $('runOptimization').click();await waitFor(()=>!!ev('state.analysis')&&!ev('activeRun25'),1800);
   const r=ev('selectedEvaluation25()'),summary=ev('state.solutions[selectedSolution]');
   assert.equal(r.assumptions.trailerRate330,18);assert.ok(r.truckTrips.length>0);assert.equal(r.cranes.length,2);
   const sum=r.truckTrips.reduce((v,t)=>v+(t.exit-t.entry)*18/60,0);assert.ok(Math.abs(sum-r.objectives.carbon)<1e-7);
   assert.ok(r.truckTrips.every(t=>Math.abs(t.carbon-(t.exit-t.entry)*.3)<1e-7));
   const levels=r.cranes.map((c,i)=>w.GenCraneEngine.craneStateAt(c,i,r.schedule,r.cranes,r.assumptions,0).jibZ);
   assert.deepEqual(Array.from(levels),[27.5,34]);
   assert.deepEqual(Array.from(r.cranes,c=>c.hookHeightM),[21,24]);
   assert.ok(r.schedule.every(row=>row.availableHookHeightM===r.cranes.find(c=>c.id===row.craneId).hookHeightM));
   assert.ok($('installedResults333'));
   const key=manual?'baseline':'search';report[key]={evaluations:ev('state.analysis.run.evaluations'),feasible:r.feasible,violations:r.violationCounts322,minutes:r.objectives.time,carbonKg:sum,truckMinutes:sum/.3,positions:r.cranes.map(c=>c.position),jibZ:levels,trips:r.truckTrips.length,lifts:r.schedule.map(s=>({lift:s.liftId,crane:s.craneId,start:s.start,empty:s.emptyFlight.find(k=>k.polar)?.polar.da,loaded:s.loadedFlight.find(k=>k.polar)?.polar.da}))};
   console.log(key,report[key].evaluations,r.feasible,r.objectives.time,sum);
   if(!r.feasible)console.log('issues',r.violations.slice(0,3));
   w.openSimulation280();w.seekPlayback280(r.schedule[0].start+r.schedule[0].emptyMinutes*.5);assert.match(w.document.getElementById('separation330').textContent,/CR1/);ev('sampleButton330.click()');assert.equal(ev('sampleResult330.hidden'),false);w.setPage('optimization');
 }
 const saved=ev('JSON.stringify(state)');
 w.restoredState(JSON.parse(saved));
 const replay=ev('selectedEvaluation25()');assert.deepEqual(Array.from(replay.cranes,(c,i)=>w.GenCraneEngine.craneStateAt(c,i,replay.schedule,replay.cranes,replay.assumptions,0).jibZ),[27.5,34]);
 assert.deepEqual(report.baseline.positions,report.search.positions);
 fs.writeFileSync(path.join(root,'RESEARCH_VALIDATION.json'),JSON.stringify(report,null,2));
 assert.ok(report.baseline.feasible && report.search.feasible);assert.equal(errors.length,0);process.exit(0);
}main().catch(e=>{console.error(e,w.document.getElementById('optStatus')?.textContent,w.document.getElementById('toast')?.textContent);process.exit(1)});