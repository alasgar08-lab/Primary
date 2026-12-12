// Append diagnostic examples without spreading an unbounded array into call arguments.
function appendViolations322(result, extra){
 const n=extra.totalCount322??extra.length;
 if(!result.violationCounts322){result.violationCounts322={};for(const x of result.violations||[])result.violationCounts322[x.code]=(result.violationCounts322[x.code]||0)+1;result.violationRecordCount322=(result.violations||[]).length;}
 const counts=extra.counts322||extra.reduce((a,x)=>(a[x.code]=(a[x.code]||0)+1,a),{});
 for(const [code,count] of Object.entries(counts))result.violationCounts322[code]=(result.violationCounts322[code]||0)+count;
 result.violationRecordCount322+=n;for(const x of extra)if(result.violations.length<1000)result.violations.push(x);
 if(result.violations.length>1000)result.violations.length=1000;
 result.violationsTruncated322=result.violationRecordCount322>result.violations.length;
 return n;
}
/* Project geometry and replay helpers, shared by browser, workers and tests. */
(function(root){
 'use strict';
 const finite=Number.isFinite, EPS=1e-7;
 function terrain(site,x,y){
  let sum=0,weights=0;
  for(const p of site.terrain||[]){if(![p.x,p.y,p.z].every(finite))continue;const d=(p.x-x)**2+(p.y-y)**2;if(d<EPS*EPS)return p.z;sum+=p.z/d;weights+=1/d;}
  return weights?sum/weights:(finite(site.baseZ)?site.baseZ:0);
 }
 function roadPoints(site,shape){return (shape.direction290===-1?shape.points.slice().reverse():shape.points).map(p=>[p[0],p[1],finite(p[2])?p[2]:shape.followTerrain280?terrain(site,p[0],p[1]):finite(shape.elevation254)?shape.elevation254:terrain(site,p[0],p[1])]);}
 function siteObstacles(data){
  return (data.site?.shapes||[]).filter(s=>s.kind==='obstacle').map(s=>{
   if(!finite(s.height280)||s.height280<=0)throw Error((s.name||s.id)+': ระบุความสูงสิ่งกีดขวางมากกว่า 0 m ในข้อมูลวัตถุไซต์');
   const z=finite(s.elevation254)?s.elevation254:terrain(data.site,s.points[0][0],s.points[0][1]);
   const xs=s.points.map(p=>p[0]),ys=s.points.map(p=>p[1]),pad=Math.max(0,s.buffer||0);
   return {id:'SITE:'+s.id,name:s.name,siteObject:true,bbox:[Math.min(...xs)-pad,Math.min(...ys)-pad,z,Math.max(...xs)+pad,Math.max(...ys)+pad,z+s.height280],z,stage:0};
  });
 }
 function pointIn(p,poly){let yes=false;for(let i=0,j=poly.length-1;i<poly.length;j=i++){
  const a=poly[j],b=poly[i],cross=(p.x-a[0])*(b[1]-a[1])-(p.y-a[1])*(b[0]-a[0]);
  if(Math.abs(cross)<EPS&&p.x>=Math.min(a[0],b[0])-EPS&&p.x<=Math.max(a[0],b[0])+EPS&&p.y>=Math.min(a[1],b[1])-EPS&&p.y<=Math.max(a[1],b[1])+EPS)return true;
  if((a[1]>p.y)!==(b[1]>p.y)&&p.x<(b[0]-a[0])*(p.y-a[1])/(b[1]-a[1])+a[0])yes=!yes;
 }return yes;}
 function segmentBox(a,b,box,pad=0){
  let lo=0,hi=1;
  for(let i=0;i<2;i++){const k=i?'y':'x',d=b[k]-a[k],min=box[i]-pad,max=box[i+3]+pad;
   if(Math.abs(d)<EPS){if(a[k]<min||a[k]>max)return false;continue;}
   let t0=(min-a[k])/d,t1=(max-a[k])/d;if(t0>t1)[t0,t1]=[t1,t0];lo=Math.max(lo,t0);hi=Math.min(hi,t1);if(lo>hi)return false;
  }return true;
 }
 function sampleTimes(row){
  const out=[row.start,row.installedAt,row.end];let t=row.start;
  for(const legs of [row.emptyFlight,row.loadedFlight,row.parkFlight]){
   if(legs===row.parkFlight)t=row.installedAt;
   for(const leg of legs||[]){const d=Math.hypot(leg.to.x-leg.from.x,leg.to.y-leg.from.y),n=Math.max(1,Math.min(240,Math.ceil(Math.max(d,.0,Math.abs(leg.polar?.da||0)/.035))));for(let i=0;i<=n;i++)out.push(t+leg.minutes*i/n);t+=leg.minutes;}
  }return [...new Set(out)].sort((a,b)=>a-b);
 }
 function checkPaths(p,result,E){
  const rows=result.schedule||[],cranes=result.cranes||[],obstacles=p.geometry?.obstacles||[],initial=new Set(p.geometry?.initialObstacleIds||[]),installed=new Map(rows.map(r=>[String(r.sourceId),r.installedAt]));
  const forbidden=p.geometry?.noFlyZones280||[],gap=p.assumptions.craneStructureClearanceM||1,issues=[],seen=new Set();issues.totalCount322=0;issues.counts322={};
  const boundsById=new Map(obstacles.map(o=>[o.id,o])),rowsById=new Map(rows.map(r=>[r.liftId,r])),relevantByCrane=new Map(cranes.map((c,i)=>{const z=E.craneStateAt(c,i,rows,cranes,result.assumptions,0).jibZ;return [c.id,obstacles.filter(o=>z+gap>=o.bbox[2]&&z-gap<=o.bbox[5])];}));
  const add=(code,row,c,o,t)=>{const key=[code,row?.liftId||'INITIAL',c.id,o.id].join('|');if(seen.has(key))return;seen.add(key);issues.totalCount322++;issues.counts322[code]=(issues.counts322[code]||0)+1;if(issues.length<500)issues.push({code,amount:1,message:code==='SITE_JIB_CLEARANCE'?'Jib/counter-jib intersects an obstacle envelope.':'Loaded path enters a no-load zone.',liftId:row?.liftId||'INITIAL',craneId:c.id,obstacleId:o.id,obstacleName:o.name,time:t});};
  const poses=[...rows.map(row=>({row,c:cranes.find(c=>c.id===row.craneId),times:sampleTimes(row)})),...cranes.map(c=>({row:null,c,times:[0]}))];
  for(const {row,c,times} of poses){seen.clear();if(!c)continue;const relevant=relevantByCrane.get(c.id)||[];if(!relevant.length&&!forbidden.length)continue;const ci=cranes.indexOf(c);
   for(const t of times){const pose=E.craneStateAt(c,ci,rows,cranes,result.assumptions,t);
    for(const o of relevant){if(!initial.has(o.id)&&!(installed.has(o.id)&&installed.get(o.id)<=t+EPS))continue;if(o.removeAtLiftId300){const removal=rowsById.get(o.removeAtLiftId300);if(removal&&t>=removal.start+removal.emptyMinutes-EPS)continue;}const b=o.bbox;
     if(pose.jibZ+gap<b[2]||pose.jibZ-gap>b[5])continue;
     if(segmentBox(pose.jib[0],pose.jib[1],b,gap))add('SITE_JIB_CLEARANCE',row,c,o,t);
    }
    if(row&&t>=row.start+row.emptyMinutes-EPS&&t<row.installedAt-EPS)for(const zone of forbidden){
     const load=boundsById.get(String(row.sourceId)),hx=load?(load.bbox[3]-load.bbox[0])/2:0,hy=load?(load.bbox[4]-load.bbox[1])/2:0,box=[pose.hook.x-hx,pose.hook.y-hy,0,pose.hook.x+hx,pose.hook.y+hy,0];
     const corners=[[box[0],box[1]],[box[3],box[1]],[box[3],box[4]],[box[0],box[4]]];
     if(corners.some(q=>pointIn({x:q[0],y:q[1]},zone.points))||zone.points.some((q,i)=>segmentBox({x:q[0],y:q[1]},{x:zone.points[(i+1)%zone.points.length][0],y:zone.points[(i+1)%zone.points.length][1]},box)))add('NO_LOAD_ZONE',row,c,zone,t);
    }
   }
  }return issues;
 }
 function traceAt(trace,t){if(!trace?.length)return 0;if(t<=trace[0][0])return trace[0][1];if(t>=trace.at(-1)[0])return trace.at(-1)[1];let lo=0,hi=trace.length-1;while(lo+1<hi){const m=(lo+hi)>>1;if(trace[m][0]<t)lo=m;else hi=m;}const a=trace[lo],b=trace[hi];return a[1]+(b[1]-a[1])*(t-a[0])/(b[0]-a[0]||1);}
 function roadAt(road,s){const points=road.points,ds=road.distances;let i=1;while(i<ds.length-1&&ds[i]<s)i++;const a=points[i-1],b=points[i],u=Math.max(0,Math.min(1,(s-ds[i-1])/(ds[i]-ds[i-1]||1)));return {x:a.x+(b.x-a.x)*u,y:a.y+(b.y-a.y)*u,z:a.z+(b.z-a.z)*u,angle:Math.atan2(b.y-a.y,b.x-a.x)};}
 function truckAt(trip,road,t){if(t<trip.entry||t>=trip.exit)return null;const movingIn=t<trip.arrival,movingOut=t>=trip.roadExitStart;const s=movingIn?traceAt(trip.inTrace,t):movingOut?traceAt(trip.outTrace,t):trip.stopDistance;return {...roadAt(road,s),phase:movingIn?'inbound':movingOut?'outbound':'waiting',loaded:t<trip.hookAtPickup};}
 function liftPhase(row,t){if(t<row.start)return 'pending';if(t<row.start+row.emptyMinutes)return 'empty';if(t<row.start+row.emptyMinutes+row.loadedMinutes)return 'loaded';if(t<row.installedAt)return 'setup';if(t<row.end)return 'park';return 'complete';}
 function fingerprint(data){let h=2166136261;const text=JSON.stringify(data);for(let i=0;i<text.length;i++)h=Math.imul(h^text.charCodeAt(i),16777619);return (h>>>0).toString(16)+':'+text.length;}
 root.GCSpatial280={terrain,roadPoints,siteObstacles,pointIn,segmentBox,checkPaths,sampleTimes,traceAt,roadAt,truckAt,liftPhase,fingerprint};
})(typeof globalThis==='undefined'?self:globalThis);

/* Phase 5 contract: explicit readiness, two crane operations for stored pieces,
   fixed screened storage slots, and one independent evaluation ledger. */
(function(root){
'use strict';
const clone=x=>JSON.parse(JSON.stringify(x)),finite=Number.isFinite,EPS=1e-7;
function nonnegative(v,label,fallback=0){if(v===undefined)return fallback;if(!finite(v)||v<0)throw Error(label+': ต้องเป็นตัวเลขตั้งแต่ 0');return v;}
function phaseKey(p,l){let floor=l.floorIndex300;if(!finite(floor)){floor=0;for(const z of p.assumptions.floorZBreaks||[])if(l.destination.z>=z)floor++;}return floor*10+(p.assumptions.enforceAssemblySequence!==false?(l.constructionStage||0):0);}
const indexCache300=new WeakMap();
function phaseIndex300(p){let x=indexCache300.get(p);if(!x){x={byId:new Map(p.lifts.map(l=>[l.id,l])),lower:new Map()};indexCache300.set(p,x);}return x;}
function lower(p,l){if(l.operation300==='unload'||(p.assumptions.enforceFloorSequence===false&&p.assumptions.enforceAssemblySequence===false))return [];const index=phaseIndex300(p),key=phaseKey(p,l);if(!index.lower.has(key))index.lower.set(key,p.lifts.filter(q=>q.operation300!=='unload'&&phaseKey(p,q)<key));return index.lower.get(key);}
function floorReady(p,l,done){return lower(p,l).every(q=>done[q.id]);}
function floorTime(p,l,done){return Math.max(0,...lower(p,l).map(q=>done[q.id]?Math.max(done[q.id].end,done[q.id].installedAt+(q.supportLag300||0)):0));}
function dependencyTime(p,l,id,row){if(!row)return Infinity;if(l.slotPredecessor300===id)return row.truckClearanceAt;const before=phaseIndex300(p).byId.get(id);return row.installedAt+(before?.supportLag300||0);}
function rectInside(rect,polygon){if(!rect.every(q=>GCSpatial280.pointIn({x:q[0],y:q[1]},polygon)))return false;const cross=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);for(let i=0;i<4;i++)for(let j=0;j<polygon.length;j++){const a=rect[i],b=rect[(i+1)%4],c=polygon[j],d=polygon[(j+1)%polygon.length];if(cross(a,b,c)*cross(a,b,d)<-EPS&&cross(c,d,a)*cross(c,d,b)<-EPS)return false;}return true;}
function polygonArea(ps){return Math.abs(ps.reduce((n,a,i)=>{const b=ps[(i+1)%ps.length];return n+a[0]*b[1]-a[1]*b[0];},0))/2;}
function slotClear(data,rect,shapeId){
 if(!rectInside(rect,data.site.boundary))return false;
 const b=[rect[0][0],rect[0][1],0,rect[2][0],rect[2][1],0],overlap=q=>b[0]<q[3]-EPS&&b[3]>q[0]+EPS&&b[1]<q[4]-EPS&&b[4]>q[1]+EPS;
 if(data.elements.some(e=>e.bbox&&overlap(e.bbox)))return false;
 for(const s of data.site.shapes||[]){if(s.id===shapeId)continue;if(s.kind==='road'){for(let i=1;i<s.points.length;i++)if(GCSpatial280.segmentBox({x:s.points[i-1][0],y:s.points[i-1][1]},{x:s.points[i][0],y:s.points[i][1]},b,(s.width||7)/2+(s.buffer||0)))return false;}else if(['obstacle','restricted','stockyard'].includes(s.kind)){const xs=s.points.map(p=>p[0]),ys=s.points.map(p=>p[1]),pad=s.buffer||0;if(overlap([Math.min(...xs)-pad,Math.min(...ys)-pad,0,Math.max(...xs)+pad,Math.max(...ys)+pad,0]))return false;}}
 return true;
}
function slotsFor(data,shape,els){
 const cfg=shape.yard300;if(!cfg)throw Error((shape.name||shape.id)+': กำหนดความจุและเวลาขนลงลานกองก่อน');
 if(!Number.isInteger(cfg.slots)||cfg.slots<1||cfg.slots>200)throw Error('ความจุลานกองต้องเป็นจำนวนช่อง 1–200');
 const pad=nonnegative(cfg.clearanceM,'ระยะเผื่อช่องกอง',.5),dx=Math.max(...els.map(e=>e.bbox[3]-e.bbox[0]))+2*pad,dy=Math.max(...els.map(e=>e.bbox[4]-e.bbox[1]))+2*pad,ps=shape.points,xs=ps.map(q=>q[0]),ys=ps.map(q=>q[1]),slots=[];
 const z=finite(shape.elevation254)?shape.elevation254:GCSpatial280.terrain(data.site,ps[0][0],ps[0][1]);
 let count=0;for(let y=Math.min(...ys)+dy/2;y<=Math.max(...ys)-dy/2+EPS;y+=dy)for(let x=Math.min(...xs)+dx/2;x<=Math.max(...xs)-dx/2+EPS;x+=dx){if(++count>100000)throw Error('ลานกองใหญ่เกินขอบเขต Grid');const box=[[x-dx/2,y-dy/2],[x+dx/2,y-dy/2],[x+dx/2,y+dy/2],[x-dx/2,y+dy/2]];if(rectInside(box,ps)&&slotClear(data,box,shape.id)){slots.push({id:shape.id+':'+slots.length,x,y,z,box});if(slots.length===cfg.slots)return {...cfg,slots,area:polygonArea(ps),id:shape.id,name:shape.name||shape.id,unloadMin:nonnegative(cfg.unloadMin,'เวลาจัดวางลงกอง'),handlingCost:nonnegative(cfg.handlingCost,'ค่าใช้จ่ายขนถ่าย'),holdingPerMin:nonnegative(cfg.holdingPerMin,'ค่าถือครองต่อชิ้นต่อนาที'),rentPerM2Day:nonnegative(cfg.rentPerM2Day,'ค่าพื้นที่ต่อตารางเมตรต่อวัน')};}}
 throw Error((shape.name||shape.id)+': วางช่องกองได้ '+slots.length+' ช่อง แต่กำหนด '+cfg.slots+' ช่อง (ตรวจขนาดชิ้นงาน/ระยะเผื่อ)');
}
function augment(data,p){
 const mode=data.logistics?.mode||'direct',all=new Map(data.elements.map(e=>[String(e.id),e])),enabled=data.phase300?.enabled||mode!=='direct'||data.elements.some(e=>e.planning300||e.pred?.some(id=>all.get(String(id))?.classification!=='precast'));
 if(!enabled)return;
 const roadIds=p.trailers.map(t=>t.id),zones=data.phase300?.zones||[],zoneMap=new Map();for(const z of zones){if(!z.id||zoneMap.has(z.id))throw Error('รหัสพื้นที่พร้อมซ้ำ/ว่าง');zoneMap.set(z.id,z);}
 const lifts=p.lifts,levels=[...new Set(p.lifts.map(l=>{const e=all.get(String(l.sourceId));return finite(e.storeyElevation)?e.storeyElevation:e.bbox[2];}))].sort((a,b)=>a-b),byId=new Map(lifts.map(l=>[l.id,l])),yardGroups=new Map();
 for(const l of lifts){const e=all.get(String(l.sourceId)),s=e.planning300||{};l.floorIndex300=levels.indexOf(finite(e.storeyElevation)?e.storeyElevation:e.bbox[2]);l.operation300='install';l.itemId300=String(e.id);l.halfHeight300=(e.bbox[5]-e.bbox[2])/2;l.supportLag300=nonnegative(s.supportLagMin,'เวลาพร้อมรับงานถัดไป');l.deliveryMin300=nonnegative(s.deliveryMin,'เวลาเข้าไซต์เร็วที่สุด');l.release=nonnegative(s.readyMin,'เวลาพร้อมติดตั้ง');l.readiness300=[{reason:'ชิ้นงาน/พื้นที่พร้อม',time:l.release}];
  if(s.zoneId){const z=zoneMap.get(s.zoneId);if(!z||!z.verified||!finite(z.readyMin)||z.readyMin<0)throw Error(l.id+': พื้นที่ '+s.zoneId+' ยังไม่ยืนยันเวลาพร้อม');l.release=Math.max(l.release,z.readyMin);l.readiness300.push({reason:'พื้นที่ '+(z.name||z.id),time:z.readyMin});}
  for(const id of e.pred||[]){const parent=all.get(String(id));if(!parent)throw Error(l.id+': ไม่พบงานก่อนหน้า '+id);if(parent.classification==='precast')continue;const r=parent.planning300;if(!r?.verified||!finite(r.readyMin)||r.readyMin<0)throw Error(l.id+': งาน RC/ภายนอก '+id+' ต้องยืนยันเวลาพร้อม');l.release=Math.max(l.release,r.readyMin);l.readiness300.push({reason:'RC/งานภายนอก '+id,time:r.readyMin});}
  l.route300=mode==='direct'?'direct':mode==='stock'?'stock':s.route;
  if(!['direct','stock'].includes(l.route300))throw Error(l.id+': Hybrid ต้องเลือกรับตรงหรือผ่านลานกองรายชิ้น');
  l.allowedPickupIds300=roadIds.slice();if(l.route300==='stock'){if(!s.yardId)throw Error(l.id+': เลือกลานกอง');if(!yardGroups.has(s.yardId))yardGroups.set(s.yardId,[]);yardGroups.get(s.yardId).push(e);}
 }
 // Topological order allocates reusable slots without introducing precedence cycles.
 const sorted=[],pending=lifts.slice(),done=new Set();while(pending.length){const ready=pending.filter(l=>l.predecessors.every(id=>done.has(id)));if(!ready.length)throw Error('Dependency cycle');ready.sort((a,b)=>phaseKey(p,a)-phaseKey(p,b)||lifts.indexOf(a)-lifts.indexOf(b));const l=ready[0];pending.splice(pending.indexOf(l),1);sorted.push(l);done.add(l.id);}
 for(const l of sorted)for(const id of l.predecessors){const q=byId.get(id);if((p.assumptions.enforceFloorSequence!==false||p.assumptions.enforceAssemblySequence!==false)&&q&&phaseKey(p,q)>phaseKey(p,l))throw Error(l.id+': Dependency ย้อนลำดับชั้น/ประเภท ปิดลำดับอัตโนมัติหรือแก้ Dependency');}
 const yards=[],yardMap=new Map();for(const [id,els] of yardGroups){const shape=data.site.shapes.find(s=>s.id===id&&s.kind==='stockyard');if(!shape)throw Error('ไม่พบลานกอง '+id);const y=slotsFor(data,shape,els);yards.push(y);yardMap.set(id,y);}
 const counters={},last={},expanded=[],items=[];
 for(const l of sorted){if(l.route300==='direct'){expanded.push(l);continue;}const e=all.get(l.itemId300),y=yardMap.get(e.planning300.yardId),i=counters[y.id]||0,slot=y.slots[i%y.slots.length];counters[y.id]=i+1;const pickup={x:slot.x,y:slot.y,z:slot.z+.1+l.halfHeight300},tid='Y:'+l.itemId300,uid='U:'+l.itemId300,obstacleId='STOCK:'+l.itemId300;
  p.trailers.push({id:tid,...pickup,kind300:'stock'});l.pickup=pickup;l.allowedPickupIds300=[tid];l.yardId300=y.id;l.slotId300=slot.id;l.ignoreObstacleIds300=[obstacleId];
  const u={...clone(l),id:uid,sourceId:obstacleId,operation300:'unload',destination:pickup,release:0,supportLag300:0,setupMinutes:y.unloadMin,predecessors:last[slot.id]?[last[slot.id]]:[],slotPredecessor300:last[slot.id],allowedPickupIds300:roadIds.slice(),ignoreObstacleIds300:[String(e.id)],readiness300:[]};delete u.pickup;delete u.due;
  l.predecessors.push(uid);last[slot.id]=l.id;expanded.push(u,l);
  const hx=(e.bbox[3]-e.bbox[0])/2,hy=(e.bbox[4]-e.bbox[1])/2,hz=l.halfHeight300;p.geometry.obstacles.push({id:obstacleId,bbox:[pickup.x-hx,pickup.y-hy,pickup.z-hz,pickup.x+hx,pickup.y+hy,pickup.z+hz],z:pickup.z,stage:0,removeAtLiftId300:l.id});
  items.push({itemId:l.itemId300,yardId:y.id,slotId:slot.id,unloadId:uid,installId:l.id,pickup});
 }
 p.lifts=expanded;p.phase300={schema:1,mode,yards,items,zones:clone(zones),originalLiftCount:lifts.length,slotPolicy:'Fixed screened slots in dependency order; one piece per slot; no stacking. Tower crane unloads then installs.'};
 p.provenance.deliveryMode=mode;p.provenance.costBoundary+='; stock holding + yard rent + handling charge, both crane lifts included';
}
function pruneObstacles(p,rows,t,set){for(const item of p.phase300?.items||[]){const r=rows.find(r=>r.liftId===item.installId);if(r&&t>=r.start+r.emptyMinutes-EPS)set.delete('STOCK:'+item.itemId);}}
function evaluate(p,wrap){
 const r=wrap.result,byId=new Map(r.schedule.map(x=>[x.liftId,x])),liftMap=new Map(p.lifts.map(l=>[l.id,l])),trips=new Map(r.truckTrips.map(t=>[t.liftId,t])),issues=[],events=[],inventory=[],yardMap=new Map(p.phase300.yards.map(y=>[y.id,y]));
 const done=Object.fromEntries(r.schedule.map(x=>[x.liftId,x]));let holding=0,handling=0,rent=0;const issue=(code,message,more={})=>issues.push({code,message,amount:1,...more});
 for(const row of r.schedule){const l=liftMap.get(row.liftId),truck=trips.get(row.liftId);row.readyAt300=l.release;row.constraints300=(l.readiness300||[]).slice();const floorAt=floorTime(p,l,done);if(floorAt>0)row.constraints300.push({reason:'งานชั้น/ประเภทก่อนหน้าพร้อม',time:floorAt});if(row.start<floorAt-EPS)issue('FLOOR_READINESS','เริ่มก่อนงานชั้น/ประเภทก่อนหน้าพร้อม',{liftId:l.id,time:row.start});for(const id of l.predecessors){const before=byId.get(id);if(before)row.constraints300.push({reason:l.slotPredecessor300===id?'ช่องกองว่าง':'งานก่อนหน้า '+id,time:dependencyTime(p,l,id,before)});}if(truck){row.constraints300.push({reason:'รถถึงจุดรับ',time:truck.arrival});if(truck.entry<l.deliveryMin300-EPS)issue('DELIVERY_RELEASE','รถเข้าไซต์ก่อนเวลาที่กำหนด',{liftId:l.id,time:truck.entry});}
  if(l.allowedPickupIds300&&!l.allowedPickupIds300.includes(row.trailerId))issue('MATERIAL_ROUTE','จุดรับวัสดุไม่ตรงเส้นทางที่กำหนด',{liftId:l.id});
  const prior=r.schedule.filter(x=>x.craneId===row.craneId&&x.liftId!==row.liftId&&x.end<=row.start+EPS).sort((a,b)=>b.end-a.end)[0];if(prior)row.constraints300.push({reason:'เครนเสร็จงานก่อน',time:prior.end});
  row.waitAfterReady300=Math.max(0,row.start-Math.max(0,...row.constraints300.map(x=>x.time)));row.constraints300.push({reason:'เริ่มตามแผน (รวมจัดคิว/การรบกวน)',time:row.start});
 }
 for(const item of p.phase300.items){const u=byId.get(item.unloadId),a=byId.get(item.installId),y=yardMap.get(item.yardId);if(!u||!a)continue;const arrived=u.installedAt,consumed=a.start+a.emptyMinutes,clear=a.truckClearanceAt;if(consumed<arrived-EPS)issue('MATERIAL_NOT_READY','ยกจากลานก่อนขนลงกองเสร็จ',{liftId:a.liftId,time:consumed});const duration=Math.max(0,consumed-arrived);holding+=duration*y.holdingPerMin;handling+=y.handlingCost;inventory.push({...item,arrived,consumed,clear,reserved:u.start,holdingMinutes:duration});events.push({yardId:y.id,slotId:item.slotId,itemId:item.itemId,time:arrived,change:1,event:'เข้ากอง'},{yardId:y.id,slotId:item.slotId,itemId:item.itemId,time:consumed,change:-1,event:'ออกกอง'});}
 const yardMetrics=[];for(const y of p.phase300.yards){const entries=events.filter(e=>e.yardId===y.id).sort((a,b)=>a.time-b.time||a.change-b.change);let stock=0,peak=0;for(const e of entries){stock+=e.change;e.stock=stock;peak=Math.max(peak,stock);if(stock<0||stock>y.slots.length)issue('YARD_CAPACITY','ปริมาณวัสดุเกินความจุลาน',{yardId:y.id,time:e.time});}for(const slot of y.slots){const runs=inventory.filter(i=>i.slotId===slot.id).sort((a,b)=>a.reserved-b.reserved);for(let i=1;i<runs.length;i++)if(runs[i].reserved<runs[i-1].clear-EPS)issue('STOCK_SLOT_OVERLAP','ช่องกองถูกใช้งานซ้อนกัน',{yardId:y.id,slotId:slot.id,time:runs[i].reserved});}const cost=y.area*r.objectives.time/1440*y.rentPerM2Day;rent+=cost;yardMetrics.push({yardId:y.id,name:y.name,capacity:y.slots.length,peak,area:y.area,rent:cost});}
 r.inventory300=inventory;r.materialLedger=events.sort((a,b)=>a.time-b.time||a.change-b.change);r.yardMetrics300=yardMetrics;r.objectives.cost+=holding+handling+rent;r.metrics.costBreakdown.stockHolding=holding;r.metrics.costBreakdown.stockHandling=handling;r.metrics.costBreakdown.stockRent=rent;r.metrics.installationCount=r.schedule.filter(x=>x.operation300==='install').length;r.metrics.stockUnloadCount=r.schedule.filter(x=>x.operation300==='unload').length;r.metrics.stockHoldingMinutes=inventory.reduce((n,i)=>n+i.holdingMinutes,0);r.metrics.peakYardInventory=Math.max(0,...yardMetrics.map(y=>y.peak));r.phase300=p.phase300;r.objectiveValues=[r.objectives.cost,r.objectives.time,r.objectives.carbon];
 if(issues.length){r.violation+=appendViolations322(r,issues);r.feasible=false;wrap.violation=r.violation;wrap.feasible=false;}
}
function materialState(r,itemId,t){const install=r.schedule.find(x=>x.itemId300===itemId&&x.operation300==='install'),unload=r.schedule.find(x=>x.itemId300===itemId&&x.operation300==='unload'),trip=r.truckTrips.find(x=>String(x.elementId)===String(itemId));if(!install)return {status:'ไม่มีแผน'};if(t>=install.installedAt)return {status:'ติดตั้งแล้ว',row:install};for(const row of [install,unload])if(row&&t>=row.start+row.emptyMinutes&&t<row.installedAt)return {status:row.operation300==='unload'?'ยกลงกอง':'ยกติดตั้ง',row};if(unload&&t>=unload.installedAt)return {status:'อยู่ในกอง',pickup:install.pickup,row:install};if(trip&&t>=trip.entry&&t<trip.hookAtPickup)return {status:t<trip.arrival?'รถกำลังเข้า':'อยู่บนรถ'};return {status:t<install.readyAt300?'รอพื้นที่/งานก่อนหน้า':'รอส่ง/จัดคิว',row:install};}
root.GCPhase300={augment,evaluate,pruneObstacles,dependencyTime,floorReady,floorTime,slotsFor,rectInside,materialState};
})(globalThis);

/* Real WebGPU distance precomputation. Scheduling and final checks stay on CPU. */
(function(root){
'use strict';
const MAX_PAIRS=4000000;
const shader=`struct Dims { sites:u32, points:u32, spare0:u32, spare1:u32 };
@group(0) @binding(0) var<storage,read> siteXY:array<vec4<f32>>;
@group(0) @binding(1) var<storage,read> pointXY:array<vec4<f32>>;
@group(0) @binding(2) var<storage,read_write> distances:array<f32>;
@group(0) @binding(3) var<uniform> dims:Dims;
@compute @workgroup_size(128) fn main(@builtin(global_invocation_id) gid:vec3<u32>){
 let k=gid.x;if(k>=dims.sites*dims.points){return;}
 let d=siteXY[k/dims.points].xy-pointXY[k%dims.points].xy;distances[k]=sqrt(dot(d,d));
}`;
function inputs(problem){const sites=problem.sites||[],lifts=problem.lifts||[],trailers=problem.trailers||[],points=[...lifts.map(l=>l.destination),...trailers];return {sites,points,siteIds:sites.map(s=>s.id),pointIds:[...lifts.map(l=>'L:'+l.id),...trailers.map(t=>'T:'+t.id)],total:sites.length*points.length};}
function gpuName(adapter){const i=adapter.info||{};return [i.description,i.vendor,i.architecture,i.device].filter(Boolean).join(' · ')||'WebGPU adapter (เบราว์เซอร์ไม่เปิดเผยชื่อรุ่น)';}
async function prepare(problem,requested='cpu'){
 const started=performance.now(),v=inputs(problem),report={requested,used:'CPU',gpuUsed:false,computedDistances:0,totalDistances:v.total,precomputeMs:0,reason:'',note:'GPU คำนวณตารางระยะเท่านั้น; ลำดับงาน/การชน/Algorithm และการยืนยันผลใช้ CPU'};
 if(!v.total||v.total>MAX_PAIRS){GenCraneEngine.installReachTable(null);report.used='CPU on demand';report.reason=v.total>MAX_PAIRS?'ตารางเกิน 4 ล้านคู่ ใช้คำนวณตามต้องการเพื่อจำกัดหน่วยความจำ':'ไม่มีคู่พิกัด';report.precomputeMs=performance.now()-started;return report;}
 let values,margin=.03;
 if(requested==='gpu'){
  let device;const buffers=[];
  try{
   if(!root.navigator?.gpu)throw Error('WebGPU ไม่พร้อมในเบราว์เซอร์/Worker นี้');
   const adapter=await root.navigator.gpu.requestAdapter({powerPreference:'high-performance'});if(!adapter)throw Error('ไม่พบ WebGPU adapter');if(adapter.isFallbackAdapter||adapter.info?.isFallbackAdapter)throw Error('พบ software adapter เท่านั้น');
   device=await adapter.requestDevice();report.gpuName=gpuName(adapter);
   const n=v.sites.length,m=v.points.length,bytes=v.total*4,U=root.GPUBufferUsage;
   if(!U||bytes>device.limits.maxStorageBufferBindingSize||bytes>device.limits.maxBufferSize||Math.ceil(v.total/128)>device.limits.maxComputeWorkgroupsPerDimension)throw Error('เกินขีดจำกัด buffer/dispatch ของ GPU');
   // Subtract a double-precision local origin before converting projected IFC coordinates.
   const ox=v.sites[0].x,oy=v.sites[0].y,a=new Float32Array(n*4),b=new Float32Array(m*4);let maxAbs=0;
   for(const [list,out] of [[v.sites,a],[v.points,b]])for(let i=0;i<list.length;i++){const x=list[i].x-ox,y=list[i].y-oy;maxAbs=Math.max(maxAbs,Math.abs(x),Math.abs(y));out[i*4]=x;out[i*4+1]=y;}
   if(!Number.isFinite(maxAbs)||maxAbs>1e8)throw Error('ช่วงพิกัดกว้างเกินความแม่นยำ GPU');margin=Math.max(.03,maxAbs*Math.pow(2,-18));
   const buffer=(size,usage)=>{const q=device.createBuffer({size:Math.max(16,size),usage});buffers.push(q);return q;};
   const ab=buffer(a.byteLength,U.STORAGE|U.COPY_DST),bb=buffer(b.byteLength,U.STORAGE|U.COPY_DST),output=buffer(bytes,U.STORAGE|U.COPY_SRC),readback=buffer(bytes,U.COPY_DST|U.MAP_READ),dims=buffer(16,U.UNIFORM|U.COPY_DST);
   device.queue.writeBuffer(ab,0,a);device.queue.writeBuffer(bb,0,b);device.queue.writeBuffer(dims,0,new Uint32Array([n,m,0,0]));
   device.pushErrorScope('validation');
   const module=device.createShaderModule({code:shader}),desc={layout:'auto',compute:{module,entryPoint:'main'}},pipeline=device.createComputePipelineAsync?await device.createComputePipelineAsync(desc):device.createComputePipeline(desc),group=device.createBindGroup({layout:pipeline.getBindGroupLayout(0),entries:[ab,bb,output,dims].map((buffer,binding)=>({binding,resource:{buffer}}))});
   const enc=device.createCommandEncoder(),pass=enc.beginComputePass();pass.setPipeline(pipeline);pass.setBindGroup(0,group);pass.dispatchWorkgroups(Math.ceil(v.total/128));pass.end();enc.copyBufferToBuffer(output,0,readback,0,bytes);device.queue.submit([enc.finish()]);await readback.mapAsync(root.GPUMapMode.READ);values=new Float32Array(readback.getMappedRange().slice(0,bytes));readback.unmap();const error=await device.popErrorScope();if(error)throw Error(error.message);
   if(values.some(x=>!Number.isFinite(x)))throw Error('GPU คืนค่าระยะไม่ถูกต้อง');report.used='GPU-assisted WebGPU + CPU';report.gpuUsed=true;
  }catch(e){values=null;report.used='CPU fallback';report.reason=String(e.message||e);}
  finally{for(const b of buffers)try{b.destroy();}catch(_){}try{device?.destroy();}catch(_){}}
 }
 if(!values){values=new Float64Array(v.total);margin=.03;for(let i=0;i<v.sites.length;i++){for(let j=0;j<v.points.length;j++)values[i*v.points.length+j]=Math.hypot(v.sites[i].x-v.points[j].x,v.sites[i].y-v.points[j].y);if(i&&i%256===0)await new Promise(resolve=>setTimeout(resolve,0));}}
 GenCraneEngine.installReachTable({siteIds:v.siteIds,pointIds:v.pointIds,values,kind:report.used,precisionMargin:margin});report.computedDistances=v.total;report.precomputeMs=performance.now()-started;return report;
}
async function detect(nav=root.navigator){const result={logicalThreads:nav?.hardwareConcurrency||null,memoryGB:nav?.deviceMemory||null,cpuModel:'เบราว์เซอร์ไม่เปิดเผยชื่อรุ่น CPU',gpuAvailable:false,gpuName:'ไม่พบข้อมูล GPU',reason:''};try{if(!nav?.gpu)throw Error('ไม่มี WebGPU ในบริบทนี้');const adapter=await nav.gpu.requestAdapter({powerPreference:'high-performance'});if(!adapter)throw Error('ไม่พบ adapter');result.gpuName=gpuName(adapter);result.gpuAvailable=!(adapter.isFallbackAdapter||adapter.info?.isFallbackAdapter);if(!result.gpuAvailable)result.reason='มีเพียง software adapter';}catch(e){result.reason=String(e.message||e);}return result;}
root.GCCompute300={prepare,detect,inputs,shader,MAX_PAIRS};
})(globalThis);

/* Project-data adapter. Computational baseline: III-GCrane v1.7.
 * UI units kg, deg/min; engine units t, rad/min, m, min, THB, kgCO2e.
 * Does not implement alternate time/cost/carbon equations.
 */
(function(root,factory){root.GenCraneAdapterV25=factory(root.GenCraneEngine);})(typeof globalThis!=='undefined'?globalThis:this,function(E){
 'use strict';
 const VERSION='3.3.5', KEYS=['time','cost','congestion','carbon'];
 const clone=x=>JSON.parse(JSON.stringify(x));
 const finite=x=>typeof x==='number'&&Number.isFinite(x);
 const number=(x,d)=>finite(+x)?+x:d;
 const stage=e=>/^IFC(COLUMN|WALL|WALLSTANDARDCASE)$/.test(e.type)?0:/^IFC(BEAM|MEMBER)$/.test(e.type)?1:2;
 function congestion(result){const used={};for(const r of result.schedule||[]){const key=r.route300==='stock'&&r.operation300==='install'?r.slotId300:r.trailerId;if(key)used[key]=(used[key]||0)+1;}return Object.values(used).reduce((s,n)=>s+n*n,0);}
 function routeData(points,stops){
   if(points.length<2)throw Error('Define a delivery road with at least two distinct points.');
   const raw=points.map((p,i)=>({x:+p[0],y:+p[1],z:number(p[2],0),id:'ROAD'+i}));
   const cumulative=[0];for(let i=1;i<raw.length;i++)cumulative.push(cumulative.at(-1)+Math.hypot(raw[i].x-raw[i-1].x,raw[i].y-raw[i-1].y,raw[i].z-raw[i-1].z));
   const total=cumulative.at(-1);if(total<4)throw Error('Delivery road must be longer than 4 m.');
   const sample=s=>{let k=1;while(k<cumulative.length-1&&cumulative[k]<s)k++;let t=(s-cumulative[k-1])/(cumulative[k]-cumulative[k-1]||1);return {x:raw[k-1].x+(raw[k].x-raw[k-1].x)*t,y:raw[k-1].y+(raw[k].y-raw[k-1].y)*t,z:raw[k-1].z+(raw[k].z-raw[k-1].z)*t};};
   let records=raw.map((p,i)=>({s:cumulative[i],point:p}));
   const trailers=[];
   for(let j=0;j<stops;j++){const s=total*(j+1)/(stops+1),p={...sample(s),id:'T'+(j+1)};trailers.push(p);records.push({s,point:p});}
   records.sort((a,b)=>a.s-b.s);const path=[],distances=[],stopIndex={};
   for(const r of records){if(path.length&&Math.abs(r.s-distances.at(-1))<1e-7){if(/^T\d+$/.test(r.point.id)){path[path.length-1]=r.point;stopIndex[r.point.id]=path.length-1;}continue;}path.push(r.point);distances.push(r.s);if(/^T\d+$/.test(r.point.id))stopIndex[r.point.id]=path.length-1;}
   return {trailers,road:{gate:path[0],points:path,distances,stopIndex,queueSpots:[],mergeIndex:0,totalMeters:total,entryLane:path[0],exitLane:path.at(-1),routeType:'project-one-way-polyline-v2.5'}};
 }
 function craneInputIssues334(c,opts={}){
   const issues=[];
   const issue=(id,message)=>issues.push({id,message,page:'cranes',configId:c.id});
     const objectives=opts.objectiveKeys||['time','cost','carbon','congestion'];
     if(c.catalogOnly310)issue('craneSelector',c.name+': reference-only configuration; verify reeving and source before use.');
     for(const k of [...(objectives.includes('cost')?['cost','fixedCost']:[]),])if(c[k]==null)issue(k==='cost'?'craneCost':'craneFixed25',c.name+': missing '+k);
     const g=c.geometry26||{},mast=g.baseSectionHeight!=null||g.stdSectionHeight!=null||g.stdSectionQty!=null;
     for(const [key,label] of [['jib','Selected jib length'],['hook','Permitted hook height'],['slew','Slew speed'],['hoist','Hoist speed'],['trolley','Trolley speed']]){
      if(c[key]==null||c[key]==='')issue({jib:'craneJib',hook:'craneHook',slew:'craneSlew',hoist:'craneHoist',trolley:'craneTrolley'}[key],c.name+': '+label+' is missing.');
      else if(!finite(+c[key])||+c[key]<=0)issue({jib:'craneJib',hook:'craneHook',slew:'craneSlew',hoist:'craneHoist',trolley:'craneTrolley'}[key],c.name+': '+label+' must be positive.');
     }
     if(mast){
      const valid=g.baseSectionHeight>0&&g.stdSectionHeight>0&&Number.isInteger(g.stdSectionQty)&&g.stdSectionQty>=0&&finite(g.hookOffset311)&&g.hookOffset311>=0;
      if(!valid)issue(!(g.baseSectionHeight>0)?'baseSectionHeight260':!(g.stdSectionHeight>0)?'stdSectionHeight260':!Number.isInteger(g.stdSectionQty)||g.stdSectionQty<0?'stdSectionQty260':'hookOffset311',c.name+': incomplete mast geometry / hook offset.');
      if(valid&&c.hook!=null&&finite(+c.hook)&&+c.hook>0){const min=g.minSections311??0,top=Math.floor((+c.hook+g.hookOffset311-g.baseSectionHeight+1e-9)/g.stdSectionHeight),h=g.baseSectionHeight+g.stdSectionQty*g.stdSectionHeight-g.hookOffset311;
       if(!Number.isInteger(min)||min<0||top<min||g.stdSectionQty<min||g.stdSectionQty>top||!(h>0))issue('stdSectionQty260',c.name+': mast sections outside permitted range; minimum='+min+', entered='+g.stdSectionQty+', maximum='+top+', calculated hook height='+Number(h.toFixed(3))+' m, permitted hook height='+c.hook+' m.');
      }
      if(objectives.includes('cost')&&g.sectionCost311==null)issue('sectionCost311',c.name+': missing cost per mast section.');
     }
     const maxR=c.maxWorkingRadius311??c.jib,minR=c.minWorkingRadius311??c.minWorkingRadius310??c.chart?.[0]?.[0];
     if(!(maxR>0&&maxR<=c.jib&&minR>=0&&minR<maxR))issue('craneMaxRadius311',c.name+': invalid working-radius limits.');

     if(c.minWorkingRadius311!=null&&(!finite(+c.minWorkingRadius311)||+c.minWorkingRadius311<0||+c.minWorkingRadius311>=+c.jib))issue('craneMinRadius311',c.name+': minimum working radius must be >= 0 and < selected jib length.');
     if(c.hook!=null&&(!finite(+c.hook)||+c.hook<=0))issue('craneHook',c.name+': hook height must be positive.');
     if((c.cost!=null&&(!finite(+c.cost)||+c.cost<0)))issue('craneCost',c.name+': cost must be nonnegative.');
     const chart=c.chart||[];if(chart.length<2)issue('chartAdd253',c.name+': at least two load-chart points are required.');
     for(let i=0;i<chart.length;i++)if(!chart[i].every(x=>finite(+x))||chart[i][0]<0||chart[i][1]<=0||(i&&(chart[i][0]<=chart[i-1][0]||chart[i][1]>chart[i-1][1])))issue('chartAdd253',c.name+': chart radii must increase and capacities must not increase.');
   return issues;
 }
 function validateProject(data,opts={}){
   const errors=[],warnings=[],els=(data.elements||[]).filter(e=>e.classification==='precast'),ids=new Set(els.map(e=>String(e.id)));
   if(!els.length)errors.push('Select at least one Precast lift element.');
   if(els.length>6600)errors.push('This solver supports at most 6,600 lift tasks per run. Create a smaller analysis scope.');
   for(const e of els){
     if(!finite(+e.weight)||+e.weight<=0)errors.push('Element '+e.id+': positive mass in kg is required.');
     if(![e.cx,e.cy,e.cz,...(e.bbox||[])].every(finite)||(e.bbox||[]).length!==6)errors.push('Element '+e.id+': valid coordinates and bounds are required.');
     if(e.weightUnitUnknown&&!/User override/.test(e.weightSource||''))errors.push('Element '+e.id+': mass unit is unresolved; enter a verified kg value.');
     for(const pred of e.pred||[])if(!ids.has(String(pred))&&!((data.elements||[]).some(x=>String(x.id)===String(pred)&&x.classification!=='precast'&&x.planning300?.verified&&Number.isFinite(x.planning300?.readyMin))))errors.push('Element '+e.id+': predecessor '+pred+' is outside the lift scope.');
     if(e.geometryApprox)warnings.push('Element '+e.id+': approximate geometry.');
   }
   const byId=new Map(els.map(e=>[String(e.id),e])),colors=new Map();
   function visit(id){if(colors.get(id)===1){errors.push('Dependency cycle at '+id);return;}if(colors.get(id)===2)return;colors.set(id,1);for(const p of byId.get(id)?.pred||[])if(byId.has(String(p)))visit(String(p));colors.set(id,2);}
   for(const id of ids)visit(id);
   if(!(data.cranes||[]).length)errors.push('Add a crane configuration.');
   if((opts.objectiveKeys||['carbon']).includes('carbon')&&!(Number.isFinite(data.site?.research330?.rate)&&data.site.research330.rate>0))errors.push('Enter the trailer emission rate (kg CO₂e/hour).');
   const fieldIssues=[];
   for(const c of data.cranes||[]){
     const issues=craneInputIssues334(c,opts);
     fieldIssues.push(...issues);
     for(const issue of issues)errors.push(issue.message);
     if(!c.validated)warnings.push(c.name+': unverified research configuration.');
   }
   if((data.source?.unsupported||0)>0)warnings.push(data.source.unsupported+' IFC records have no supported geometry; review the import report.');
   if(!['direct','stock','hybrid'].includes(data.logistics?.mode||'direct'))errors.push('Unknown delivery mode.');
   return {errors:[...new Set(errors)],warnings:[...new Set(warnings)],fieldIssues,liftCount:els.length};
 }
 function buildProblem(data,opts={}){
   const auto=(data.elements||[]).filter(e=>e.classification==='precast'&&e.planning300?.route==='optimize');
   if(auto.length){
    if(data.logistics?.mode!=='hybrid')throw Error('Route optimization requires Hybrid mode.');
    const raw=clone(data),choices=auto.map(e=>{const ids=[...new Set(e.planning300.allowedYardIds320||[])];
     if(!ids.length)throw Error(e.id+': select at least one permitted stockyard.');
     for(const id of ids){const shape=data.site.shapes.find(s=>s.kind==='stockyard'&&s.id===id);if(!shape)throw Error(e.id+': unknown stockyard '+id);}
     return {id:String(e.id),options:['',...ids]};});
    for(const id of new Set(choices.flatMap(c=>c.options.filter(Boolean)))){const shape=data.site.shapes.find(s=>s.id===id);GCPhase300.slotsFor(data,shape,data.elements.filter(e=>e.classification==='precast'&&(choices.find(c=>c.id===String(e.id))?.options.includes(id)||(e.planning300?.route==='stock'&&e.planning300.yardId===id))));}
    const resolved=clone(data);resolved.routePreview320=true;for(const e of resolved.elements)if(e.planning300?.route==='optimize')e.planning300={...e.planning300,route:'direct',yardId:''};
    const p=buildProblem(resolved,opts);p.routing320={raw,choices};return p;
   }
   const review=validateProject(data,opts);if(review.errors.length){
     const message=review.errors[0],error=Error(message);
     error.fieldIssue=review.fieldIssues.find(q=>q.message===message) || (message.includes('trailer emission rate')?{page:'phase5',id:'rate330'}:{page:'bim',elementId:/^Element ([^:]+):/.exec(message)?.[1]});
     throw error;
   }
   const site=data.site||{},n=Math.max(1,Math.min(3,Math.round(number(opts.craneCount,1)))),fixed=(site.shapes||[]).filter(s=>s.kind==='fixed');
   if(fixed.length>n)throw Error('Fixed positions exceed the selected crane count.');
   let sites=fixed.map((s,i)=>({id:'FIX'+(i+1),x:+s.points[0][0],y:+s.points[0][1],z:number(s.z,number(site.baseZ,0)),fixed:true,invalid:!!s.invalid}));
   sites.push(...(site.candidates||[]).map((s,i)=>({id:'P'+(i+1),x:+s.x,y:+s.y,z:number(s.z,number(site.baseZ,0))})));
   sites=sites.filter(p=>[p.x,p.y,p.z].every(finite));
   if(!sites.length)throw Error('Generate crane candidates or add fixed positions first.');
   if(sites.length<n)throw Error('At least '+n+' distinct candidate positions are required.');
   if(sites.some(s=>s.invalid))throw Error('A fixed crane position fails site filtering. Move it before running.');
   const els=(data.elements||[]).filter(e=>e.classification==='precast');
   const order=new Map((data.sequence||[]).map((id,i)=>[String(id),i]));
   els.sort((a,b)=>(order.get(String(a.id))??1e9)-(order.get(String(b.id))??1e9)||number(a.cz,0)-number(b.cz,0)||String(a.id).localeCompare(String(b.id)));
   const models=data.cranes.map((c,i)=>({id:String(c.id||'M'+i),name:c.name,jibLength:+c.jib,reeving:c.geometry26?.reeving??null,maxRadius:+(c.maxWorkingRadius311??c.jib),minRadius:Math.max(c.minWorkingRadius311??c.minWorkingRadius310??c.chart[0][0],c.chart[0][0]),hookHeight:+c.hook,
     mastSpec:{baseHeight:c.geometry26?.baseSectionHeight??null,stdHeight:c.geometry26?.stdSectionHeight??null,stdQty:c.geometry26?.stdSectionQty??null,hookOffset:c.geometry26?.hookOffset311??null,mode:c.geometry26?.mastMode311||'fixed',minSections:c.geometry26?.minSections311??0,sectionCost:c.geometry26?.sectionCost311??null},
     trolleySpeed:+c.trolley,slewSpeed:+c.slew*Math.PI/180,hoistSpeed:+c.hoist,fixedCost:number(c.fixedCost,0),costPerMinute:number(c.cost,0),
     geometry26:clone(c.geometry26||{}),activePowerKW:0,idlePowerKW:0,mobilizationCarbon:0,validated:!!c.validated,
     energyAssumption:'User/project assumptions; manufacturer input is not consumption measurement',loadChart:c.chart.map(([radius,capacity])=>({radius:+radius,capacity:+capacity/1000}))}));
   const log=data.logistics||{},roads=(site.shapes||[]).filter(s=>s.kind==='road');
   if(roads.length>1&&!site.primaryRoadId280)throw Error('มีถนนหลายเส้น: เลือกถนนสำหรับรถส่งของใน Site Planning');
   const roadShape=site.primaryRoadId280?roads.find(s=>s.id===site.primaryRoadId280):roads[0];
   const points=roadShape?.points?.length>1?GCSpatial280.roadPoints(site,roadShape):null;
   if(!points)throw Error('Draw one directed delivery road from entry to exit before running.');
   const {road,trailers}=routeData(points,Math.max(1,Math.min(9,Math.round(number(opts.pickupStops,5)))));
   road.width=number(roadShape.width,7);road.sourceShapeId=roadShape.id;
   const groups=[...new Set(els.map(e=>finite(e.storeyElevation)?e.storeyElevation:Math.round((e.bbox?.[2]??e.cz)*100)/100))].sort((a,b)=>a-b);
   // When IFC storeys exist, use their elevations. Otherwise one metre bands
   // avoid treating slab top/bottom numerical noise as separate floors.
   const storeyLevels=[...new Set(els.filter(e=>finite(e.storeyElevation)).map(e=>e.storeyElevation))].sort((a,b)=>a-b);
   const levels=storeyLevels.length?storeyLevels:groups.filter((z,i,a)=>!i||z-a[i-1]>1);
   const breaks=levels.slice(1).map((z,i)=>(levels[i]+z)/2);
   const ids300=new Set(els.map(e=>String(e.id)));
   const lifts=els.map(e=>({id:'L'+e.id,sourceId:String(e.id),guid:e.guid,name:e.name,destination:{x:+e.cx,y:+e.cy,z:+e.cz},weight:+e.weight/1000,riggingKg321:e.planning300?.riggingKg321,riggingHeight321:e.planning300?.riggingHeight321,
     quantity:1,release:0,predecessors:(e.pred||[]).filter(id=>ids300.has(String(id))).map(id=>'L'+id),crewDemand:1,constructionStage:stage(e),setupMinutes:Math.max(0,number(data.assumptions?.installationMin,12))}));
   const liftIds=new Set(els.map(e=>String(e.id)));
   const obstacles=(data.elements||[]).filter(e=>Array.isArray(e.bbox)&&e.bbox.length===6&&e.bbox.every(finite)).map(e=>({id:String(e.id),bbox:e.bbox.slice(),z:+e.cz,stage:stage(e)}));
   obstacles.push(...GCSpatial280.siteObstacles(data));
   const scored=[];
   for(let si=0;si<sites.length;si++)for(let mi=0;mi<models.length;mi++){
     const s=sites[si],m=models[mi],covered=[];
     const pickupOK=trailers.some(t=>{const q=E.capacityAtRadius(m,Math.hypot(t.x-s.x,t.y-s.y));return q!==null&&q>=Math.min(...lifts.map(l=>l.weight));});
     if(pickupOK)for(let i=0;i<lifts.length;i++){const l=lifts[i],q=E.capacityAtRadius(m,Math.hypot(l.destination.x-s.x,l.destination.y-s.y));if(q!==null&&q>=l.weight&&l.destination.z<=s.z+m.hookHeight)covered.push(i);}
     scored.push({si,mi,covered});
   }
   const selected=[],covered=new Set();
   for(let ci=0;ci<n;ci++){
     let choices=scored.filter(x=>(ci<fixed.length?x.si===ci:!sites[x.si].fixed)&&selected.every(y=>Math.hypot(sites[x.si].x-sites[y.si].x,sites[x.si].y-sites[y.si].y)>=Math.max(4,number(opts.minimumSeparation,4))));
     choices.sort((a,b)=>b.covered.filter(i=>!covered.has(i)).length-a.covered.filter(i=>!covered.has(i)).length||b.covered.length-a.covered.length||models[b.mi].hookHeight-models[a.mi].hookHeight||a.si-b.si);
     const best=choices[0]||scored.find(x=>ci<fixed.length?x.si===ci:!selected.some(y=>y.si===x.si))||scored[0];selected.push(best);best.covered.forEach(i=>covered.add(i));
   }
   if(n===2){
     const pool=ci=>{const bestBySite=new Map();for(const x of scored.filter(x=>ci<fixed.length?x.si===ci:!sites[x.si].fixed)){const old=bestBySite.get(x.si);if(!old||x.covered.length>old.covered.length)bestBySite.set(x.si,x);}return [...bestBySite.values()].sort((a,b)=>b.covered.length-a.covered.length).slice(0,200);};
     let bestCount=covered.size,best=selected.slice(),bestMastRisk=Infinity;
     pairs:for(const a of pool(0))for(const b of pool(1)){const distance=Math.hypot(sites[a.si].x-sites[b.si].x,sites[a.si].y-sites[b.si].y);if(distance<Math.max(4,number(opts.minimumSeparation,4)))continue;const union=new Set(a.covered);b.covered.forEach(i=>union.add(i));const mastRisk=Number(distance<models[a.mi].maxRadius+2.1)+Number(distance<models[b.mi].maxRadius+2.1);if(union.size>bestCount||(union.size===bestCount&&mastRisk<bestMastRisk)){bestCount=union.size;best=[a,b];bestMastRisk=mastRisk;}if(bestCount===lifts.length&&bestMastRisk===0)break pairs;}
     selected.splice(0,selected.length,...best);
   }
   const assumptions={...E.defaultAssumptions,disableDeliveryLeadTime:true,maximumOrderTime:0,repairReachAssignments:true,
     floorZBreaks:breaks,projectHookHeights:true,projectHookHeightM:[number(opts.hookHeight1,21),number(opts.hookHeight2,25),number(opts.hookHeight3,29)],enforceFloorSequence:data.assumptions?.seqFloor!==false,enforceAssemblySequence:data.assumptions?.seqFloor!==false,
     pickupHeightOffset:Math.max(0,number(log.pickupHeightM280,1.3)),truckMode:true,truckFleetSize:Math.max(1,Math.round(number(log.truckFleet,4))),truckSpeedKmh:number(opts.truckSpeedKmh,10),truckDockSpeedKmh:5,
     truckApproachLeadMin:Math.max(0,number(opts.dispatchLeadMin,4)),truckTurnaroundMin:Math.max(0,number(opts.truckTurnaroundMin,15)),
     truckIdleFuelLPerHour:Math.max(0,number(log.idleFuel,2.1)),truckFuelLPerKm:Math.max(0,number(opts.truckFuelLPerKm,.35)),truckDieselTHBPerL:Math.max(0,number(opts.dieselPrice,32)),truckDieselCO2KgPerL:2.69,
     gridCarbonFactor:Math.max(0,number(opts.gridCarbonFactor,.45)),minimumCraneSeparation:Math.max(4,number(opts.minimumSeparation,4)),setupMinutes:Math.max(0,number(data.assumptions?.installationMin,12))};
   const p={id:'III-GCrane-v2.5',name:data.projectName||'IFC project',units:{distance:'m',time:'min',load:'t',cost:'THB',carbon:'kgCO2e'},
     models,sites,trailers,cranes:selected.map((s,i)=>({id:'CR'+(i+1),modelId:models[s.mi].id,siteId:sites[s.si].id,position:clone(sites[s.si])})),lifts,materials:[],resources:{riggingCrews:n},assumptions,
     scenario:{planningBuffer:1,deliveryDelay:0,windDelay:0,breakdownDelay:0},truckRoad:road,
     geometry:{obstacles,initialObstacleIds:obstacles.filter(e=>!liftIds.has(e.id)).map(e=>e.id),noFlyZones280:site.shapes.filter(s=>s.kind==='restricted'&&s.noLoad280).map(s=>({id:s.id,name:s.name,points:clone(s.points)}))},
     provenance:{source:'Project IFC and site data',engineBaseline:'1.7.0',engineVersion:'3.3.5',adapterVersion:VERSION,sourceName:data.source?.name,fixedCount:fixed.length,unitConversions:{mass:'kg/1000 -> t',slew:'deg/min * PI/180 -> rad/min'},reviewWarnings:review.warnings,
       existingGeometryAssumption:'Non-precast records are existing obstacles. Structural readiness is user input.',deliveryMode:'Direct, one lift per reusable truck trip, first directed road',spatialMethod:'AABB obstacle clearance + sampled jib/counter-jib and no-load-zone screening; not continuous swept-volume collision.',costBoundary:'v1.7 crane fixed/active/idle, overhead, on-site truck fuel; no material procurement in this IFC adapter'}};
   const rate=data.site?.research330?.rate;
   p.assumptions.trailerOnly331=true;
   p.assumptions.trailerRate330=Number.isFinite(rate)&&rate>0?rate:null;
   if(data.site?.research330?.enabled || data.bindingInput263?.slots?.some(s=>s.heights333?.[s.configurationId])){
     for(const model of p.models)model.mastSpec.mode='fixed';
   }
   p.knownObjectives311={cost:data.cranes.every(c=>c.cost!=null&&c.fixedCost!=null&&(!(c.geometry26?.baseSectionHeight>0)||c.geometry26?.sectionCost311!=null)),carbon:p.assumptions.trailerRate330!==null};
   if(data.routePreview320)p.beforePhase320=clone(p);
   if(typeof GCPhase300!=='undefined')GCPhase300.augment(data,p);
   return E.normalizeProblem(p);
 }
 function createAdapter(problem,config={}){
   if(problem.routing320)return createRouting320(problem,config);

   const p=E.normalizeProblem(problem),base=E.createOptimizationProblem(p,{prepareCrane311:(c,m,i,v,dim)=>{const ms=m.mastSpec;if(!(ms?.baseHeight>0&&ms?.stdHeight>0))return;const lo=ms.minSections??0,hi=Math.floor((m.hookHeight+ms.hookOffset-ms.baseHeight+1e-9)/ms.stdHeight);const u=Math.max(0,Math.min(.999999,number(v?.[dim+i],.5)));const n=ms.mode==='optimize'?lo+Math.floor(u*(hi-lo+1)):ms.stdQty;c.mastSections=n;c.hookHeightOverride=+(ms.baseHeight+n*ms.stdHeight-ms.hookOffset).toFixed(6);c.hookHeightM=c.hookHeightOverride;}}),decodeCore=base.decode,evalCore=base.evaluate;
   const keys=(config.objectiveKeys||KEYS).filter(k=>KEYS.includes(k));if(!keys.length)throw Error('Select at least one objective.');for(const key of keys)if(p.knownObjectives311?.[key]===false)throw Error('Missing inputs for objective: '+key);
   const cN=p.cranes.length,baseDim=base.dimensions;
   base.decode=vector=>{const v=vector.slice(),fixed=p.provenance?.fixedCount||0;for(let i=0;i<Math.min(fixed,p.cranes.length);i++)v[2*i+1]=(i+.5)/p.sites.length;const plan=decodeCore(v);
    return plan;};
   base.dimensions=baseDim+cN;base.dimension=base.dimensions;
   base.bounds=[...base.bounds,...Array.from({length:cN},()=>[0,1])];
   const seedMast=p.cranes.map(c=>{const m=p.models.find(x=>x.id===c.modelId),ms=m?.mastSpec;if(ms?.baseHeight>0&&ms?.stdHeight>0&&ms?.stdQty!=null){const nMax=Math.floor((m.hookHeight+ms.hookOffset-ms.baseHeight+1e-9)/ms.stdHeight),lo=ms.minSections??0;return Math.min(0.999,(ms.stdQty-lo+0.5)/(nMax-lo+1));}return 0.5;});
   base.seedVector=[...base.seedVector,...seedMast];
   const origBaseline=base.baselineVector;base.baselineVector=()=>[...origBaseline(),...seedMast];
   base.evaluate=plan=>{const r=evalCore(plan);if(p.phase300)GCPhase300.evaluate(p,r);const k=congestion(r.result);if(p.provenance?.adapterVersion==='3.3.5'){const extra=GCSpatial280.checkPaths(p,r.result,E);if(extra.length){r.result.violation+=appendViolations322(r.result,extra);r.result.feasible=false;r.violation=r.result.violation;r.feasible=false;}}r.result.objectives.congestion=k;for(const key of ['cost','carbon'])if(p.knownObjectives311?.[key]===false){r.result.objectives[key]=null;if(r.result.metrics){const b=r.result.metrics[key+'Breakdown'];for(const f of key==='cost'?['fixed','operating','idle']:['electricity','mobilization'])if(b)b[f]=null;if(key==='carbon'){r.result.metrics.energyKWh=null;for(const c of r.result.metrics.craneMetrics||[])c.energyKWh=null;}}}r.result.objectiveValues=[r.result.objectives.cost,r.result.objectives.time,r.result.objectives.carbon];r.objectives=keys.map(key=>r.result.objectives[key]);r.allObjectives=KEYS.map(key=>r.result.objectives[key]);return r;};
   base.objectiveCount=keys.length;base.objectiveNames=keys;base.objectiveUnits=keys.map(k=>({time:'min',cost:'THB',congestion:'dimensionless',carbon:'kgCO2e'})[k]);
   return base;
 }
 function createRouting320(problem,config){
  const spec=problem.routing320,cN=problem.cranes.length;
  // Stable operation genes: every possible unload and install keeps its own position.
  const ids=problem.beforePhase320.lifts.flatMap(l=>['U:'+String(l.sourceId),l.id]);
  const index=new Map(ids.map((id,i)=>[id,i])),routeOffset=3*cN+3*ids.length;
  const initial=clone(problem);delete initial.routing320;const seed=createAdapter(initial,config);
  const dimensions=routeOffset+spec.choices.length,cache=new Map();
  function variant(routes){const key=JSON.stringify(routes);if(cache.has(key))return cache.get(key);
   const raw=clone(spec.raw);for(let i=0;i<spec.choices.length;i++){const e=raw.elements.find(e=>String(e.id)===spec.choices[i].id);e.planning300={...e.planning300,route:routes[i]?'stock':'direct',yardId:routes[i]};}
   const p=clone(problem.beforePhase320);for(const key of ['sites','cranes','models','assumptions','provenance'])p[key]=clone(problem[key]);
   p.trailers=p.trailers.filter(t=>problem.trailers.some(q=>q.id===t.id));GCPhase300.augment(raw,p);
   p.assumptions.taskHalfHeights280=Object.fromEntries(p.lifts.map(l=>[l.id,l.halfHeight300||0]));const a=createAdapter(p,config);const v={p,a};cache.set(key,v);if(cache.size>32)cache.delete(cache.keys().next().value);return v;
  }
  const baseline=Array(dimensions).fill(.25);for(let i=0;i<2*cN;i++)baseline[i]=seed.seedVector[i];
  for(let j=0;j<problem.lifts.length;j++){const k=index.get(problem.lifts[j].id);for(let q=0;q<3;q++)baseline[2*cN+3*k+q]=seed.seedVector[2*cN+3*j+q];}
  for(let i=0;i<cN;i++)baseline[2*cN+3*ids.length+i]=seed.seedVector[seed.seedVector.length-cN+i];
  for(let i=routeOffset;i<dimensions;i++)baseline[i]=0;
  return {...seed,problem,dimensions,dimension:dimensions,bounds:Array.from({length:dimensions},()=>[0,1]),seedVector:baseline,baselineVector:()=>baseline.slice(),
   decode(vector){const routes=spec.choices.map((c,i)=>c.options[Math.min(c.options.length-1,Math.floor(Math.max(0,Math.min(1,Number(vector[routeOffset+i])||0))*c.options.length))]);
    const {p,a}=variant(routes),v=vector.slice(0,2*cN);for(const l of p.lifts){const k=index.get(l.id);v.push(...vector.slice(2*cN+3*k,2*cN+3*k+3));}v.push(...vector.slice(2*cN+3*ids.length,routeOffset));
    const plan=a.decode(v);plan.routes320=routes;return plan;},
   evaluate(plan){const {a,p}=variant(plan.routes320);const result=a.evaluate(plan);result.result.routingLifts320=p.lifts;result.result.routing320=spec.choices.map((c,i)=>({itemId:c.id,route:plan.routes320[i]?'stock':'direct',yardId:plan.routes320[i]||null}));return result;}
  };
 }
 function summarize(point){const wrap=point.result,result=wrap?.result||wrap?.evaluation||wrap||{},o=result.objectives||{};
   return {vector:point.vector,objectives:point.objectives,allObjectives:KEYS.map(k=>o[k]),objectiveNames:point.objectiveNames,feasible:!!point.feasible,violations:number(point.violation,0),uncovered:Math.max(0,number(result.metrics?.requiredLiftCount,0)-number(result.metrics?.liftCount,0)),
     congestion:number(o.congestion,0),metrics:result.metrics||{},violationDetails:(result.violations||[]).slice(0,30),violationCounts322:result.violationCounts322||null,violationRecordCount322:result.violationRecordCount322??result.violations?.length??0,violationsTruncated322:!!result.violationsTruncated322,
     active:(result.cranes||[]).map(c=>({id:c.id,baseYaw321:c.baseYaw321,baseFootprint321:c.baseFootprint321,x:c.position.x,y:c.position.y,z:c.position.z,model:c.model?.name,modelId:c.modelId,jibLength:c.model?.jibLength??c.model?.maxRadius,reeving:c.model?.reeving??null,mastSections:c.mastSections??null,installedJibM333:c.installedJibM333??null,jibZ333:c.installedJibM333!=null?c.position.z+c.installedJibM333:null,hookHeightM:c.hookHeightM??c.model?.hookHeight??null,baseSectionHeight:c.model?.mastSpec?.baseHeight??null,stdSectionHeight:c.model?.mastSpec?.stdHeight??null,handled:(result.schedule||[]).filter(r=>r.craneId===c.id).length,work:result.metrics?.craneMetrics?.find(x=>x.craneId===c.id)?.activeMinutes||0}))};
 }
 return {VERSION,KEYS,craneInputIssues334,congestion,routeData,validateProject,buildProblem,createAdapter,summarize};
});
