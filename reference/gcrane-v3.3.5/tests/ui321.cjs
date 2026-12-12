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
 await wait(100);assert.equal(errors.length,0);w.restoredState(w.makeDemo320());w.setPage('optimization');
 ev("slotChoice311(0).yawMode321='optimize';slotChoice311(0).yaws321=[0,15,30,45,60,75,90];renderSettings263()");
 assert.equal(w.document.querySelector('[data-angle321="mode"]').value,'optimize');assert.ok(w.document.getElementById('runSummary321').textContent.includes('7'));
 const p=ev('GenCraneAdapterV25.buildProblem(projectInput25(),opts25())');fs.writeFileSync(path.join(root,'tests/phase6c-problem.json'),JSON.stringify(p));
 assert.equal(p.assumptions.separateRigging321,true);assert.equal(p.binding263.slots[0].pairs.length,6);console.log('PASS UI rotation choices and split allowances enter actual worker problem; square symmetry removes 90° duplicate');
 w.setPage('logistics');assert.equal(ev('currentPage'),'phase5');assert.equal(w.document.getElementById('truckFleet').closest('section').id,'transport321');assert.equal(w.document.querySelector('#navigation [data-page="logistics"]').hidden,true);
 w.document.getElementById('routeMode321').value='optimize';for(const o of w.document.getElementById('globalYards321').options)o.selected=true;w.document.getElementById('applyRoutes321').click();assert.equal(ev("state.elements.filter(e=>e.planning300?.route==='optimize').length"),10);assert.equal(ev("state.elements.find(e=>e.id==='D1').planning300.route"),'direct');console.log('PASS optimize all preserves two locked exceptions and uses selected yards');
 w.document.getElementById('routeMode321').value='manual';w.document.getElementById('applyRoutes321').click();assert.equal(ev("state.elements.filter(e=>e.planning300?.route==='optimize').length"),0);assert.equal(ev("state.elements.find(e=>e.id==='D2').planning300.route"),'stock');
 ev("phaseItem300='D3';renderPhase300()");w.document.getElementById('itemRigging321').value='125.75';w.document.getElementById('itemHeight321').value='1.25';w.document.getElementById('routeLock321').checked=true;w.document.getElementById('saveItem300').click();assert.equal(ev("state.elements.find(e=>e.id==='D3').planning300.riggingKg321"),125.75);
 const saved=ev('JSON.stringify(state)');w.restoredState(JSON.parse(saved));assert.equal(ev("state.elements.find(e=>e.id==='D3').planning300.riggingHeight321"),1.25);console.log('PASS manual mode, task overrides, route locking and project reload');
 w.setPage('cranes');w.loadCraneForm();w.document.getElementById('hookMass321').value='90.25';w.document.getElementById('chartBasis321').value='gross';assert.equal(w.commitConfiguration260(),true);assert.equal(ev('selectedConfiguration260().geometry26.hookMassKg321'),90.25);console.log('PASS hook block is an editable configuration value');
 w.decorate321();assert.equal(w.document.querySelector('.help-button321'),null);assert.ok([...w.document.querySelectorAll('#navigation [data-page]:not([hidden])')].every(b=>b.getAttribute('aria-label')));console.log('PASS field help icons removed and navigation labels retained');
 w.restoredState(w.makeDemo320());ev("slotChoice311(0).yawMode321='optimize';slotChoice311(0).yaws321=[0,45];renderSettings263()");w.setPage('optimization');w.document.getElementById('runOptimization').click();await waitFor(()=>!!ev('state.analysis'),1200);assert.ok(ev('state.solutions.some(s=>s.feasible)'));assert.ok(ev('state.solutions[0].active[0].baseFootprint321.length')===4);assert.ok(w.document.getElementById('anglesResult321'));console.log('PASS actual worker returns angle/footprint and visible result');
 const project=ev('JSON.stringify(state)');w.restoredState(JSON.parse(project));assert.ok(ev('state.analysis'));assert.equal(ev('selectedEvaluation25().cranes[0].baseFootprint321.length'),4);console.log('PASS saved optimized footprint survives complete UI restore');
 assert.equal(errors.length,0);process.exit(0);
}main().catch(e=>{console.error(e);console.error(w.document.getElementById('optStatus')?.textContent);process.exit(1)});
