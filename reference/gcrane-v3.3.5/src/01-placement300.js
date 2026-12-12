const L262=(en,th)=>th;
function modelGroup(e){
  let n=String(e.name||'')+' '+String(e.type||'');
  if(/tower[ _-]?crane|\bcrane\b|\btruck\b|forklift|excavator|equipment|vehicle/i.test(n))return 'equipment';
  if(/asphalt|\broad\b|building[ _-]?pad|pavement|terrain|topograph|\bsurface\b|sitework/i.test(n))return 'site';
  if(/pile[ _-]?cap|pilecap|\bfooting\b|foundation[ _-]?pad/i.test(n)||e.type==='IFCFOOTING')return 'pilecaps';
  if(/\bpile\b|pile[ _-]steel|steel[ _-]?pipe|bored[ _-]?pile/i.test(n)||e.type==='IFCPILE')return 'piles';
  if(/^IFC(BEAM|COLUMN|SLAB|WALL|WALLSTANDARDCASE|STAIR|STAIRFLIGHT|PLATE|ROOF|MEMBER|BUILDINGELEMENTPART|CURTAINWALL|DOOR|WINDOW|COVERING|RAILING)$/.test(e.type))return 'structure';
  return 'other';
}
const GCPlacement262=(()=>{
 const eps=1e-7,dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
 const nearest=(p,a,b)=>{const dx=b[0]-a[0],dy=b[1]-a[1],d=dx*dx+dy*dy,t=d?Math.max(0,Math.min(1,((p[0]-a[0])*dx+(p[1]-a[1])*dy)/d)):0;return [a[0]+dx*t,a[1]+dy*t];};
 const cross=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
 function on(p,a,b){return dist(p,nearest(p,a,b))<=eps;}
 function inside(p,poly){let yes=false;for(let i=0,j=poly.length-1;i<poly.length;j=i++){let a=poly[j],b=poly[i];if(on(p,a,b))return true;if((a[1]>p[1])!==(b[1]>p[1])&&p[0]<(b[0]-a[0])*(p[1]-a[1])/(b[1]-a[1])+a[0])yes=!yes;}return yes;}
 function hits(a,b,c,d){if(cross(a,b,c)*cross(a,b,d)<0&&cross(c,d,a)*cross(c,d,b)<0)return true;return on(a,c,d)||on(b,c,d)||on(c,a,b)||on(d,a,b);}
 function segmentDistance(a,b,c,d){return hits(a,b,c,d)?0:Math.min(dist(a,nearest(a,c,d)),dist(b,nearest(b,c,d)),dist(c,nearest(c,a,b)),dist(d,nearest(d,a,b)));}
 function polygonDistance(a,b){if(a.some(p=>inside(p,b))||b.some(p=>inside(p,a)))return 0;let n=Infinity;for(let i=0;i<a.length;i++)for(let j=0;j<b.length;j++)n=Math.min(n,segmentDistance(a[i],a[(i+1)%a.length],b[j],b[(j+1)%b.length]));return n;}
 function contained(poly,boundary){
  if(boundary.length<3||!poly.every(p=>inside(p,boundary)))return false;
  for(let j=0;j<poly.length;j++){const a=poly[j],b=poly[(j+1)%poly.length],ts=[0,1],rx=b[0]-a[0],ry=b[1]-a[1];for(let i=0;i<boundary.length;i++){const c=boundary[i],d=boundary[(i+1)%boundary.length],sx=d[0]-c[0],sy=d[1]-c[1],den=rx*sy-ry*sx;if(Math.abs(den)<1e-12)continue;const t=((c[0]-a[0])*sy-(c[1]-a[1])*sx)/den,u=((c[0]-a[0])*ry-(c[1]-a[1])*rx)/den;if(t>0&&t<1&&u>=0&&u<=1)ts.push(t);}ts.sort((a,b)=>a-b);for(let i=1;i<ts.length;i++){const t=(ts[i-1]+ts[i])/2;if(!inside([a[0]+rx*t,a[1]+ry*t],boundary))return false;}}
  return true;
 }
 function footprint(shape,config){const x=config?.geometry26?.foundationX,y=config?.geometry26?.foundationY;if(!(Number.isFinite(x)&&x>0&&Number.isFinite(y)&&y>0))return null;const [cx,cy]=shape.points[0],yaw=(shape.crane262?.yaw||0)*Math.PI/180,c=Math.cos(yaw),s=Math.sin(yaw);return [[-x/2,-y/2],[x/2,-y/2],[x/2,y/2],[-x/2,y/2]].map(([a,b])=>[cx+a*c-b*s,cy+a*s+b*c]);}
 function terrain(site,x,y){if(!site.terrain?.length)return site.baseZ||0;let a=0,b=0;for(const p of site.terrain){const d=(p.x-x)**2+(p.y-y)**2;if(d<1e-12)return p.z;a+=p.z/d;b+=1/d;}return a/b;}
 const ringBoundsCache=new WeakMap();
 function ringBounds(ring){
  if(!ringBoundsCache.has(ring)){
    const bounds=[Infinity,Infinity,-Infinity,-Infinity];
    for(const [x,y] of ring){bounds[0]=Math.min(bounds[0],x);bounds[1]=Math.min(bounds[1],y);bounds[2]=Math.max(bounds[2],x);bounds[3]=Math.max(bounds[3],y);}
    ringBoundsCache.set(ring,bounds);
  }
  return ringBoundsCache.get(ring);
 }
 function blocksOutline(rect,rings){
  // Even-odd membership retains courtyards. Contact with any boundary blocks the base.
  let within=false;const [x,y,xx,yy]=ringBounds(rect);
  for(const ring of rings){
   const b=ringBounds(ring);if(b[2]<x||b[0]>xx||b[3]<y||b[1]>yy)continue;
   if(inside(rect[0],ring))within=!within;
   if(inside(ring[0],rect))return true;
   for(let i=0;i<ring.length;i++)for(let j=0;j<rect.length;j++)
    if(hits(ring[i],ring[(i+1)%ring.length],rect[j],rect[(j+1)%rect.length]))return true;
  }
  return within;
 }
 function check(shape,project){
  const site=project.site,config=project.cranes.find(c=>c.id===shape.craneConfigId254),fail=[],unknown=[],warnings=[];
  if(!config)return {status:'unknown',fail,unknown:[{code:'CONFIG_MISSING'}],warnings,footprint:null};
  if(!shape.points?.[0]||!shape.points[0].every(Number.isFinite)||!Number.isFinite(shape.elevation254)||!Number.isFinite(shape.crane262?.yaw))return {status:'unknown',fail,unknown:[{code:'POSITION_INVALID'}],warnings,footprint:null};
  const r=footprint(shape,config),buffer=site.clearance??0;
  if(!r)unknown.push({code:'FOUNDATION_MISSING'});
  if(r){
   if(!contained(r,site.boundary||[]))fail.push({code:'OUTSIDE_SITE'});
   const allowed=(site.shapes||[]).filter(s=>s.kind==='allowed');
   if(allowed.length&&!allowed.some(s=>contained(r,s.points)))fail.push({code:'OUTSIDE_ALLOWED'});
   const rb=[Math.min(...r.map(p=>p[0])),Math.min(...r.map(p=>p[1])),Math.max(...r.map(p=>p[0])),Math.max(...r.map(p=>p[1]))];
   const outline=site.outline330 || (typeof state!=='undefined' && project===state ? planOutline330() : null);
   if(outline && blocksOutline(r,outline.buffered))fail.push({code:'BUILDING_ENVELOPE'});
   for(const e of outline?[]:project.elements||[]){const b=e.bbox;if(!b||/^(site|equipment)$/.test(typeof modelGroup==='function'?modelGroup(e):''))continue;if(rb[2]+buffer<b[0]||rb[0]-buffer>b[3]||rb[3]+buffer<b[1]||rb[1]-buffer>b[4])continue;const box=[[b[0],b[1]],[b[3],b[1]],[b[3],b[4]],[b[0],b[4]]];if(polygonDistance(r,box)<=buffer+eps){fail.push({code:'BUILDING_ENVELOPE',id:e.id,name:e.name});break;}}
   for(const s of site.shapes||[]){if(s.id===shape.id)continue;
    if(['restricted','stockyard','obstacle'].includes(s.kind)&&polygonDistance(r,s.points)<=(s.buffer||0)+buffer+eps)fail.push({code:'ZONE_CONFLICT',id:s.id,name:s.name,kind:s.kind});
    if(s.kind==='road')for(let i=1;i<s.points.length;i++){const a=s.points[i-1],b=s.points[i];let d=inside(a,r)||inside(b,r)?0:Infinity;for(let j=0;j<r.length;j++)d=Math.min(d,segmentDistance(a,b,r[j],r[(j+1)%r.length]));if(d<=(s.width||7)/2+buffer+eps){fail.push({code:'ROAD_CONFLICT',id:s.id,name:s.name});break;}}
    if(s.kind==='fixed'&&s.crane262){const other=project.cranes.find(c=>c.id===s.craneConfigId254),f=footprint(s,other);if(f&&polygonDistance(r,f)<=buffer+eps)fail.push({code:'BASE_CONFLICT',id:s.id,name:s.name});else if(!f&&inside(s.points[0],r))unknown.push({code:'OTHER_BASE_UNKNOWN',id:s.id});}
   }
   const zs=r.map(p=>terrain(site,...p)),g=100*(Math.max(...zs)-Math.min(...zs))/Math.max(config.geometry26.foundationX,config.geometry26.foundationY);
   if(g>(site.maxTerrainSlope??10))fail.push({code:'TERRAIN_SLOPE',value:g});
  }
  if(!config.validated)warnings.push({code:'CONFIG_UNREVIEWED'});
  if(!config.geometry26?.mastWidth||!config.geometry26?.counterJib)warnings.push({code:'SCHEMATIC_GEOMETRY'});
  if(Math.abs(shape.elevation254-terrain(site,...shape.points[0]))>.05)warnings.push({code:'BASE_GROUND_OFFSET'});
  return {status:fail.length?'fail':unknown.length?'unknown':'pass',fail,unknown,warnings,footprint:r,configId:config.id};
 }
 return {blocksOutline,footprint,check,contained,polygonDistance,inside,terrain};
})();
function buildPlacementDomain263(project,settings,opts={}){
 const s=settings,site=project.site,linked=site.shapes.filter(x=>x.kind==='fixed'&&x.crane262),fixed=site.shapes.filter(x=>x.kind==='fixed');
 if(s.mode==='legacy'){if(linked.length)throw Error(L262('Use Placed cranes or Candidate search for linked configurations.','เลือกโหมดเครนที่วาง หรือค้นหา Candidate เพื่อใช้ Configuration ที่เชื่อมไว้'));return null;}
 if(!['placed','candidates'].includes(s.mode))throw Error('Invalid placement mode');
 if(!Number.isFinite(s.riggingKg)||s.riggingKg<0||!Number.isFinite(s.riggingHeightM)||s.riggingHeightM<0)throw Error(L262('Enter rigging mass and height allowance; enter 0 explicitly if applicable.','กรอกน้ำหนักอุปกรณ์ยกและระยะเผื่อความสูง หรือกรอก 0 หากไม่มี'));
 if(fixed.length!==linked.length)throw Error(L262('Every fixed crane needs a saved Configuration link.','เครนประจำตำแหน่งทุกตัวต้องเชื่อม Configuration ที่บันทึกแล้ว'));
 const slots=linked.map(shape=>{const check=GCPlacement262.check(shape,project);if(check.status!=='pass')throw Error(shape.name+': '+[...check.fail,...check.unknown].map(q=>q.code).join(', '));return {id:shape.id,name:shape.name,configurationId:shape.craneConfigId254,fixed:true,pairs:[{x:shape.points[0][0],y:shape.points[0][1],z:shape.elevation254,yaw:shape.crane262.yaw,footprint:check.footprint}]};});
 const target=s.mode==='placed'?slots.length:Math.round(opts.craneCount||1);if(target<1||target>3||slots.length>target)throw Error(L262('Select one, two or three cranes; placed cranes cannot exceed the target.','เลือกเครน 1–3 ตัว จำนวนที่วางต้องไม่เกินจำนวนที่ใช้'));
 let stats={tested:0,accepted:0,rejected:{}};
 if(target>slots.length){
  const config=project.cranes.find(c=>c.id===s.configurationId);if(!config)throw Error('Select a saved Candidate Configuration');
  const yaw=s.yaw;if(!Number.isFinite(yaw)||!GCPlacement262.footprint({points:[[0,0]],crane262:{yaw}},config))throw Error(L262('Candidate foundation dimensions and rotation are required.','กรอกขนาดฐานและมุมฐานของ Configuration สำหรับ Candidate'));
  const step=site.gridStep;if(!Number.isFinite(step)||step<.5)throw Error('Candidate spacing must be at least 0.5 m');
  const xs=site.boundary.map(q=>q[0]),ys=site.boundary.map(q=>q[1]),minx=Math.min(...xs),maxx=Math.max(...xs),miny=Math.min(...ys),maxy=Math.max(...ys),nx=Math.ceil((maxx-minx)/step),ny=Math.ceil((maxy-miny)/step);
  if(nx*ny>18000)throw Error(L262('More than 18,000 grid positions; increase spacing.','Grid เกิน 18,000 จุด กรุณาเพิ่มระยะห่าง'));
  // Uniform BIM envelope index avoids scanning the whole model at every grid point.
  const cell=Math.max(10,config.geometry26.foundationX,config.geometry26.foundationY),bins=new Map(),large=[];
  for(const e of project.elements||[]){const b=e.bbox;if(!b||b.length!==6||!b.every(Number.isFinite))continue;let a=Math.floor(b[0]/cell),z=Math.floor(b[3]/cell),c=Math.floor(b[1]/cell),d=Math.floor(b[4]/cell);if((z-a+1)*(d-c+1)>1000){large.push(e);continue;}for(let i=a;i<=z;i++)for(let j=c;j<=d;j++){const k=i+','+j;if(!bins.has(k))bins.set(k,[]);bins.get(k).push(e);}}
  const reach=Math.hypot(config.geometry26.foundationX,config.geometry26.foundationY)/2+(site.clearance||0),pairs=[];
  for(let i=0;i<nx;i++)for(let j=0;j<ny;j++){
   const x=minx+(i+.5)*step,y=miny+(j+.5)*step,z=GCPlacement262.terrain(site,x,y),shape={id:'candidate263',kind:'fixed',name:'Candidate',points:[[x,y]],elevation254:z,craneConfigId254:config.id,crane262:{yaw}},near=new Set(large);
   for(let a=Math.floor((x-reach)/cell);a<=Math.floor((x+reach)/cell);a++)for(let b=Math.floor((y-reach)/cell);b<=Math.floor((y+reach)/cell);b++)for(const e of bins.get(a+','+b)||[])near.add(e);
   const check=GCPlacement262.check(shape,{...project,elements:[...near]});stats.tested++;
   if(check.status==='pass')pairs.push({x,y,z,yaw,footprint:check.footprint});else for(const q of [...check.fail,...check.unknown])stats.rejected[q.code]=(stats.rejected[q.code]||0)+1;
  }
  stats.accepted=pairs.length;if(!pairs.length){const err=Error(L262('No Configuration-specific base position passes site screening.','ไม่มีตำแหน่งฐานของ Configuration นี้ผ่านการกรองไซต์'));err.code='NO_BASE_CANDIDATES';err.stats=stats;throw err;}
  while(slots.length<target){const n=slots.length+1;slots.push({id:'SEARCH'+n,name:'Search '+n,configurationId:config.id,fixed:false,pairs});}
 }
 return {schema:1,slots,spec:{riggingKg:s.riggingKg,riggingHeightM:s.riggingHeightM,pickupId:s.pickupId||'auto'},stats};
}
function installedHeights334(entry,c,i,name,th){
    const g=c.geometry26||{};
    if(g.baseSectionHeight!=null||g.stdSectionHeight!=null||g.stdSectionQty!=null){
      const issue=GenCraneAdapterV25.craneInputIssues334(c,{objectiveKeys:[]}).find(x=>['hookOffset311','baseSectionHeight260','stdSectionHeight260','stdSectionQty260','craneHook'].includes(x.id));
      if(issue){const e=Error(issue.message);e.fieldIssue=issue;throw e;}
    }
    const jib=entry.installedJibM333??g.installedJibM333;
    const mastHook=g.baseSectionHeight>0 && g.stdSectionHeight>0 && Number.isInteger(g.stdSectionQty) && Number.isFinite(g.hookOffset311)
     ? g.baseSectionHeight+g.stdSectionHeight*g.stdSectionQty-g.hookOffset311 : c.hook;
    const hook=entry.installedHookM333??mastHook;
    const label=name+' · '+c.name+' — ';

    function invalidHeight334(message,page,field){
      const err=Error(label+message);
      err.fieldIssue={page,id:field,configId:c.id,slot:i};throw err;
    }
    if(!(c.hook>0))invalidHeight334(th?'กรอกความสูงตะขอที่อนุญาต':'Enter permitted hook height','cranes','craneHook');
    if(!Number.isFinite(jib)||jib<=0)invalidHeight334(th?'กรอกความสูงจากฐานถึงแนวแขนตามคู่มือ':'Enter the installed jib height above base','optimization','installedJibM333');
    if(!Number.isFinite(hook)||hook<=0||hook>jib||hook>mastHook+1e-8||hook>c.hook+1e-8)
      invalidHeight334((th?'ตรวจความสูงตะขอใช้งาน':'Check working hook height')+' · '+hook+' m / '+(th?'สูงสุด ':'limit ')+Math.min(jib,mastHook,c.hook)+' m','optimization','installedHookM333');
    return {jib,hook};
}
function domainChoices311(project,settings,opts,original){
 const linked=project.site.shapes.filter(s=>s.kind==='fixed'&&s.crane262),fixed=project.site.shapes.filter(s=>s.kind==='fixed');
 if(fixed.length!==linked.length)throw Error('Every fixed crane needs a Configuration link.');
 const count=settings.mode==='placed'?linked.length:Math.round(opts.craneCount||1);if(count<1||count>3||linked.length>count)throw Error('Select one, two or three cranes.');
 const slots=[],cache=new Map(),stats={tested:0,accepted:0,byConfiguration:{},skippedConfigurations:[]};
 for(let i=0;i<count;i++){
  const choice=settings.slotChoices311[i],shape=linked[i];
  const ids=choice?.ids?.length?[...new Set(choice.ids)]:[shape?.craneConfigId254||settings.configurationId];
  if(choice?.mode==='fixed'&&ids.length!==1)throw Error('Locked crane must have one configuration.');
  const pairs=[],used=[],reasons334=new Set();
  for(const id of ids){const c=project.cranes.find(c=>c.id===id);if(!c)throw Error('Configuration not found: '+id);if(choice?.modelId&&c.modelId26!==choice.modelId)throw Error('Configuration is outside the selected crane model.');
   const requested=choice?.yawMode321==='optimize'?choice.yaws321:[shape?.crane262?.yaw??settings.yaw];
   if(!Array.isArray(requested)||!requested.length||requested.length>72||requested.some(v=>!Number.isFinite(v)))throw Error('Select 1–72 finite base angles.');
   const period=Math.abs(c.geometry26.foundationX-c.geometry26.foundationY)<1e-8?90:180;
   const angles=[...new Set(requested.map(a=>+(((a%period)+period)%period).toFixed(6)))];
   let accepted=[];for(const yaw of angles){let found=[];
   if(shape){const q={...shape,craneConfigId254:id,crane262:{...shape.crane262,yaw}};const check=GCPlacement262.check(q,{...project,site:{...project.site,shapes:project.site.shapes.filter(x=>x.kind!=='fixed'||x.id===q.id)}});stats.tested++;if(check.status==='pass')found=[{x:q.points[0][0],y:q.points[0][1],z:q.elevation254,yaw:q.crane262.yaw,footprint:check.footprint}];else {const reasons=[...check.fail,...check.unknown].map(x=>x.code);reasons.forEach(k=>reasons334.add(k));stats.skippedConfigurations.push({configurationId:id,reason:reasons.join(', ')});}}
   else{if(!cache.has(id+'|'+yaw)){try{const d=original({...project,site:{...project.site,shapes:project.site.shapes.filter(s=>s.kind!=='fixed')}},{...settings,configurationId:id,yaw},{...opts,craneCount:1});cache.set(id+'|'+yaw,d.slots[0].pairs);stats.tested+=d.stats.tested;}catch(e){if(e.code!=='NO_BASE_CANDIDATES')throw e;cache.set(id+'|'+yaw,[]);for(const k of Object.keys(e.stats?.rejected||{}))reasons334.add(k);stats.skippedConfigurations.push({configurationId:id,reason:e.message});}}found=cache.get(id+'|'+yaw);}
   accepted.push(...found);}
   if(accepted.length){used.push(id);pairs.push(...accepted.map(p=>({...p,configurationId:id})));stats.byConfiguration[id]=accepted.length;}
  }
  if(!pairs.length){
   const error=Error((settings.language333==='th'?'ไม่มีตำแหน่งฐานผ่านสำหรับเครน ':'No permitted crane base / configuration for crane ')+(i+1));
   error.fieldIssue={page:'site',shapeId:shape?.id,reasons:[...reasons334]};throw error;
  }stats.accepted+=pairs.length;
  const heights333={};
  if(settings.manualHeights333 || project.site.research330?.enabled){
   const entry=shape?.crane262 || choice || {};
   for(const id of used){
    const c=project.cranes.find(model=>model.id===id);
    heights333[id]=installedHeights334(entry,c,i,shape?.name||String(i+1),settings.language333==='th');
   }
  }
  slots.push({id:shape?.id||'SEARCH'+(i+1),name:shape?.name||'Search '+(i+1),configurationId:used[0],configurationIds:used,heights333,fixed:!!shape,pairs});
 }
 return {schema:1,slots,spec:{riggingKg:settings.riggingKg,riggingHeightM:settings.riggingHeightM,pickupId:settings.pickupId||'auto',separateRigging321:!!settings.separateRigging321},stats};
}

function longestChoices331(project,slots){
  return slots.map((slot,i)=>{
     const selected=project.cranes.find(c=>c.id===slot.ids?.[0]);
     if(!selected)throw Error('เลือกชุดเครน / Select crane '+(i+1));
     const group=project.cranes.filter(c=>selected.modelId26?c.modelId26===selected.modelId26:c.id===selected.id);
     const longest=Math.max(...group.map(c=>Number(c.jib)||0));
     const eligible=group.filter(c=>c.jib===longest&&!c.catalogOnly310&&c.chart?.length>=2);
     const config=eligible.find(c=>slot.ids?.includes(c.id)) || (eligible.length===1?eligible[0]:null);
     if(!config)throw Error('เลือกชุดสลิงที่มีตารางพิกัดสำหรับแขนยาวสุด / Select a charted configuration at '+longest+' m, crane '+(i+1));
     return {...slot,mode:'fixed',ids:[config.id]};
   });
}
function mixDomain270(project,settings,opts,original){
 const research=project.site.research330;
 if(research?.enabled){
   if(settings.mode==='legacy')throw Error('เลือกโหมดวางเครนหรือค้นหาตำแหน่ง / Select Placed or Candidate');
   const slots=settings.slotChoices311||[];
   const locked=longestChoices331(project,slots);
   if(!locked.length)throw Error('เลือกชุดเครน / Select crane configuration');
   return domainChoices311(project,{...settings,slotChoices311:locked},opts,original);
 }
 if(settings.slotChoices311?.length&&settings.mode!=='legacy')return domainChoices311(project,settings,opts,original);
 if(settings.mode!=='candidates'||!Array.isArray(settings.configurationIds270))return original(project,settings,opts);
 const ids=[...new Set(settings.configurationIds270)];if(!ids.length||ids.length>400)throw Error('เลือกชุดข้อมูล 1–400 ชุด');
 const domains=[],skipped=[];
 for(const id of ids){if(!project.cranes.some(c=>c.id===id))throw Error('ไม่พบ Configuration: '+id);try{domains.push({id,domain:original(project,{...settings,configurationId:id},opts)});}catch(e){if(e.code!=='NO_BASE_CANDIDATES')throw e;skipped.push({configurationId:id,name:project.cranes.find(c=>c.id===id).name,reason:e.message,stats:e.stats});}}
 if(!domains.length)throw Error('ไม่มี Configuration ที่มีตำแหน่งฐานผ่านการกรอง: '+skipped.map(x=>x.name).join(', '));
 const first=domains[0].domain;
 for(const slot of first.slots.filter(x=>!x.fixed)){const index=first.slots.indexOf(slot);slot.configurationId=domains[0].id;slot.configurationIds=domains.map(d=>d.id);slot.pairs=domains.flatMap(d=>d.domain.slots[index].pairs.map(p=>({...p,configurationId:d.id})));}
 first.stats={tested:domains.reduce((n,d)=>n+d.domain.stats.tested,0)+skipped.reduce((n,d)=>n+(d.stats?.tested||0),0),accepted:domains.reduce((n,d)=>n+d.domain.stats.accepted,0),byConfiguration:Object.fromEntries(domains.map(d=>[d.id,d.domain.stats.accepted])),skippedConfigurations:skipped};return first;
}
