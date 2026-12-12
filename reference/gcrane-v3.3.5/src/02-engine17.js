

/* GenCrane research-extension engine. Units: m, min, t, THB, kgCO2e.
 * No engineering certification: conservative 2D swept-jib envelopes are screening
 * resources, not physical 3D collision simulation. Source charts are not certified.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./source-data.js'));
  else root.GenCraneEngine = factory(root.GenCraneSourceData);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (SOURCE) {
  'use strict';
  const EPS = 1e-8;
  const counterJib280=c=>Number.isFinite(c.model?.geometry26?.counterJib)?c.model.geometry26.counterJib:13.2;
  const mastRadius280=c=>Number.isFinite(c.model?.geometry26?.mastWidth)?c.model.geometry26.mastWidth/Math.sqrt(2):1.05;
  const clone = x => JSON.parse(JSON.stringify(x));
  const finite = x => typeof x === 'number' && Number.isFinite(x);
  const num = (x, d) => finite(x) ? x : d;
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const point = p => ({x:num(p && p.x,0),y:num(p && p.y,0),z:num(p && p.z,0)});
  const overlap = (a, b, gap=0) => a.start < b.end + gap - EPS && b.start < a.end + gap - EPS;
  const lookup = xs => Object.fromEntries(xs.map(x=>[x.id,x]));
  let geometryDistanceTable=null;
  function installReachTable(data){
    if(!data||!data.values){geometryDistanceTable=null;return}
    const siteKeys=new Map(data.siteIds.map((id,i)=>[String(id),i]));
    const pointKeys=new Map(data.pointIds.map((id,i)=>[String(id),i]));
    geometryDistanceTable={values:data.values,siteKeys,pointKeys,width:data.pointIds.length,kind:data.kind||'CPU',precisionMargin:data.precisionMargin||.03};
  }
  function approxSiteDistance(crane,id,kind,fallback){
    const v=geometryDistanceTable;
    if(v){const i=v.siteKeys.get(String(crane.siteId)),j=v.pointKeys.get(kind+':'+String(id));
      if(i!==undefined&&j!==undefined){const d=v.values[i*v.width+j];if(Number.isFinite(d))return d;}}
    return fallback();
  }
  // Full-precision verification for radii near stepwise load-chart boundaries.
  function safeChartPrecheck(crane,pointObject,pointId,kind,weight,capacityFactor){
    const fallback=()=>dist(crane.position,pointObject);
    const estimate=approxSiteDistance(crane,pointId,kind,fallback),model=crane.model;
    const chart=model?.loadChart||[];
    const margin=geometryDistanceTable?.precisionMargin||.03;const near=chart.some(x=>Math.abs(x.radius-estimate)<=margin)||Math.abs((model?.maxRadius||0)-estimate)<=margin||Math.abs((model?.minRadius||0)-estimate)<=margin;
    const r=near?fallback():estimate;
    const cap=capacityAtRadius(model,r,capacityFactor);
    return cap!==null&&weight<=cap+EPS;
  }
  // The full source set spans three floor groups; the 60-element source subset
  // contains only Z=11.25 m (Floor 3). Z bands follow the original 3D viewer.
  // This is a planning-level floor precedence rule, not a structural assembly plan.
  const FLOOR_Z_BREAKS = Object.freeze([3.71,7.51]);
  let activeFloorBreaks=FLOOR_Z_BREAKS;
  const floorOfZ=z=>{const i=activeFloorBreaks.findIndex(b=>z<=b+EPS);return i<0?activeFloorBreaks.length+1:i+1;};
  // Stage codes derived from actual exported Revit parts: 0 vertical panels, 1 Structural Framing, 2 horizontal/other.
  const REVIT_STAGE_BY_FULL_SOURCE_ID = {"4":0,"5":0,"6":0,"7":0,"8":0,"9":0,"10":0,"11":0,"12":0,"13":0,"14":0,"15":0,"16":0,"17":0,"18":0,"19":0,"20":0,"21":0,"22":0,"23":0,"24":0,"25":0,"26":0,"27":0,"28":0,"29":0,"30":0,"31":0,"32":0,"33":0,"34":0,"35":0,"36":0,"37":0,"38":0,"39":0,"40":0,"41":0,"42":0,"43":0,"44":0,"45":0,"1":1,"2":1,"3":1};
  // True Revit mesh-derived AABBs, compacted in the deliverable from 582 mesh objects.
  // They are used for planning-level obstacle screening; no structural or rigging certification.
  let RAW_OBSTACLES=(()=>{
    try {const el=typeof document!=='undefined'&&document.getElementById('gcRevitObstacleBoxes');return el?JSON.parse(el.textContent||'[]'):[]}catch(_){return []}
  })();
  const GEOM_CELL=4;
  const obstacleBuckets=new Map();
  const geomBoundsById=new Map();
  const phaseOf=(z,stage)=>floorOfZ(z)*10+stage;
  for(const a of RAW_OBSTACLES){
    const o={id:String(a[0]),xmin:a[1],ymin:a[2],zmin:a[3],xmax:a[4],ymax:a[5],zmax:a[6],phase:phaseOf(a[7],Math.max(0,Math.min(2,REVIT_STAGE_BY_FULL_SOURCE_ID[a[0]]??2)))};
    geomBoundsById.set(o.id,o);
    for(let ix=Math.floor((o.xmin-1.2)/GEOM_CELL);ix<=Math.floor((o.xmax+1.2)/GEOM_CELL);ix++)for(let iy=Math.floor((o.ymin-1.2)/GEOM_CELL);iy<=Math.floor((o.ymax+1.2)/GEOM_CELL);iy++){
      const key=ix+','+iy;const arr=obstacleBuckets.get(key)||[];arr.push(o);obstacleBuckets.set(key,arr);
    }
  }
  // Cached exact swept-area obstacle samples; one shared geometric path is often
  // evaluated thousands of times across different chromosome/solution candidates.
  // Phase 1 revision: swept trolley/hook *polar* trajectory, not the chord joining
  // pickup and installation points. The obstacle set contains only elements
  // already installed when this lift begins. This is an AABB-based approximation
  // of the Revit geometry (not continuous 3D collision certification).
  const obstaclePathCache=new Map(), OBSTACLE_CACHE_LIMIT=28000;
  const legacyObstacles=RAW_OBSTACLES;
  let activeGeometry=null;
  function installProjectContext(p){
    const key=p.geometry||legacyObstacles;
    activeFloorBreaks=Array.isArray(p.assumptions?.floorZBreaks)?p.assumptions.floorZBreaks:FLOOR_Z_BREAKS;
    if(activeGeometry===key)return;
    activeGeometry=key;geometryDistanceTable=null;obstacleBuckets.clear();geomBoundsById.clear();obstaclePathCache.clear();
    RAW_OBSTACLES=p.geometry?(p.geometry.obstacles||[]).map(o=>[String(o.id),...o.bbox,o.z,o.stage]):legacyObstacles;
    for(const a of RAW_OBSTACLES){
      const o={id:String(a[0]),xmin:a[1],ymin:a[2],zmin:a[3],xmax:a[4],ymax:a[5],zmax:a[6],phase:phaseOf(a[7],p.geometry?(a[8]??2):(REVIT_STAGE_BY_FULL_SOURCE_ID[a[0]]??2))};
      geomBoundsById.set(o.id,o);
      for(let ix=Math.floor((o.xmin-1.2)/GEOM_CELL);ix<=Math.floor((o.xmax+1.2)/GEOM_CELL);ix++)for(let iy=Math.floor((o.ymin-1.2)/GEOM_CELL);iy<=Math.floor((o.ymax+1.2)/GEOM_CELL);iy++){
        const k=ix+','+iy,arr=obstacleBuckets.get(k)||[];arr.push(o);obstacleBuckets.set(k,arr);
      }
    }
  }
  function obstacleTop(from,to,lift,assumptions,crane=null,turn=null,installedIds=null){
    if(!RAW_OBSTACLES.length || (installedIds && installedIds.size===0))return 0;
    const pad=Math.max(.2,num(assumptions.loadHorizontalBufferM,.9));
    const usePolar=!!crane&&Number.isFinite(turn);
    const r0=usePolar?dist(crane.position,from):0,r1=usePolar?dist(crane.position,to):0;
    const a0=usePolar?Math.atan2(from.y-crane.position.y,from.x-crane.position.x):0;
    // Path geometry is independent of which elements have been installed.
    // Cache actual intersected Revit envelopes, then filter by installation state.
    const round=x=>Number(x).toFixed(3);
    const key=[round(from.x),round(from.y),round(to.x),round(to.y),round(pad),
      usePolar?round(crane.position.x)+','+round(crane.position.y)+','+round(turn):'line'].join('|');
    let hit=obstaclePathCache.get(key);
    if(!hit){
      const len=usePolar?Math.max(r0,r1)*Math.abs(turn)+Math.abs(r1-r0):dist(from,to);
      const steps=Math.max(1,Math.min(650,Math.ceil(len/Math.max(1.0,Math.min(1.4,pad*1.3)))));
      const seen=new Set();hit=[];
      for(let n=0;n<=steps;n++){
        const u=n/steps,rad=r0+(r1-r0)*u,angle=a0+(turn||0)*u;
        const x=usePolar?crane.position.x+rad*Math.cos(angle):from.x+(to.x-from.x)*u;
        const y=usePolar?crane.position.y+rad*Math.sin(angle):from.y+(to.y-from.y)*u;
        const bucket=obstacleBuckets.get(Math.floor(x/GEOM_CELL)+','+Math.floor(y/GEOM_CELL))||[];
        for(const o of bucket){
          if(seen.has(o.id)||x<o.xmin-pad||x>o.xmax+pad||y<o.ymin-pad||y>o.ymax+pad)continue;
          seen.add(o.id);hit.push(o);
        }
      }
      if(obstaclePathCache.size>=OBSTACLE_CACHE_LIMIT)obstaclePathCache.clear();
      obstaclePathCache.set(key,hit);
    }
    let top=0;
    const source=String(lift.sourceId),requiredPhase=phaseOf(lift.destination.z,Math.max(0,Math.min(2,lift.constructionStage??2)));
    for(const o of hit){
      if(o.id===source||(lift.ignoreObstacleIds300||[]).includes(o.id))continue;
      if(installedIds ? installedIds.has(o.id) : o.phase<requiredPhase)top=Math.max(top,o.zmax);
    }
    return top;
  }
  function craneVisualHeight(index,a){return num(a?.craneJibElevationM?.[index],23+4*index);}
  function workingHookTop333(crane,index,assumptions){
    if(finite(crane.installedJibM333))return crane.position.z+crane.hookHeightM;
    return craneVisualHeight(index,assumptions)-num(assumptions.hookJibMarginM,2);
  }
  function motionLeg(crane,from,to,lift,assumptions,loadWeight,craneIndex,allCranes=[],preferredTurn='auto',installedIds=null){
    const empty=loadWeight<=0,speed=effectiveHoistSpeed(crane,loadWeight,assumptions);
    const box=geomBoundsById.get(String(lift.sourceId));
    const loadHalf=empty?0:(box?Math.max(0,(box.zmax-box.zmin)/2):0.25);
    const c=crane.position,m=crane.model;
    const r1=dist(c,from),r2=dist(c,to);
    const a0=Math.atan2(from.y-c.y,from.x-c.x),a1=Math.atan2(to.y-c.y,to.x-c.x);
    const shortest=((a1-a0+Math.PI*3)%(2*Math.PI))-Math.PI;
    const opposite=shortest>=0?shortest-2*Math.PI:shortest+2*Math.PI;
    const clearance=Math.max(.25,num(assumptions.craneStructureClearanceM,1));
    function safeArc(delta){
      for(let j=0;j<allCranes.length;j++){
        if(j===craneIndex)continue;
        const other=allCranes[j],radius=dist(c,other.position);
        if(radius>Math.max((m.jibLength??m.maxRadius),counterJib280(crane))+clearance+mastRadius280(other)||craneVisualHeight(craneIndex,assumptions)+.92>craneVisualHeight(j,assumptions)+1.05+clearance)continue;
        const count=Math.max(12,Math.ceil(Math.abs(delta)/.12));
        for(let n=0;n<=count;n++){
          const angle=a0+delta*n/count;
          const endX=c.x+(m.jibLength??m.maxRadius)*Math.cos(angle),endY=c.y+(m.jibLength??m.maxRadius)*Math.sin(angle);
          if(minXYPointSegment(other.position.x,other.position.y,c.x-counterJib280(crane)*Math.cos(angle),c.y-counterJib280(crane)*Math.sin(angle),endX,endY)<clearance+mastRadius280(other))return false;
        }
      }
      return true;
    }
    const shortValid=safeArc(shortest),longValid=safeArc(opposite);
    const turn=preferredTurn==='long'?opposite:preferredTurn==='short'?shortest:(shortValid?shortest:longValid?opposite:shortest);
    const jibMastValid=preferredTurn==='long'?longValid:preferredTurn==='short'?shortValid:(shortValid||longValid);
    const obstacleHeight=obstacleTop(from,to,lift,assumptions,crane,turn,installedIds);
    const gap=Math.max(0,num(assumptions.obstacleClearanceM,0.75));
    // A loaded element must be lifted clear of the trailer before the vehicle can
    // depart. Height is a simplified bbox envelope, not a certified rigging plan.
    const trailerClearanceRise=empty?0:Math.max(.5,2*loadHalf+num(assumptions.truckLoadClearanceM,.5));
    const safeZ=Math.max(from.z,to.z,obstacleHeight+gap+loadHalf+(empty?0:.3),from.z+trailerClearanceRise);
    const raise=Math.max(0,safeZ-from.z),lower=Math.max(0,safeZ-to.z);
    const angle=Math.abs(turn);
    const radial=Math.abs(r2-r1)/m.trolleySpeed,sw=angle/m.slewSpeed;
    const horizontal=Math.max(radial,sw)+num(assumptions.motionMu,.25)*Math.min(radial,sw);
    const segments=[
      {phase:empty?'emptyUp':'loadedUp',from:point(from),to:{x:from.x,y:from.y,z:safeZ},minutes:raise/speed},
      {phase:empty?'emptyTravel':'loadedTravel',from:{x:from.x,y:from.y,z:safeZ},to:{x:to.x,y:to.y,z:safeZ},polar:{cx:c.x,cy:c.y,a0,da:turn,r0:r1,r1:r2},minutes:horizontal},
      {phase:empty?'emptyDown':'loadedDown',from:{x:to.x,y:to.y,z:safeZ},to:point(to),minutes:lower/speed}
    ];
    const hookTop=workingHookTop333(crane,craneIndex,assumptions);
    return {minutes:segments.reduce((s,k)=>s+k.minutes,0),segments,highestObstacle:obstacleHeight,safeZ,hookTop,valid:safeZ<=hookTop+EPS,jibMastValid,chosenTurnRadians:turn,
      trailerClearanceRise,chosenSlewDirection:turn>=0?'CCW':'CW',alternativeSlew:Math.abs(turn)>Math.PI+1e-6,
      detourAngleRadians:Math.max(0,Math.abs(turn)-Math.abs(shortest)),
      detourSlewMinutes:Math.max(0,Math.abs(turn)-Math.abs(shortest))/m.slewSpeed};
  }
  function pointOnFlight(segments,elapsed){
    let t=Math.max(0,elapsed);
    for(const s of segments||[]){
      if(t<=s.minutes+EPS){const u=s.minutes>EPS?clamp(t/s.minutes,0,1):1;
        if(s.polar){const p=s.polar,angle=p.a0+p.da*u,radius=p.r0+(p.r1-p.r0)*u;return {x:p.cx+radius*Math.cos(angle),y:p.cy+radius*Math.sin(angle),z:s.to.z,phase:s.phase}}
        return {x:s.from.x+(s.to.x-s.from.x)*u,y:s.from.y+(s.to.y-s.from.y)*u,z:s.from.z+(s.to.z-s.from.z)*u,phase:s.phase};
      } t-=s.minutes;
    }
    const end=segments&&segments.length?segments[segments.length-1].to:{x:0,y:0,z:0};return {...end,phase:'install'};
  }
  function minXYPointSegment(px,py,x1,y1,x2,y2){
    const dx=x2-x1,dy=y2-y1,den=dx*dx+dy*dy;
    const t=den>1e-9?clamp(((px-x1)*dx+(py-y1)*dy)/den,0,1):0;
    return Math.hypot(px-(x1+t*dx),py-(y1+t*dy));
  }
  function craneMastSwingRisks(cranes,rows,assumptions){
    const risks=[],gap=Math.max(.25,num(assumptions.craneStructureClearanceM,1));
    for(const row of rows){
      const i=cranes.findIndex(c=>c.id===row.craneId);if(i<0)continue;
      const c=cranes[i],h=craneVisualHeight(i,assumptions)+.92;
      for(let j=0;j<cranes.length;j++){if(i===j)continue;
        const other=cranes[j],sep=dist(c.position,other.position);
        if(sep>(c.model.jibLength??c.model.maxRadius)+gap+1.1)continue;
        if(h>craneVisualHeight(j,assumptions)+1.05+gap)continue; // full jib passes above other mast
        const candidates=[row.previousPosition,row.pickup,row.destination];
        for(let k=0;k<2;k++){
          const a=candidates[k],b=candidates[k+1],ra=Math.atan2(a.y-c.position.y,a.x-c.position.x),rb=Math.atan2(b.y-c.position.y,b.x-c.position.x);
          let d=((rb-ra+Math.PI*3)%(Math.PI*2))-Math.PI;
          let hit=false;
          for(let n=0;n<=12;n++){
            const t=ra+d*n/12;
            if(minXYPointSegment(other.position.x,other.position.y,c.position.x,c.position.y,c.position.x+(c.model.jibLength??c.model.maxRadius)*Math.cos(t),c.position.y+(c.model.jibLength??c.model.maxRadius)*Math.sin(t))<gap+1.1){hit=true;break;}
          }
          if(hit){risks.push({code:'CRANE_MAST_SWEEP',craneId:c.id,otherId:other.id,liftId:row.liftId,phase:k?'loaded':'empty'});break;}
        }
      }
    }
    return risks;
  }
  const DEFAULT_ASSUMPTIONS = {
    motionMu:0.25, motionSigma:0.75, setupMinutes:4, capacityFactor:1,
    motionModel:'constant', hoistPowerShare:0.20, hoistEfficiency:0.80, hookRiggingMassTon:1.0,
    planningBuffer:1, minimumCraneSeparation:4, spatialBuffer:1, obstacleClearanceM:0.75, craneStructureClearanceM:1.0, craneJibElevationM:[23,27,31], hookJibMarginM:2.0, minHookElevationM:1.6, loadHorizontalBufferM:0.9,
    truckLoadClearanceM:0.5, truckMode:true, truckFleetSize:6,truckSpeedKmh:10,truckDockSpeedKmh:5,truckGateHeadwayMin:0.10,truckDockingMinutes:0.2,truckTurnaroundMin:0.35,truckApproachLeadMin:4,truckQueueCapacity:0,truckVehicleLengthM:12,truckFollowingGapM:3,truckFuelLPerKm:0.35,truckIdleFuelLPerHour:3.0,truckDieselTHBPerL:32,truckDieselCO2KgPerL:2.69,truckEngineIdleOn:true,
    gridCarbonFactor:0.45, idleCostFraction:0.15, siteOverheadPerMinute:8,
    maximumOrderTime:60, disableDeliveryLeadTime:false, sharedZoneMethod:'conservative-swept-jib-AABB',
    defaultMaterialLeadTime:30, defaultExpeditedLeadTime:12,
    windStart:60, breakdownStart:90, pickupHeightOffset:0,
    enforceFloorSequence:true, floorZBreaks:[3.71,7.51]
  };
  const LIMITATIONS = [
    'Research planning prototype, not an engineered lift plan or anti-collision safety system.',
    'Shared zones remain conservative 2D AABB time exclusions. v1.4 uses sampled Jib–Rope checks including initial crane pose and Revit-mesh AABB hoist screening, but has no verified crane parameters, complete time-dependent 3D jib/rope/counterjib checks, rigging analysis or certified anti-collision system.',
    'Charts and rates come from repository CSVs, not verified current manufacturer charts. Capacity uses the next outer tabulated radius (conservative step lookup); no extrapolation outside the populated chart domain.',
    'Truck logistics in v1.0 has one shared access gate, an illustrative one-way route, no separate Q1/Q2 waiting berths, physically spaced convoy gate admissions, one loading bay per T1–T9, and reusable vehicles. Articulated trailer visualization follows the route with a lagging rear axle; this is not a verified traffic safety or swept-path certification.',
    'Truck travel does not represent a verified vehicle swept-path: curvature, articulation, grades, pedestrian routes, sightlines, lane capacity and stopping distances still require a real site assessment. Off-site delivery carbon remains separate from on-site truck emissions.',
    'Carbon boundary: assumed crane operating/idle electricity, mobilization and deliveries only; excludes embodied material production, labor travel and site facilities.',
    'Crane bases remain fixed. v1.1 flight paths model separate up/traverse/down phases with clearance assumptions, without accelerations, wind-dependent dynamics, verified crane heights or certified rigging.',
    'Floor-order sequencing enforces completion of lower Z floor groups. v0.5 additionally schedules vertical-panel elements and exported Structural Framing ahead of horizontal parts within each floor, using a planning-level geometry heuristic, not structural bearing verification. The 60-lift subset excludes lower-floor support tasks.'
  ];

  function makeDefaultProblem(settings={}) {
    if (!SOURCE) throw new Error('Load source-data.js before engine.js.');
    const source = settings.dataset === 'full' ? SOURCE.fullElements : SOURCE.elements;
    const count = clamp(Math.round(num(settings.liftCount,18)),1,source.length);
    // Spread a subset over the original source order rather than hiding the geometry.
    const elements = count === source.length ? source : Array.from({length:count},(_,i)=>source[Math.floor(i*source.length/count)]);
    const craneCount = clamp(Math.round(num(settings.craneCount,2)),1,3);
    const materials = Array.from({length:Math.min(6,Math.ceil(count/3))},(_,i)=>({
      id:'MAT'+(i+1),name:'Panel batch '+(i+1),leadTime:0,expediteLeadTime:0,
      initialStock:0,unitCost:1500,holdingCostPerMinute:0.8,deliveryCost:450,
      expeditedDeliveryCost:1000,deliveryCarbon:18,expeditedDeliveryCarbon:32,
      storageCapacity:count,synthetic:true
    }));
    const models = clone(SOURCE.models).map((m,i)=>Object.assign(m,{
      activePowerKW:45+i*6,idlePowerKW:5+i*0.5,mobilizationCarbon:160+i*30,
      energyAssumption:'Synthetic, editable; not measured manufacturer consumption'
    }));
    const siteIndices = [0,183,90];
    const cranes = Array.from({length:craneCount},(_,i)=>({id:'CR'+(i+1),name:'Crane '+(i+1),modelId:'ID7',siteId:SOURCE.sites[siteIndices[i]].id,position:point(SOURCE.sites[siteIndices[i]])}));
    const lifts = elements.map((e,i)=>({id:'L'+e.id,sourceId:e.id,name:'Element '+e.id,destination:clone(e.destination),weight:e.weight,materialId:materials[Math.floor(i/3)%materials.length].id,quantity:1,release:0,predecessors:[],floor:floorOfZ(e.destination.z),constructionStage:settings.dataset==='full'?(REVIT_STAGE_BY_FULL_SOURCE_ID[String(e.id)]??2):2,crewDemand:1,syntheticSchedule:true}));
    return normalizeProblem({
      id:'gencrane-source-extension',name:'GenCrane multi-crane research extension',version:1,
      provenance:Object.assign(clone(SOURCE.provenance),{sourceElementCount:source.length,usedElementCount:count,sourceSiteCount:SOURCE.sites.length,sourceModelCount:SOURCE.models.length}),
      units:{distance:'m',time:'min',load:'t',cost:'THB',carbon:'kgCO2e'},
      models,sites:clone(SOURCE.sites),trailers:clone(SOURCE.trailers),cranes,lifts,materials,
      resources:{riggingCrews:Math.max(1,craneCount)},
      assumptions:Object.assign({},DEFAULT_ASSUMPTIONS,{planningBuffer:num(settings.planningBuffer,1),pickupHeightOffset:1.3,disableDeliveryLeadTime:true,maximumOrderTime:0,motionModel:settings.motionModel==='powerLimited'?'powerLimited':'constant'},settings.assumptions||{}),
      scenario:{deliveryDelay:num(settings.deliveryDelay,0),windDelay:num(settings.windDelay,0),breakdownDelay:num(settings.breakdownDelay,0),planningBuffer:num(settings.planningBuffer,1)},
      limitations:LIMITATIONS.slice(),description:'Source crane and Revit element data with integrated on-site one-way truck arrival, gate, trailer bay, hoist pickup and return-to-gate simulation. Off-site procurement assumptions are distinct from on-site truck operating fuel.'
    });
  }

  function normalizeProblem(raw) {
    const p = clone(raw || {});
    p.units = Object.assign({distance:'m',time:'min',load:'t',cost:'THB',carbon:'kgCO2e'},p.units||{});
    ['models','sites','trailers','cranes','lifts','materials'].forEach(k=>{p[k]=Array.isArray(p[k])?p[k]:[];});
    p.assumptions = Object.assign({},DEFAULT_ASSUMPTIONS,p.assumptions||{});
    p.scenario = Object.assign({deliveryDelay:0,windDelay:0,breakdownDelay:0,planningBuffer:p.assumptions.planningBuffer},p.scenario||{});
    p.resources = Object.assign({riggingCrews:Math.max(1,p.cranes.length)},p.resources||{});
    p.models.forEach(m=>{m.name=m.name||m.id;m.loadChart=(m.loadChart||[]).slice().sort((a,b)=>a.radius-b.radius);});
    p.lifts.forEach(l=>{l.quantity=num(l.quantity,1);l.release=num(l.release,0);l.predecessors=l.predecessors||[];l.crewDemand=num(l.crewDemand,1);l.constructionStage=Math.max(0,Math.min(2,Math.round(num(l.constructionStage,2))));});
    p.materials.forEach(m=>{m.initialStock=num(m.initialStock,0);m.leadTime=num(m.leadTime,30);m.expediteLeadTime=num(m.expediteLeadTime,m.leadTime);m.unitCost=num(m.unitCost,0);m.holdingCostPerMinute=num(m.holdingCostPerMinute,0);m.deliveryCost=num(m.deliveryCost,0);m.expeditedDeliveryCost=num(m.expeditedDeliveryCost,m.deliveryCost);m.deliveryCarbon=num(m.deliveryCarbon,0);m.expeditedDeliveryCarbon=num(m.expeditedDeliveryCarbon,m.deliveryCarbon);});
    p.limitations = p.limitations || LIMITATIONS.slice();
    return p;
  }

  function validateProblem(raw) {
    const errors=[]; const add=(path,message)=>errors.push({path,message});
    if (!raw || typeof raw!=='object') return {valid:false,errors:[{path:'',message:'Expected problem object.'}]};
    const positive=(value,path,zero=false)=>{if(!finite(value)||(zero?value<0:value<=0))add(path,zero?'Must be a finite nonnegative number.':'Must be a finite positive number.');};
    const checkPoint=(v,path)=>{if(!v||!finite(v.x)||!finite(v.y)||('z' in v&&!finite(v.z)))add(path,'Expected finite x/y (and optional z) coordinates in metres.');};
    ['models','sites','trailers','cranes','lifts','materials'].forEach(k=>{
      if(!Array.isArray(raw[k])){add(k,'Expected array.');return;}
      if(['models','cranes','lifts','trailers'].includes(k)&&!raw[k].length)add(k,'At least one item is required.');
      const ids=new Set();raw[k].forEach((x,i)=>{if(!x||typeof x.id!=='string'||!x.id)add(k+'.'+i+'.id','Nonempty string ID required.');else if(ids.has(x.id))add(k+'.'+i+'.id','Duplicate ID.');else ids.add(x.id);});
    });
    if(errors.length)return {valid:false,errors};
    const models=lookup(raw.models),sites=lookup(raw.sites),mats=lookup(raw.materials),lifts=lookup(raw.lifts);
    raw.sites.forEach((x,i)=>checkPoint(x,'sites.'+i));raw.trailers.forEach((x,i)=>checkPoint(x,'trailers.'+i));
    raw.models.forEach((m,i)=>{
      ['maxRadius','trolleySpeed','slewSpeed','hoistSpeed'].forEach(k=>positive(m[k],'models.'+i+'.'+k));
      ['fixedCost','costPerMinute'].forEach(k=>positive(m[k],'models.'+i+'.'+k,true));
      if(!Array.isArray(m.loadChart)||!m.loadChart.length)add('models.'+i+'.loadChart','Nonempty chart required.');
      else {let last=-Infinity,lastCapacity=Infinity; m.loadChart.forEach((r,j)=>{if(!r||typeof r!=='object'){add('models.'+i+'.loadChart.'+j,'Expected radius/capacity object.');return;}positive(r.radius,'models.'+i+'.loadChart.'+j+'.radius',true);positive(r.capacity,'models.'+i+'.loadChart.'+j+'.capacity');if(r.radius<=last)add('models.'+i+'.loadChart','Radii must be strictly increasing.');last=r.radius;if(r.capacity>lastCapacity+EPS)add('models.'+i+'.loadChart','Capacities must be non-increasing with radius.');lastCapacity=r.capacity;});}
      ['activePowerKW','idlePowerKW','mobilizationCarbon'].forEach(k=>positive(m[k],'models.'+i+'.'+k,true));
    });
    raw.cranes.forEach((c,i)=>{if(!models[c.modelId])add('cranes.'+i+'.modelId','Unknown model ID.');if(c.siteId&&!sites[c.siteId])add('cranes.'+i+'.siteId','Unknown site ID.');if(c.position)checkPoint(c.position,'cranes.'+i+'.position');else if(!sites[c.siteId])add('cranes.'+i,'Position or valid siteId required.');});
    raw.lifts.forEach((l,i)=>{checkPoint(l.destination,'lifts.'+i+'.destination');positive(l.weight,'lifts.'+i+'.weight');if(l.materialId&&!mats[l.materialId])add('lifts.'+i+'.materialId','Unknown material ID.');if(l.quantity!==undefined)positive(l.quantity,'lifts.'+i+'.quantity');if(l.release!==undefined)positive(l.release,'lifts.'+i+'.release',true);if(l.setupMinutes!==undefined)positive(l.setupMinutes,'lifts.'+i+'.setupMinutes',true);if(l.due!==undefined)positive(l.due,'lifts.'+i+'.due',true);if(l.crewDemand!==undefined)positive(l.crewDemand,'lifts.'+i+'.crewDemand');if(l.pickup)checkPoint(l.pickup,'lifts.'+i+'.pickup');if(l.predecessors!==undefined&&!Array.isArray(l.predecessors)){add('lifts.'+i+'.predecessors','Expected array.');return;}(l.predecessors||[]).forEach(id=>{if(!lifts[id]||id===l.id)add('lifts.'+i+'.predecessors','Invalid predecessor '+id);});});
    if(errors.length)return {valid:false,errors};
    const color={};function dfs(id){if(color[id]===1){add('lifts','Precedence cycle detected at '+id);return;}if(color[id]===2)return;color[id]=1;(lifts[id].predecessors||[]).forEach(x=>{if(lifts[x])dfs(x);});color[id]=2;}raw.lifts.forEach(l=>dfs(l.id));
    raw.materials.forEach((m,i)=>{['leadTime','expediteLeadTime','initialStock','unitCost','holdingCostPerMinute','deliveryCost','expeditedDeliveryCost','deliveryCarbon','expeditedDeliveryCarbon','storageCapacity'].forEach(k=>{if(m[k]!==undefined)positive(m[k],'materials.'+i+'.'+k,true);});});
    if(raw.resources&&raw.resources.riggingCrews!==undefined)positive(raw.resources.riggingCrews,'resources.riggingCrews');
    if(raw.scenario){['deliveryDelay','windDelay','breakdownDelay','planningBuffer'].forEach(k=>{if(raw.scenario[k]!==undefined)positive(raw.scenario[k],'scenario.'+k,true);});(raw.scenario.outages||[]).forEach((o,i)=>{positive(o.start,'scenario.outages.'+i+'.start',true);positive(o.end,'scenario.outages.'+i+'.end',true);if(o.end<=o.start)add('scenario.outages.'+i,'Outage end must be after start.');if(o.craneId&&!raw.cranes.some(c=>c.id===o.craneId))add('scenario.outages.'+i+'.craneId','Unknown crane.');});}
    if(raw.assumptions){['motionMu','motionSigma','capacityFactor'].forEach(k=>{if(raw.assumptions[k]!==undefined&&(!finite(raw.assumptions[k])||raw.assumptions[k]<0||raw.assumptions[k]>1))add('assumptions.'+k,'Must be between 0 and 1.');});['setupMinutes','planningBuffer','minimumCraneSeparation','spatialBuffer','gridCarbonFactor','idleCostFraction','siteOverheadPerMinute','maximumOrderTime','windStart','breakdownStart','pickupHeightOffset','hoistPowerShare','hoistEfficiency','hookRiggingMassTon'].forEach(k=>{if(raw.assumptions[k]!==undefined)positive(raw.assumptions[k],'assumptions.'+k,true);});}
    if(raw.assumptions?.craneJibElevationM&&(!Array.isArray(raw.assumptions.craneJibElevationM)||raw.assumptions.craneJibElevationM.some(h=>!finite(h)||(!raw.assumptions.projectHookHeights&&(h<=5||h>150)))))add('assumptions.craneJibElevationM','Each assumed jib elevation must be within 5–150 metres.');
    if(raw.units&&Object.keys(raw.units).some(k=>({distance:'m',time:'min',load:'t',cost:'THB',carbon:'kgCO2e'})[k]&&raw.units[k]!==({distance:'m',time:'min',load:'t',cost:'THB',carbon:'kgCO2e'})[k]))add('units','This engine requires m, min, t, THB and kgCO2e. Convert before importing.');
    return {valid:errors.length===0,errors};
  }

  function capacityAtRadius(model,radius,factor=1) {
    const chart=model.loadChart||[];
    if(!finite(radius)||!chart.length||radius<chart[0].radius-EPS||radius>chart[chart.length-1].radius+EPS||radius>model.maxRadius+EPS||radius<num(model.minRadius,chart[0].radius)-EPS)return null;
    const row=chart.find(x=>x.radius+EPS>=radius);
    return row ? row.capacity*factor : null;
  }
  function loadChartCoverage(models){
    const issues=[];
    for(const model of models||[]){
      const chart=model.loadChart||[];if(!chart.length)continue;
      const last=chart[chart.length-1].radius;
      if(Math.abs(last-model.maxRadius)>.03){
        const short=last<model.maxRadius;
        issues.push({modelId:model.id,modelName:model.name,declaredMaxRadius:model.maxRadius,chartMaxRadius:last,
          code:short?'CHART_DOMAIN_SHORTER_THAN_SPEC':'CHART_EXTENDS_BEYOND_SPEC',
          message:short?`Chart stops at ${last} m; model maximum is ${model.maxRadius} m. No extrapolation permitted.`:`Chart reaches ${last} m beyond declared maximum ${model.maxRadius} m; declared limit still applies.`});
      }
    }
    return issues;
  }
  function effectiveHoistSpeed(crane,loadWeightTon=0,assumptions=DEFAULT_ASSUMPTIONS) {
    const m=crane.model||crane,rated=m.hoistSpeed;
    if(assumptions.motionModel!=='powerLimited')return rated;
    const massKg=1000*(Math.max(0,num(loadWeightTon,0))+Math.max(0,num(assumptions.hookRiggingMassTon,1)));
    const ratedPowerW=Math.max(0,num(m.activePowerKW,0))*1000*Math.max(0,num(assumptions.hoistPowerShare,0.20));
    const efficiency=Math.max(0,Math.min(1,num(assumptions.hoistEfficiency,0.80)));
    if(massKg<=0||ratedPowerW<=0)return rated;
    const powerLimitedMPerMin=60*efficiency*ratedPowerW/(massKg*9.81);
    return Math.max(0.5,Math.min(rated,powerLimitedMPerMin));
  }
  function movementTime(crane,from,to,assumptions=DEFAULT_ASSUMPTIONS,loadWeightTon=0) {
    const m=crane.model||crane,center=crane.position||{x:0,y:0,z:0};
    const r1=dist(center,from),r2=dist(center,to);
    let angle=0;
    if(r1>EPS&&r2>EPS){const cosine=((from.x-center.x)*(to.x-center.x)+(from.y-center.y)*(to.y-center.y))/(r1*r2);angle=Math.acos(clamp(cosine,-1,1));}
    const radial=Math.abs(r2-r1)/m.trolleySpeed,slew=angle/m.slewSpeed;
    const horizontal=Math.max(radial,slew)+assumptions.motionMu*Math.min(radial,slew);
    const vertical=Math.abs(num(to.z,0)-num(from.z,0))/effectiveHoistSpeed(crane,loadWeightTon,assumptions);
    return Math.max(horizontal,vertical)+assumptions.motionSigma*Math.min(horizontal,vertical);
  }
  function resolveCranes(p,plan={}) {
    const models=lookup(p.models),sites=lookup(p.sites),overrides=lookup(plan.cranes||[]);
    const resolved=p.cranes.map(c=>{const o=Object.assign({},c,overrides[c.id]||{});o.model=models[o.modelId];if(finite(o.mastSections)&&finite(o.model.mastSpec?.sectionCost))o.model={...o.model,fixedCost:o.model.fixedCost+o.mastSections*o.model.mastSpec.sectionCost};o.position=point(plan.positions&&plan.positions[c.id]||((overrides[c.id]&&overrides[c.id].position)||sites[o.siteId]||o.position));return o;});if(p.assumptions.projectHookHeights)p.assumptions.craneJibElevationM=resolved.map((c,i)=>{
      const installed=c.heights333?.[c.modelId];
      if(installed){
        c.hookHeightM=installed.hook;
        c.installedJibM333=installed.jib;
        return c.position.z+installed.jib-.92;
      }
      const h=finite(c.hookHeightOverride)?c.hookHeightOverride:Math.min(c.model?.hookHeight||60,num(p.assumptions.projectHookHeightM?.[i],21+4*i));c.hookHeightM=h;return c.position.z+h+num(p.assumptions.hookJibMarginM,2);});return resolved;
  }
  function sweptBox(crane,from,pickup,to,padding=0) {
    const c=crane.position,r=(crane.model.jibLength??crane.model.maxRadius);
    const xs=[c.x],ys=[c.y];
    const addAngle=a=>{xs.push(c.x+r*Math.cos(a));ys.push(c.y+r*Math.sin(a));};
    const arc=(a,b)=>{let d=((b-a+Math.PI*3)%(Math.PI*2))-Math.PI;addAngle(a);addAngle(a+d);for(let k=-8;k<=8;k++){const t=k*Math.PI/2;if(d>=0?t>=a-EPS&&t<=a+d+EPS:t<=a+EPS&&t>=a+d-EPS)addAngle(t);}};
    const angle=v=>Math.atan2(v.y-c.y,v.x-c.x);
    const p1=dist(c,from)>EPS?from:pickup;
    arc(angle(p1),angle(pickup));arc(angle(pickup),angle(to));
    return {minX:Math.min(...xs)-padding,maxX:Math.max(...xs)+padding,minY:Math.min(...ys)-padding,maxY:Math.max(...ys)+padding};
  }
  function boxesOverlap(a,b){return a.minX<=b.maxX+EPS&&b.minX<=a.maxX+EPS&&a.minY<=b.maxY+EPS&&b.minY<=a.maxY+EPS;}
  function sharedConflict(a,b){return a.craneId!==b.craneId&&boxesOverlap(a.sweepBox,b.sweepBox);}
  function buildZones(cranes) {
    const zones=[];
    for(let i=0;i<cranes.length;i++)for(let j=i+1;j<cranes.length;j++){const a=cranes[i],b=cranes[j];if(a.model&&b.model&&dist(a.position,b.position)<(a.model.jibLength??a.model.maxRadius)+(b.model.jibLength??b.model.maxRadius))zones.push({id:'ZONE-'+a.id+'-'+b.id,craneIds:[a.id,b.id],centers:[a.position,b.position],radii:[(a.model.jibLength??a.model.maxRadius),(b.model.jibLength??b.model.maxRadius)],method:'Potential operating-disc overlap; individual cycles screened by conservative swept-jib envelopes.'});}
    return zones;
  }
  function outages(p,craneId) {
    const s=p.scenario,a=p.assumptions,result=[];
    if(s.windDelay>0)result.push({id:'wind',start:a.windStart,end:a.windStart+s.windDelay,reason:'Synthetic wind stop'});
    if(s.breakdownDelay>0&&craneId===p.cranes[0].id)result.push({id:'breakdown',start:a.breakdownStart,end:a.breakdownStart+s.breakdownDelay,reason:'Synthetic crane breakdown'});
    (s.outages||[]).forEach(x=>{if(!x.craneId||x.craneId===craneId)result.push(x);});
    return result;
  }
  function flightSweep(crane,segments,padding){
    const cx=crane.position.x,cy=crane.position.y,R=(crane.model.jibLength??crane.model.maxRadius),back=counterJib280(crane);
    let minX=cx,maxX=cx,minY=cy,maxY=cy;
    for(const seg of segments){if(!seg.polar)continue;
      const p=seg.polar;const count=Math.max(2,Math.ceil(Math.abs(p.da)/.09));
      for(let i=0;i<=count;i++){
        const angle=p.a0+p.da*i/count;
        for(const rad of [R,-back]){const x=cx+rad*Math.cos(angle),y=cy+rad*Math.sin(angle);minX=Math.min(minX,x);maxX=Math.max(maxX,x);minY=Math.min(minY,y);maxY=Math.max(maxY,y);}
      }
    }
    return {minX:minX-padding,minY:minY-padding,maxX:maxX+padding,maxY:maxY+padding};
  }
  function jibLine(c,angle){
    const ax=c.position.x,ay=c.position.y;
    return [{x:ax-counterJib280(c)*Math.cos(angle),y:ay-counterJib280(c)*Math.sin(angle)},{x:ax+(c.model.jibLength??c.model.maxRadius)*Math.cos(angle),y:ay+(c.model.jibLength??c.model.maxRadius)*Math.sin(angle)}];
  }
  function jibPointDistance(x,y,seg){return minXYPointSegment(x,y,seg[0].x,seg[0].y,seg[1].x,seg[1].y)}
  function segmentDistanceXY(a,b){
    const side=(p,q,r)=>(q.x-p.x)*(r.y-p.y)-(q.y-p.y)*(r.x-p.x);
    const l1=side(a[0],a[1],b[0]),l2=side(a[0],a[1],b[1]),m1=side(b[0],b[1],a[0]),m2=side(b[0],b[1],a[1]);
    if(l1*l2<=0&&m1*m2<=0&&Math.max(a[0].x,a[1].x)+EPS>=Math.min(b[0].x,b[1].x)&&Math.max(b[0].x,b[1].x)+EPS>=Math.min(a[0].x,a[1].x)&&Math.max(a[0].y,a[1].y)+EPS>=Math.min(b[0].y,b[1].y)&&Math.max(b[0].y,b[1].y)+EPS>=Math.min(a[0].y,a[1].y))return 0;
    return Math.min(jibPointDistance(a[0].x,a[0].y,b),jibPointDistance(a[1].x,a[1].y,b),jibPointDistance(b[0].x,b[0].y,a),jibPointDistance(b[1].x,b[1].y,a));
  }
  // v1.6: Discrete, collision-screened orientation selection. Each candidate
  // uses the exact crane base, actual jib elevation, full jib/counter-jib span
  // and a retracted hook. Angles are chosen separately for T+0 and parking.
  // This is a local enumerative subproblem in the random-key decoder, not a
  // claim that every possible 3D configuration has been exhaustively proven safe.
  const TAU=2*Math.PI;
  function azimuthDelta(a,b){return Math.atan2(Math.sin(a-b),Math.cos(a-b));}
  function parkedRadius(c){return Math.min(14,Math.max(7,Math.min(c.model?.maxRadius||60,80)*.18));}
  function parkHookAt(c,i,a,assumptions){const r=parkedRadius(c);return {x:c.position.x+r*Math.cos(a),y:c.position.y+r*Math.sin(a),z:finite(c.installedJibM333)?workingHookTop333(c,i,assumptions)-.4:craneVisualHeight(i,assumptions)-Math.max(2.4,num(assumptions.hookJibMarginM,2)+.4)};}
  function fixedPoseAt(c,i,theta,assumptions){const height=craneVisualHeight(i,assumptions),hook=parkHookAt(c,i,theta,assumptions);return {
    hook,angle:theta,jib:jibLine(c,theta),jibZ:height+.92,ropeTop:height+.55,
    mastRadius:mastRadius280(c),mastTop:height+1.05,mastX:c.position.x,mastY:c.position.y
  };}
  function jibMastProximity(a,b,gap){
    // A jib crossing the footprint of a taller mast is not resolved by simply
    // assigning different jib elevations.
    for(const [j,m] of [[a,b],[b,a]]){
      if(j.jibZ<=m.mastTop+gap){const d=jibPointDistance(m.mastX,m.mastY,j.jib);
        if(d<gap+(m.mastRadius??1.05))return {code:'JIB_MAST_PROXIMITY',distance:d};}
    }
    return null;
  }
  function chooseSafeCraneOrientations(cranes,assumptions,preferred={}){
    if(!cranes.length)return {valid:true,initial:[],parking:[]};
    const gap=Math.max(.25,num(assumptions.craneStructureClearanceM,1));
    function choose(targets){
      const candidate=cranes.map((c,i)=>{
        const desired=Number.isFinite(targets[c.id])?targets[c.id]:0;
        const all=Array.from({length:24},(_,j)=>j*TAU/24);
        all.sort((a,b)=>Math.abs(azimuthDelta(a,desired))-Math.abs(azimuthDelta(b,desired)));
        const near=all.slice(0,8),cardinals=[0,Math.PI/2,Math.PI,3*Math.PI/2];
        const a=[...near,...cardinals].filter((v,i,arr)=>arr.findIndex(x=>Math.abs(azimuthDelta(x,v))<.01)===i);
        return a.map(angle=>({angle,pose:fixedPoseAt(c,i,angle,assumptions),penalty:Math.abs(azimuthDelta(angle,desired))}));
      });
      const pairScores=new Map();
      const pairRisk=(i,a,j,b)=>{
        const key=i+','+a+','+j+','+b;if(pairScores.has(key))return pairScores.get(key);
        const p=candidate[i][a].pose,q=candidate[j][b].pose;
        let risk=cranePairClearance(p,q,gap)||jibMastProximity(p,q,gap);
        pairScores.set(key,risk?1:0);return risk?1:0;
      };
      let best=null, bestScore=Infinity;
      const search=(i,idx,score)=>{
        if(i===cranes.length){if(score<bestScore){bestScore=score;best=idx.slice();}return;}
        for(let k=0;k<candidate[i].length;k++){
          let s=score+candidate[i][k].penalty;
          let collisions=0;
          for(let j=0;j<i;j++)collisions+=pairRisk(j,idx[j],i,k);
          s+=10000*collisions;
          if(s>=bestScore)continue;
          idx.push(k);search(i+1,idx,s);idx.pop();
        }
      };
      search(0,[],0);
      const angles=(best||cranes.map(()=>0)).map((k,i)=>candidate[i][k].angle);
      return {angles,valid:bestScore<10000,score:bestScore};
    }
    const initial=choose(preferred.initial||{}),parking=choose(preferred.parking||{});
    cranes.forEach((c,i)=>{
      c.initialAngle=initial.angles[i];c.parkAngle=parking.angles[i];
      c.initialHook=parkHookAt(c,i,c.initialAngle,assumptions);
      c.parkedHook=parkHookAt(c,i,c.parkAngle,assumptions);
    });
    return {valid:initial.valid&&parking.valid,initial:initial.angles,parking:parking.angles,
      initialValid:initial.valid,parkingValid:parking.valid};
  }
  function parkJib(cranes,index,activePoints=[],clearance=1,assumptions=DEFAULT_ASSUMPTIONS){
    const c=cranes[index],h=craneVisualHeight(index,assumptions)+.92,r=parkedRadius(c);
    if(Number.isFinite(c.parkAngle))return {angle:c.parkAngle,point:parkHookAt(c,index,c.parkAngle,assumptions)};
    let best=-Infinity,angle=0;
    for(let i=0;i<48;i++){
      const a=2*Math.PI*i/48,seg=jibLine(c,a);
      let score=0;
      for(let j=0;j<cranes.length;j++){if(j===index)continue;
        const other=cranes[j],d=jibPointDistance(other.position.x,other.position.y,seg);
        const relevant=h<=craneVisualHeight(j,assumptions)+1.05+clearance;
        score+=Math.min(22,d)*(relevant?3:0.15);if(relevant&&d<clearance+1.1)score-=500;
      }
      for(const pt of activePoints){
        if(pt.craneId===c.id)continue;
        const d=jibPointDistance(pt.point.x,pt.point.y,seg);
        if(h>=pt.point.z-.4&&h<=pt.ropeTop+.4){score+=Math.min(25,d)*2;if(d<clearance+1.1)score-=700;}
      }
      if(score>best){best=score;angle=a;}
    }
    return {angle,point:{x:c.position.x+r*Math.cos(angle),y:c.position.y+r*Math.sin(angle),z:finite(c.installedJibM333)?workingHookTop333(c,index,assumptions)-.4:craneVisualHeight(index,assumptions)-1.2}};
  }
  // Collision screening in three dimensions, using exactly the same flight
  // segments and (CW/CCW) polar path followed by the 3D animation. This is a
  // sample-based planning approximation, not continuous collision certification.
  // Each serial schedule is mutated by append; invalidate the index only when its length changes.
  // Binary queries eliminate repeated O(N) scanning for every rope/jib sample.
  const craneScheduleIndex=new WeakMap();
  function byCraneIndex(rows){
    let cached=craneScheduleIndex.get(rows);
    if(cached&&cached.length===rows.length)return cached;
    const perCrane=new Map();
    for(const row of rows){let list=perCrane.get(row.craneId);if(!list){list=[];perCrane.set(row.craneId,list)}list.push(row)}
    for(const list of perCrane.values())list.sort((a,b)=>a.start-b.start||a.end-b.end);
    cached={length:rows.length,perCrane};craneScheduleIndex.set(rows,cached);return cached;
  }
  function craneIntervalRows(rows,craneId){return byCraneIndex(rows).perCrane.get(craneId)||[];}
  function activeCraneRow(rows,craneId,t){
    const list=craneIntervalRows(rows,craneId);
    let low=0,high=list.length;
    while(low<high){const mid=(low+high)>>1;if(list[mid].start<=t+EPS)low=mid+1;else high=mid;}
    // Same-crane schedules are disjoint. Check recent candidate first, then fallback
    // over rare overlapping invalid plans to preserve the original diagnostic behavior.
    for(let j=low-1;j>=0;j--){const r=list[j];if(r.end>t+EPS)return r;if(j<low-3)break;}
    return null;
  }
  function headingAtFlight(segments,elapsed){
    // Before the first polar leg, the jib must already face the initial
    // radial bearing; never default transiently to global 0 radians.
    let remain=Math.max(0,elapsed),angle=(segments||[]).find(s=>s.polar)?.polar.a0 ?? null;
    for(const leg of segments||[]){
      if(leg.polar){const p=leg.polar;
        if(remain<=leg.minutes+EPS)return p.a0+p.da*(leg.minutes>EPS?clamp(remain/leg.minutes,0,1):1);
        angle=p.a0+p.da;
      } else if(remain<=leg.minutes+EPS)return angle;
      remain-=leg.minutes;
    }
    return angle;
  }
  function rowCraneState(row,t){
    const elapsed=Math.max(0,t-row.start);
    if(elapsed<row.emptyMinutes){const pt=pointOnFlight(row.emptyFlight,elapsed);return {hook:pt,angle:headingAtFlight(row.emptyFlight,elapsed)};}
    if(elapsed<row.emptyMinutes+row.loadedMinutes){const local=elapsed-row.emptyMinutes;const pt=pointOnFlight(row.loadedFlight,local);pt.z+=row.hookAllowance280||0;return {hook:pt,angle:headingAtFlight(row.loadedFlight,local)};}
    if(elapsed<row.emptyMinutes+row.loadedMinutes+row.setupMinutes)
      return {hook:row.hookDestination280||row.destination,angle:headingAtFlight(row.loadedFlight,Infinity)};
    const dt=elapsed-row.emptyMinutes-row.loadedMinutes-row.setupMinutes;
    const a=headingAtFlight(row.parkFlight,dt);
    return {hook:pointOnFlight(row.parkFlight,dt),angle:Number.isFinite(a)?a:headingAtFlight(row.loadedFlight,Infinity)};
  }
  const idleParkCache=new WeakMap();
  function stableIdlePark(cranes,i,assumptions){
    let cache=idleParkCache.get(cranes);
    if(!cache){cache=new Map();idleParkCache.set(cranes,cache);}
    const key=i+'|'+num(assumptions.craneStructureClearanceM,1)+'|'+(assumptions.craneJibElevationM||[]).join(',');
    if(!cache.has(key))cache.set(key,parkJib(cranes,i,[],num(assumptions.craneStructureClearanceM,1),assumptions));
    return cache.get(key);
  }
  function idleCraneState(c,i,rows,cranes,assumptions,t){
    let prior=null,following=null;
    const list=craneIntervalRows(rows,c.id);
    let low=0,high=list.length;
    while(low<high){const mid=(low+high)>>1;if(list[mid].start<=t+EPS)low=mid+1;else high=mid;}
    if(low<list.length)following=list[low];
    if(low>0){for(let j=low-1;j>=0;j--){const r=list[j];if(r.end<=t+EPS){prior=r;break}}}
    // On invalid overlapping plans retain a following row when the current one is active.
    if(!following&&low<list.length)following=list[low];
    if(prior)return {hook:prior.parkedHook||prior.destination,angle:headingAtFlight(prior.parkFlight,Infinity)??headingAtFlight(prior.loadedFlight,Infinity)};
    if(following)return {hook:c.initialHook||following.previousPosition,angle:Number.isFinite(c.initialAngle)?c.initialAngle:headingAtFlight(following.emptyFlight,0)};
    const park=stableIdlePark(cranes,i,assumptions);
    return {hook:park.point,angle:park.angle};
  }
  function craneStateAt(c,i,rows,cranes,assumptions,t){
    const active=activeCraneRow(rows,c.id,t);
    const pose=active?rowCraneState(active,t):idleCraneState(c,i,rows,cranes,assumptions,t);
    const angle=Number.isFinite(pose.angle)?pose.angle:0;
    return {active,hook:pose.hook,angle,jib:jibLine(c,angle),jibZ:craneVisualHeight(i,assumptions)+.92,
      ropeTop:craneVisualHeight(i,assumptions)+.55,mastTop:craneVisualHeight(i,assumptions)+1.05,
      mastRadius:mastRadius280(c),mastX:c.position.x,mastY:c.position.y};
  }
  function cranePairClearance(a,b,gap){
    // XY distance is a necessary horizontal test. Vertical interval decides
    // whether jib crosses the other crane's actual rope segment.
    const dj=segmentDistanceXY(a.jib,b.jib);
    if(Math.abs(a.jibZ-b.jibZ)<gap+1.1 && dj<gap+1.15)
      return {code:'JIB_JIB_PROXIMITY',distance:dj};
    for(const [j,r] of [[a,b],[b,a]]){
      if(j.jibZ>r.hook.z+.1&&j.jibZ<r.ropeTop+.6){
        const d=jibPointDistance(r.hook.x,r.hook.y,j.jib);
        if(d<gap+.8)return {code:'JIB_ROPE_PROXIMITY',distance:d};
      }
    }
    return null;
  }
  const flightSampleCache=new WeakMap();
  function flightTimes(row,maxSamples=44){
    const saved=flightSampleCache.get(row);if(saved?.[maxSamples])return saved[maxSamples];
    const times=[row.start,row.end,row.start+row.emptyMinutes,row.start+row.emptyMinutes+row.loadedMinutes];
    let local=0;
    for(const [legIndex,leg] of [...row.emptyFlight,...row.loadedFlight,...(row.parkFlight||[])].entries()){
      if(legIndex===row.emptyFlight.length+row.loadedFlight.length)local+=row.setupMinutes;
      const count=Math.max(1,Math.min(22,Math.ceil(Math.max(leg.minutes/.36,Math.abs(leg.polar?.da||0)/.22))));
      for(let j=0;j<=count;j++)times.push(row.start+local+leg.minutes*j/count);
      local+=leg.minutes;
    }
    times.sort((a,b)=>a-b);
    const uniq=times.filter((t,i)=>i===0||t-times[i-1]>1e-5);
    let result=uniq;
    if(uniq.length>maxSamples){const reduced=[uniq[0]];
      for(let k=1;k<maxSamples-1;k++)reduced.push(uniq[Math.floor(k*(uniq.length-1)/(maxSamples-1))]);
      reduced.push(uniq.at(-1));result=[...new Set(reduced)];}
    const memo=saved||{};memo[maxSamples]=result;flightSampleCache.set(row,memo);return result;
  }
  function craneRopeConflicts(cranes,rows,assumptions,candidate=null,includeIdle=true,earlyExit=false){
    if(cranes.length<2)return [];
    const all=candidate?[...rows,candidate]:rows;
    const examine=candidate?[candidate]:rows;
    const gap=Math.max(.25,num(assumptions.craneStructureClearanceM,1));
    const warnings=[],seen=new Set();
    for(const row of examine){
      const i=cranes.findIndex(c=>c.id===row.craneId);if(i<0)continue;
      const own=cranes[i];
      for(let j=0;j<cranes.length;j++){
        if(i===j)continue;
        const other=cranes[j];
        if(dist(own.position,other.position)>(own.model.jibLength??own.model.maxRadius)+(other.model.jibLength??other.model.maxRadius)+gap+3)continue;
        // If the other crane is neither active nor near our path, a coarse
        // bounding-circle rejection avoids costly sampling for 582-lift runs.
        for(const t of flightTimes(row,candidate?32:44)){
          const otherRow=activeCraneRow(all,other.id,t);
          if(!includeIdle&&!otherRow)continue;
          const p=craneStateAt(own,i,all,cranes,assumptions,t),q=craneStateAt(other,j,all,cranes,assumptions,t);
          const risk=cranePairClearance(p,q,gap)||jibMastProximity(p,q,gap);
          if(risk){const key=risk.code+'|'+row.liftId+'|'+other.id;
            if(!seen.has(key)){
              seen.add(key);
              warnings.push({...risk,time:t,craneIds:[own.id,other.id],liftId:row.liftId,
                conflictingLiftId:otherRow?.liftId||null,otherActiveUntil:otherRow?.end||null});
              if(earlyExit)return warnings;
            }
          }
        }
      }
    }
    return warnings;
  }
  function sampleCraneRopeRisks(cranes,rows,assumptions){
    const warnings=craneRopeConflicts(cranes,rows,assumptions,null,true,false);
    // Additional initial-condition check: crane arms and ropes exist at T+0,
    // before any lifting sequence. This is a planning-level sampled clearance check.
    for(let i=0;i<cranes.length;i++)for(let j=i+1;j<cranes.length;j++){
      const p=craneStateAt(cranes[i],i,rows,cranes,assumptions,0);
      const q=craneStateAt(cranes[j],j,rows,cranes,assumptions,0);
      const risk=cranePairClearance(p,q,Math.max(.25,num(assumptions.craneStructureClearanceM,1)))||jibMastProximity(p,q,Math.max(.25,num(assumptions.craneStructureClearanceM,1)));
      if(risk)warnings.push({...risk,time:0,craneIds:[cranes[i].id,cranes[j].id],liftId:p.active?.liftId||q.active?.liftId||'INITIAL',initial:true});
    }
    return warnings;
  }
  const preExistingObstacles=new WeakMap();
  function existingAtStudyStart(p){
    if(p.geometry)return new Set((p.geometry.initialObstacleIds||[]).map(String));
    if(preExistingObstacles.has(p))return preExistingObstacles.get(p);
    // The 60-lift dataset contains Floor-3 slabs only. Lower floors and
    // preceding construction stages are existing context, not new lifts.
    // Never invent weights or add them to the 60 optimized assignments.
    const isThirdFloorSubset=p.provenance?.sourceElementCount===60 &&
      p.lifts.length>0 && p.lifts.every(l=>floorOfZ(l.destination.z)===3);
    const threshold=isThirdFloorSubset?Math.min(...p.lifts.map(l=>phaseOf(l.destination.z,l.constructionStage??2))):-Infinity;
    const base=new Set(isThirdFloorSubset?RAW_OBSTACLES.filter(o=>o.phase<threshold).map(o=>o.id):[]);
    preExistingObstacles.set(p,base);return base;
  }
  function collisionAwareRow(p,lift,crane,trailer,previous,start,cranes,accepted){
    // Compare up to four combinations of shortest/alternative slewing.
    // Preserve the selected directions in plan.assignments for deterministic
    // re-evaluation and matching 3D playback.
    const variants=[null,{empty:'long'},{loaded:'long'},{empty:'long',loaded:'long'}];
    const choices=[];
    const installedIds=new Set(existingAtStudyStart(p));
    for(const r of accepted)if((r.installedAt??r.end)<=start+EPS)installedIds.add(String(r.sourceId));
    for(const turns of variants){
      if(p.phase300)GCPhase300.pruneObstacles(p,accepted,start,installedIds);
      const row=buildRow(p,lift,crane,trailer,previous,start,cranes,turns,installedIds);
      if(!row.jibMastFeasible||!row.hoistClearanceFeasible)continue;
      if(choices.some(x=>x.row.turnChoices.empty===row.turnChoices.empty&&x.row.turnChoices.loaded===row.turnChoices.loaded))continue;
      const conflicts=craneRopeConflicts(cranes,accepted,p.assumptions,row,true,true);
      choices.push({row,conflicts});
    }
    choices.sort((a,b)=>a.conflicts.length-b.conflicts.length||a.row.duration-b.row.duration);
    return choices[0]||{row:buildRow(p,lift,crane,trailer,previous,start,cranes,null,installedIds),conflicts:[]};
  }
  function chartLoad321(p,lift,crane){if(!p.assumptions.separateRigging321)return lift.weight;
    return lift.weight+(lift.riggingKg321??p.assumptions.hookRiggingMassTon*1000)/1000+(crane.model.geometry26?.chartBasis321==='gross'?crane.model.geometry26.hookMassKg321/1000:0);}
  function buildRow(p,lift,crane,trailer,previous,start,allCranes=[],turnChoices=null,installedIds=null) {
    const chartWeight321=chartLoad321(p,lift,crane);
    if(p.assumptions.separateRigging321)p={...p,assumptions:{...p.assumptions,riggingHeightM280:lift.riggingHeight321??p.assumptions.riggingHeightM280,hookRiggingMassTon:(lift.riggingKg321??p.assumptions.hookRiggingMassTon*1000)/1000+crane.model.geometry26.hookMassKg321/1000}};

    const pickup=point(lift.pickup||trailer),destination=point(lift.destination);
    if(!lift.pickup)pickup.z+=p.assumptions.pickupHeightOffset;
    const allowance=Number.isFinite(p.assumptions.riggingHeightM280)?(p.assumptions.taskHalfHeights280?.[lift.id]||0)+p.assumptions.riggingHeightM280:0;
    const loadPickup280=point(pickup),hookPickup280={...pickup,z:pickup.z+allowance},hookDestination280={...destination,z:destination.z+allowance};
    const prior=point(previous);prior.z=Math.max(prior.z,num(p.assumptions.minHookElevationM,1.6));
    const craneIndex=p.cranes.findIndex(x=>x.id===crane.id);
    const empty=motionLeg(crane,prior,hookPickup280,lift,p.assumptions,0,Math.max(0,craneIndex),allCranes,turnChoices?.empty||'auto',installedIds);
    const loaded=motionLeg(crane,pickup,destination,lift,p.assumptions,lift.weight,Math.max(0,craneIndex),allCranes,turnChoices?.loaded||'auto',installedIds);
    const emptyMinutes=empty.minutes,loadedMinutes=loaded.minutes;
    const setupMinutes=num(lift.setupMinutes,p.assumptions.setupMinutes);
    // After unloading, hoist the empty hook back to a near-jib parking level.
    // This is a modeled movement with time and cost, not a free visual teleport.
    const parkTop=Math.max(destination.z,workingHookTop333(crane,Math.max(0,craneIndex),p.assumptions));
    const retractMinutes=Math.max(0,parkTop-hookDestination280.z)/effectiveHoistSpeed(crane,0,p.assumptions);
    const afterRetract={x:destination.x,y:destination.y,z:parkTop};
    const parkHeading=Number.isFinite(crane.parkAngle)?crane.parkAngle:(allCranes.length>1?stableIdlePark(allCranes,Math.max(0,craneIndex),p.assumptions).angle:Math.atan2(destination.y-crane.position.y,destination.x-crane.position.x));
    const lastHeading=Math.atan2(destination.y-crane.position.y,destination.x-crane.position.x);
    const parkDelta=azimuthDelta(parkHeading,lastHeading);
    // Do not teleport an empty trolley from the installation radius to the
    // inboard hook parking radius. Count horizontal return before slewing.
    const radiusAtInstall=dist(crane.position,destination),radiusPark=parkedRadius(crane);
    const parkedHook=parkHookAt(crane,Math.max(0,craneIndex),parkHeading,p.assumptions);
    const radialEnd={x:crane.position.x+radiusPark*Math.cos(lastHeading),y:crane.position.y+radiusPark*Math.sin(lastHeading),z:parkTop};
    const returnTrolleyMinutes=Math.abs(radiusAtInstall-radiusPark)/crane.model.trolleySpeed;
    const parkSlewMinutes=Math.abs(parkDelta)/crane.model.slewSpeed;
    const parkMinutes=retractMinutes+returnTrolleyMinutes+parkSlewMinutes;
    const parkFlight=[
      {phase:'hookRetract',from:point(hookDestination280),to:afterRetract,minutes:retractMinutes},
      {phase:'emptyTrolleyPark',from:afterRetract,to:radialEnd,
       polar:{cx:crane.position.x,cy:crane.position.y,a0:lastHeading,da:0,r0:radiusAtInstall,r1:radiusPark},minutes:returnTrolleyMinutes},
      {phase:'emptyParkSlew',from:radialEnd,to:parkedHook,
       polar:{cx:crane.position.x,cy:crane.position.y,a0:lastHeading,da:parkDelta,r0:radiusPark,r1:radiusPark},minutes:parkSlewMinutes}
    ];
    const duration=emptyMinutes+loadedMinutes+setupMinutes+parkMinutes;
    const radiusPickup=dist(crane.position,pickup),radiusDestination=dist(crane.position,destination);
    const cp=capacityAtRadius(crane.model,radiusPickup,p.assumptions.capacityFactor),cd=capacityAtRadius(crane.model,radiusDestination,p.assumptions.capacityFactor);
    return {chartWeight321,operation300:lift.operation300||'install',route300:lift.route300||'direct',itemId300:lift.itemId300||String(lift.sourceId),yardId300:lift.yardId300,slotId300:lift.slotId300,liftId:lift.id,sourceId:String(lift.sourceId),craneId:crane.id,trailerId:trailer&&trailer.id,pickup,destination,loadPickup280,hookDestination280,hookAllowance280:allowance,previousPosition:prior,weight:lift.weight,installedAt:start+emptyMinutes+loadedMinutes+setupMinutes,truckClearanceAt:start+emptyMinutes+(loaded.segments[0]?.minutes||0),materialId:lift.materialId,quantity:lift.quantity,crewDemand:lift.crewDemand,start,end:start+duration,duration,emptyMinutes,loadedMinutes,setupMinutes,parkMinutes,parkSlewMinutes,returnTrolleyMinutes,parkFlight,parkedHook,emptyFlight:empty.segments,loadedFlight:loaded.segments,turnChoices:{empty:empty.alternativeSlew?'long':'short',loaded:loaded.alternativeSlew?'long':'short'},
      slewExtraMinutes:empty.detourSlewMinutes+loaded.detourSlewMinutes,
      alternativeSlewCount:Number(empty.alternativeSlew)+Number(loaded.alternativeSlew),
      hoistClearanceFeasible:empty.valid&&loaded.valid,jibMastFeasible:empty.jibMastValid&&loaded.jibMastValid,requiredHookHeightM:Math.max(empty.safeZ,loaded.safeZ),availableHookHeightM:Math.min(empty.hookTop,loaded.hookTop),obstacleHeightM:Math.max(empty.highestObstacle,loaded.highestObstacle),hoistSpeedEmpty:effectiveHoistSpeed(crane,0,p.assumptions),hoistSpeedLoaded:effectiveHoistSpeed(crane,lift.weight,p.assumptions),radiusPickup,radiusDestination,capacityPickup:cp,capacityDestination:cd,capacity:cp===null||cd===null?null:Math.min(cp,cd),sweepBox:flightSweep(crane,[...empty.segments,...loaded.segments],p.assumptions.spatialBuffer),zoneIds:[]};
  }
  function buildDeliveries(p,plan) {
    const materials=lookup(p.materials);
    return (plan.orders||[]).map((o,i)=>{const m=materials[o.materialId];const lead=m?(o.expedited?m.expediteLeadTime:m.leadTime):0;return Object.assign({id:'ORDER'+(i+1)},o,{arrival:p.assumptions.disableDeliveryLeadTime?0:o.time+lead+p.scenario.deliveryDelay,cost:m?o.quantity*m.unitCost+(o.expedited?m.expeditedDeliveryCost:m.deliveryCost):0,carbon:m?(o.expedited?m.expeditedDeliveryCarbon:m.deliveryCarbon):0});});
  }
  function maxResourceUsage(rows,start,end,demand=0) {
    const events=[];rows.forEach(r=>{if(r.end>start+EPS&&r.start<end-EPS){events.push([Math.max(start,r.start),r.crewDemand]);events.push([Math.min(end,r.end),-r.crewDemand]);}});
    events.sort((a,b)=>a[0]-b[0]||a[1]-b[1]);let used=demand,max=used;events.forEach(e=>{used+=e[1];max=Math.max(max,used);});return max;
  }

  // v0.7 actual paved-lane routing: stops remain on the original trailer positions,
  // but corner transitions are rounded inside the 7 m-wide conceptual road.
  // The southern access is one shared gate with separate inbound/outbound lanes.
  function truckRoadDefinition(p){
    if(p.truckRoad)return clone(p.truckRoad);
    const tm=lookup(p.trailers),ySouth=-36.05537497,yNorth=41.44462503,
          xWest=-27.36087788,xEast=72.13912212;
    const gate={id:'GATE',x:4,y:-56,z:0.1};
    const raw=[
      {id:'GATE_IN',x:2,y:-59,z:.1},
      {id:'ENTRY_TURN',x:2,y:ySouth,z:.1,curve:true},
      tm.T9,{id:'SOUTH_WEST',x:xWest,y:ySouth,z:.1,curve:true},
      tm.T1,tm.T2,{id:'NORTH_WEST',x:xWest,y:yNorth,z:.1,curve:true},
      tm.T3,tm.T4,{id:'NORTH_EAST',x:xEast,y:yNorth,z:.1,curve:true},
      tm.T5,tm.T6,{id:'SOUTH_EAST',x:xEast,y:ySouth,z:.1,curve:true},
      tm.T7,tm.T8,{id:'EXIT_TURN',x:6,y:ySouth,z:.1,curve:true},
      {id:'GATE_OUT',x:6,y:-52,z:.1}
    ].filter(Boolean);
    // Quadratic Bezier fillets: preserve straight-road approach and exact T1–T9 centres.
    const points=[];
    const push=(p)=>{if(!p)return;const last=points.at(-1);if(last&&Math.hypot(last.x-p.x,last.y-p.y)<1e-7)return;points.push(p)};
    for(let i=0;i<raw.length;i++){
      const p=raw[i],prev=raw[i-1],next=raw[i+1];
      if(!p.curve||!prev||!next){push({id:p.id,x:p.x,y:p.y,z:p.z});continue}
      const inD=Math.hypot(p.x-prev.x,p.y-prev.y),outD=Math.hypot(next.x-p.x,next.y-p.y);
      const uIn=[(p.x-prev.x)/inD,(p.y-prev.y)/inD],uOut=[(next.x-p.x)/outD,(next.y-p.y)/outD];
      const tangent=Math.abs(uIn[0]*uOut[0]+uIn[1]*uOut[1]);
      if(!Number.isFinite(tangent)||tangent>0.9999){push({id:p.id,x:p.x,y:p.y,z:p.z});continue}
      const r=Math.min(4.0,inD*.38,outD*.38),a={x:p.x-uIn[0]*r,y:p.y-uIn[1]*r},b={x:p.x+uOut[0]*r,y:p.y+uOut[1]*r};
      for(let k=0;k<=12;k++){
        const t=k/12,q=1-t,v=(x)=>q*q*a[x]+2*q*t*p[x]+t*t*b[x];
        push({id:k===6?p.id+'_bend':p.id+'_curve'+k,x:v('x'),y:v('y'),z:.1,isTurn:k===6});
      }
    }
    const distances=[0];for(let i=1;i<points.length;i++)distances.push(distances.at(-1)+dist(points[i-1],points[i]));
    const stopIndex={};points.forEach((x,i)=>{if(/^T[1-9]$/.test(x.id))stopIndex[x.id]=i});
    const queueSpots=[]; // v0.9: no separate holding bay; only assigned T1–T9 loading positions
    const mergeIndex=points.findIndex(p=>p.id==='ENTRY_TURN_curve12');
    return {gate,points,distances,stopIndex,queueSpots,mergeIndex:Math.max(0,mergeIndex),totalMeters:distances.at(-1),entryLane:raw[0],exitLane:raw.at(-1),routeType:'rounded-one-way-road-v0.7'};
  }
  function roadLeg(road,stopId,outbound,assumptions){
    const ix=road.stopIndex[stopId];if(ix===undefined)return {points:[],minutes:0,meters:0,movingMinutes:0,dockMinutes:0};
    const ps=outbound?road.points.slice(ix):road.points.slice(0,ix+1);
    const meters=outbound?road.totalMeters-road.distances[ix]:road.distances[ix];
    const turns=ps.filter(p=>p.isTurn).length;
    const movingMinutes=meters/(Math.max(1,assumptions.truckSpeedKmh)*1000/60)+turns*.03;
    const dockMinutes=8/(Math.max(1,assumptions.truckDockSpeedKmh)*1000/60)+num(assumptions.truckDockingMinutes,.2);
    return {points:ps.map(x=>({x:x.x,y:x.y,z:x.z,id:x.id,isTurn:x.isTurn||false})),meters,movingMinutes,dockMinutes,minutes:movingMinutes+dockMinutes,turns};
  }
  // Vehicles enter consecutively when the shared gate and roadway have sufficient separation.
  // No Q1/Q2 waiting-area reservations are active; loading is at assigned T1–T9.
  // v1.0 longitudinal microsimulation: every articulated trailer reserves its
  // actual distance along the directed one-lane loop throughout driving AND stopping.
  // Followers may enter as a convoy; they stop behind a leader rather than teleport
  // onto an occupied loading point. This is a planning proxy, not swept-path validation.
  function createTruckDispatcher(p){
    const a=p.assumptions,road=truckRoadDefinition(p),L=Math.max(6,num(a.truckVehicleLengthM,12)),gap=Math.max(2,num(a.truckFollowingGapM,3)),sep=L+gap;
    const fleet=Array.from({length:Math.max(1,Math.round(num(a.truckFleetSize,6)))},(_,i)=>({id:'TRK-'+String(i+1).padStart(2,'0'),available:0}));
    const gateEvents=[],trips=[],bayFree={},speed=Math.max(1,num(a.truckSpeedKmh,10))*1000/60,flowSeparation=sep+0.9;
    const gateWindow=Math.max(.05,num(a.truckGateHeadwayMin,.10),sep/speed);
    const dt=.055,roadDistance=road.totalMeters;
    let lastEntry=-gateWindow;
    const timeEps=1e-7;
    function peekGate(t){let q=Math.max(0,t),guard=0;
      while(guard++<10000){let next=q;for(const x of gateEvents)if(Math.abs(q-x)<gateWindow-timeEps)next=Math.max(next,x+gateWindow);if(next<=q+timeEps)break;q=next;}return q;
    }
    function bookGate(t){gateEvents.push(t)}
    // A trace stores monotone t,s breakpoints. Straight driving segments are
    // compacted, preserving exactly the stop/resume events used by animation.
    function tracePosition(trace,t){if(!trace?.length)return 0;
      if(t<=trace[0][0])return trace[0][1];if(t>=trace.at(-1)[0])return trace.at(-1)[1];
      let lo=0,hi=trace.length-1;while(lo+1<hi){const mid=(lo+hi)>>1;if(trace[mid][0]<t)lo=mid;else hi=mid;}
      const x=trace[lo],y=trace[hi];return x[1]+(y[1]-x[1])*(t-x[0])/Math.max(1e-9,y[0]-x[0]);
    }
    function positionAt(trip,t){if(t<trip.entry-timeEps||t>trip.exit+timeEps)return null;
      if(t<trip.arrival)return tracePosition(trip.inTrace,t);
      if(t<trip.roadExitStart)return trip.stopDistance;
      if(t<trip.returnToGate)return tracePosition(trip.outTrace,t);
      return roadDistance;
    }
    function headroom(time,ownS,obstacles){let limit=Infinity;
      for(const tr of obstacles){if(time<tr.entry-timeEps||time>=tr.exit-timeEps)continue;
        const ahead=positionAt(tr,time);if(ahead!==null&&ahead>ownS-1e-7)limit=Math.min(limit,ahead-flowSeparation);
      }
      return limit;
    }
    // Integrate motion in small steps and solve for exact arrival at the final
    // substep; enforce no-passing and a physical vehicle-length clearance.
    function move(from,to,start,speedM,obstacles){let t=start,d=from,lastSpeed=-1,wait=0,trace=[[t,d]],steps=0;
      const v=Math.max(.2,speedM);while(d<to-1e-6&&steps++<50000){
        const quantum=Math.min(dt,(to-d)/v),nextT=t+Math.max(1e-5,quantum);
        let maxD=Math.min(headroom(t,d,obstacles),headroom(nextT,d,obstacles));
        let nextD=Math.max(d,Math.min(to,d+v*(nextT-t),maxD));
        // If a stationary leader blocks the stop, the following truck pauses.
        const moving=nextD>d+1e-6;if(!moving)wait+=nextT-t;
        const state=moving?1:0;
        if(state!==lastSpeed&&trace.at(-1)[0]!==t)trace.push([t,d]);
        trace.push([nextT,nextD]);
        if(trace.length>3){const n=trace.length;const aa=trace[n-3],bb=trace[n-2],cc=trace[n-1],v1=(bb[1]-aa[1])/(bb[0]-aa[0]||1),v2=(cc[1]-bb[1])/(cc[0]-bb[0]||1);
          if(Math.abs(v1-v2)<1e-6)trace.splice(n-2,1);
        }
        t=nextT;d=nextD;lastSpeed=state;
      }
      if(steps>=50000)throw Error('Truck traffic gridlock: unable to clear roadway with current parking/dispatch constraints.');
      return {trace,finish:t,wait};
    }
    // Gate queue remains outside the site; no Q1/Q2 waiting spots are created.
    function schedule(lift,trailer,row,desiredStart){
      const inbound=roadLeg(road,trailer.id,false,a),outbound=roadLeg(road,trailer.id,true,a),stopD=road.distances[road.stopIndex[trailer.id]];
      const vehicle=fleet.reduce((best,v)=>!best||v.available<best.available? v:best,null);
      const lead=Math.max(0,num(a.truckApproachLeadMin,4));
      let entry=peekGate(Math.max(vehicle.available,lastEntry+gateWindow,desiredStart-inbound.minutes-lead,lift.deliveryMin300||0));
      // The gate and entry throat have physical occupancy, so do not insert
      // a vehicle until its whole body fits behind the existing convoy.
      let guard=0;
      while(guard++<10000){const h=headroom(entry,0,trips);
        if(h>=0-1e-7)break;
        entry=peekGate(entry+gateWindow);
      }
      if(guard>=10000)throw Error('Truck entry could not obtain a clear road interval.');
      const obstacles=trips.filter(tr=>tr.exit>entry-1);const planned=move(0,stopD,entry,stopD/Math.max(1e-8,inbound.movingMinutes),obstacles);
      const trip={id:'TRIP-'+lift.id,liftId:lift.id,elementId:lift.itemId300||lift.sourceId,truckId:vehicle.id,trailerId:trailer.id,entry,
        arrival:planned.finish,stopDistance:stopD,inTrace:planned.trace,roadWaitInbound:planned.wait,queueSlot:null,queueWaitMinutes:0,
        inbound,outbound,weight:lift.weight,roadInStart:entry,gateEntryWait:Math.max(0,entry-Math.max(vehicle.available,desiredStart-inbound.minutes-lead))};
      lastEntry=entry;bookGate(entry);
      return {vehicle,trip};
    }
    function commit(item,row){
      const {vehicle,trip}=item;
      trip.liftStart=row.start;trip.hookAtPickup=row.start+row.emptyMinutes;trip.loadClearAt=row.truckClearanceAt;trip.pickupDone=row.truckClearanceAt;
      trip.dockWaitMinutes=Math.max(0,trip.pickupDone-trip.arrival);
      const earliest=trip.pickupDone+trip.outbound.dockMinutes;
      // A stopped truck occupies the roadway until it can physically advance.
      // Do not merely release a bay reservation when its crane hook moves away.
      const remaining=trips.filter(tr=>tr.exit>earliest-1),velocity=(roadDistance-trip.stopDistance)/Math.max(.001,trip.outbound.movingMinutes);
      const planned=move(trip.stopDistance,roadDistance,earliest,velocity,remaining);
      trip.outTrace=planned.trace;trip.roadExitStart=earliest;trip.roadExitWaitMinutes=planned.wait;
      trip.returnToGate=planned.finish;trip.exit=peekGate(trip.returnToGate);bookGate(trip.exit);
      trip.exitQueueMinutes=Math.max(0,trip.exit-trip.returnToGate);
      trip.queueWaitMinutes=trip.roadWaitInbound;
      trip.driveMinutes=trip.inbound.minutes+trip.outbound.minutes;
      trip.distanceMeters=trip.inbound.meters+trip.outbound.meters;
      trip.driveFuelL=trip.distanceMeters/1000*a.truckFuelLPerKm;
      trip.waitMinutes=trip.queueWaitMinutes+trip.dockWaitMinutes+trip.roadExitWaitMinutes+trip.exitQueueMinutes;
      trip.idleMinutes=a.truckEngineIdleOn?(trip.waitMinutes+trip.gateEntryWait):0;
      trip.idleFuelL=trip.idleMinutes/60*a.truckIdleFuelLPerHour;
      trip.cost=(trip.driveFuelL+trip.idleFuelL)*a.truckDieselTHBPerL;
      trip.siteMinutes330=trip.exit-trip.entry;
      trip.carbon=a.trailerRate330!=null ? trip.siteMinutes330*a.trailerRate330/60 : a.trailerOnly331 ? null : (trip.driveFuelL+trip.idleFuelL)*a.truckDieselCO2KgPerL;
      vehicle.available=trip.exit+gateWindow+num(a.truckTurnaroundMin,.35);
      bayFree[trip.trailerId]=trip.roadExitStart+Math.max(0,sep/Math.max(.2,velocity));
      trips.push(trip);
    }
    return {road,fleet,trips,schedule,commit,positionAt,tracePosition,queueReservations:[],laneReservations:[],vehicleSeparation:sep};
  }
  function evaluatePlan(raw,plan,options={}) {
    const p=options.normalized?raw:normalizeProblem(raw),violations=[];
    installProjectContext(p);
    const issue=(code,message,amount=1,details={})=>violations.push(Object.assign({code,message,amount:Math.max(EPS,num(amount,1))},details));
    const validation=options.trustedNormalized?{valid:true,errors:[]}:validateProblem(p);
    if(!validation.valid){validation.errors.forEach(e=>issue('INVALID_PROBLEM',e.path+': '+e.message));return {feasible:false,violation:violations.length,violations,objectives:{cost:Infinity,time:Infinity,carbon:Infinity},objectiveValues:[Infinity,Infinity,Infinity],schedule:[],cranes:[],deliveries:[],zones:[],metrics:{},limitations:LIMITATIONS};}
    plan=plan||{};
    (plan.cranes||[]).forEach(c=>{if(!p.cranes.some(x=>x.id===c.id))issue('UNKNOWN_CRANE','Unknown selected crane '+c.id);if(c.position&&(!finite(c.position.x)||!finite(c.position.y)||(c.position.z!==undefined&&!finite(c.position.z))))issue('INVALID_POSITION','Crane '+c.id+' has invalid coordinates.');});
    Object.entries(plan.positions||{}).forEach(([id,v])=>{if(!v||!finite(v.x)||!finite(v.y)||(v.z!==undefined&&!finite(v.z)))issue('INVALID_POSITION','Crane '+id+' has invalid coordinates.');});
    const cranes=resolveCranes(p,plan),cm=lookup(cranes),lm=lookup(p.lifts),tm=lookup(p.trailers),mm=lookup(p.materials);
    const zones=buildZones(cranes),buffer=p.scenario.planningBuffer;
    if(cranes.some(c=>!Number.isFinite(c.initialAngle)||!Number.isFinite(c.parkAngle)) && cranes.length>1)
      issue('MISSING_CRANE_ORIENTATION','The generated plan must specify initial and parking azimuths for every crane.',1);

    cranes.forEach(c=>{if(!c.model)issue('UNKNOWN_MODEL','Crane '+c.id+' has unknown model '+c.modelId);if(!finite(c.position.x)||!finite(c.position.y))issue('INVALID_POSITION','Crane '+c.id+' has invalid coordinates.');});
    for(let i=0;i<cranes.length;i++)for(let j=i+1;j<cranes.length;j++){const d=dist(cranes[i].position,cranes[j].position);if(d<p.assumptions.minimumCraneSeparation-EPS)issue('CRANE_SEPARATION','Crane bases are too close.',(p.assumptions.minimumCraneSeparation-d)/Math.max(1,p.assumptions.minimumCraneSeparation),{craneIds:[cranes[i].id,cranes[j].id]});}
    if(plan.meta?.initialOrientationFeasible===false||plan.meta?.parkingOrientationFeasible===false)
      issue('UNSAFE_CRANE_ORIENTATION','No mutually clear starting/parking angle combination found among candidate azimuths.',1);
    const seen=new Set(),valid=[];
    (plan.assignments||[]).forEach(a=>{if(!lm[a.liftId]){issue('UNKNOWN_LIFT','Unknown lift '+a.liftId);return;}if(seen.has(a.liftId)){issue('DUPLICATE_LIFT','Lift '+a.liftId+' scheduled more than once.');return;}seen.add(a.liftId);if(!cm[a.craneId]||!cm[a.craneId].model){issue('UNKNOWN_CRANE','Unknown or invalid crane '+a.craneId);return;}if(!tm[a.trailerId]&&!lm[a.liftId].pickup){issue('UNKNOWN_TRAILER','Unknown trailer '+a.trailerId);return;}if(!finite(a.start)||a.start<0){issue('INVALID_START','Lift '+a.liftId+' needs a finite nonnegative start.');return;}valid.push(a);});
    p.lifts.forEach(l=>{if(!seen.has(l.id))issue('MISSING_LIFT','Lift '+l.id+' has no assignment.');});
    const schedule=[];
    const previousByCrane=Object.fromEntries(cranes.map(c=>[c.id,point(c.initialHook||c.position)]));
    // Re-evaluate in chronological order so an element becomes a physical
    // obstacle only after its installation, never simply because it shares a floor.
    for(const a of valid.slice().sort((x,y)=>x.start-y.start||x.liftId.localeCompare(y.liftId))){
      const c=cm[a.craneId],l=lm[a.liftId];
      const installedIds=new Set(existingAtStudyStart(p));
      for(const r of schedule)if((r.installedAt??r.end)<=a.start+EPS)installedIds.add(String(r.sourceId));
      if(p.phase300)GCPhase300.pruneObstacles(p,schedule,a.start,installedIds);
      const row=buildRow(p,l,c,tm[a.trailerId],previousByCrane[c.id],a.start,cranes,a.turnChoices||null,installedIds);
      row.sharedDelay330=a.sharedDelay330??0;
      schedule.push(row);previousByCrane[c.id]=row.parkedHook;
      if(!row.hoistClearanceFeasible)issue('HOIST_CLEARANCE','Revit obstacle clearance requires hook elevation above assumed available clearance.',Math.max(.1,(row.requiredHookHeightM-row.availableHookHeightM)/3),{liftId:l.id,requiredHookHeightM:row.requiredHookHeightM,availableHookHeightM:row.availableHookHeightM});
      if(row.capacity===null)issue('REACH_OR_CHART_DOMAIN','Lift '+l.id+' pickup/destination outside populated load-chart domain.',1,{liftId:l.id,radiusPickup:row.radiusPickup,radiusDestination:row.radiusDestination});
      else if((row.chartWeight321??l.weight)>row.capacity+EPS)issue('CAPACITY','Lift '+l.id+' exceeds conservative chart capacity.',((row.chartWeight321??l.weight)-row.capacity)/(row.chartWeight321??l.weight),{liftId:l.id,required:row.chartWeight321??l.weight,capacity:row.capacity});
      if(a.start<l.release-EPS)issue('RELEASE','Lift '+l.id+' starts before release.',(l.release-a.start)/10,{liftId:l.id});
      if(finite(l.due)&&row.end>l.due+EPS)issue('DEADLINE','Lift '+l.id+' finishes after deadline.',(row.end-l.due)/10,{liftId:l.id});
      outages(p,c.id).forEach(o=>{if(overlap(row,o))issue('OUTAGE','Lift '+l.id+' overlaps '+o.reason,(Math.min(row.end,o.end)-Math.max(row.start,o.start))/10,{liftId:l.id,outage:o.id});});
    }
    schedule.sort((a,b)=>a.start-b.start||a.liftId.localeCompare(b.liftId));
    const sm=Object.fromEntries(schedule.map(r=>[r.liftId,r]));
    // A valid schedule must not merely *display* floors in order: the evaluator
    // rejects any higher-floor lift that begins before every lower floor finishes.
    if(p.assumptions.enforceFloorSequence !== false){
      const byFloor=new Map();
      for(const r of schedule){
        if(r.operation300==='unload')continue;
        const floor=p.phase300?lm[r.liftId].floorIndex300:floorOfZ((lm[r.liftId]||{}).destination?.z ?? r.destination.z);
        const group=byFloor.get(floor)||{floor,start:Infinity,finish:0,count:0};
        group.start=Math.min(group.start,r.start);group.finish=Math.max(group.finish,r.end);group.count++;
        byFloor.set(floor,group);
      }
      let priorFinish=0;
      for(const g of [...byFloor.values()].sort((a,b)=>a.floor-b.floor)){
        if(g.start<priorFinish-EPS)
          issue('FLOOR_SEQUENCE',`Floor ${g.floor} begins at ${g.start.toFixed(2)} before the lower floor(s) finish at ${priorFinish.toFixed(2)} min.`,(priorFinish-g.start)/10,{floor:g.floor,earliestStart:g.start,lowerFloorsFinish:priorFinish});
        priorFinish=Math.max(priorFinish,g.finish);
      }
    }
    // Enforce genuine scheduling-phase order in the evaluator, not only during playback.
    const stageGroups=new Map();
    for(const r of schedule){
      if(r.operation300==='unload')continue;
      const lift=lm[r.liftId],floor=p.phase300?lift.floorIndex300:floorOfZ(lift.destination.z),stage=Math.max(0,Math.min(2,lift.constructionStage??2)),key=10*floor+stage;
      const group=stageGroups.get(key)||{key,floor,stage,start:Infinity,finish:0};
      group.start=Math.min(group.start,r.start);group.finish=Math.max(group.finish,r.end);stageGroups.set(key,group);
    }
    let previousStageFinish=0;
    for(const group of (p.assumptions.enforceAssemblySequence===false?[]:[...stageGroups.values()].sort((a,b)=>a.key-b.key))){
      if(group.start<previousStageFinish-EPS)
        issue('ASSEMBLY_SEQUENCE',`Stage ${group.stage} of floor ${group.floor} starts before preceding Revit-derived stage finishes.`,(previousStageFinish-group.start)/10,{floor:group.floor,stage:group.stage});
      previousStageFinish=Math.max(previousStageFinish,group.finish);
    }
    schedule.forEach(r=>{(lm[r.liftId].predecessors||[]).forEach(id=>{if(!sm[id])issue('PRECEDENCE','Predecessor '+id+' is unscheduled.');else if(r.start<(p.phase300?GCPhase300.dependencyTime(p,lm[r.liftId],id,sm[id]):sm[id].end)-EPS)issue('PRECEDENCE','Lift '+r.liftId+' starts before '+id+' completes.',(sm[id].end-r.start)/10,{liftId:r.liftId,predecessor:id});});});
    let sharedConflicts=0,craneConflicts=0;
    for(let i=0;i<schedule.length;i++)for(let j=i+1;j<schedule.length;j++){
      const a=schedule[i],b=schedule[j];
      if(a.craneId===b.craneId&&overlap(a,b)){craneConflicts++;issue('CRANE_RESOURCE','Two lifts overlap on crane '+a.craneId,(Math.min(a.end,b.end)-Math.max(a.start,b.start))/10,{liftIds:[a.liftId,b.liftId]});}
      if(overlap(a,b,buffer)&&sharedConflict(a,b)){
        const z=zones.find(x=>x.craneIds.includes(a.craneId)&&x.craneIds.includes(b.craneId));if(z){if(!a.zoneIds.includes(z.id))a.zoneIds.push(z.id);if(!b.zoneIds.includes(z.id))b.zoneIds.push(z.id);}
        if(overlap(a,b,buffer)){sharedConflicts++;issue('SHARED_SWING_ZONE','Conservative swept-jib envelopes need time separation.',Math.max(EPS,Math.min(a.end,b.end)+buffer-Math.max(a.start,b.start))/10,{liftIds:[a.liftId,b.liftId],zoneId:z&&z.id});}
      }
    }
    const detailedCollisionRisks=sampleCraneRopeRisks(cranes,schedule,p.assumptions);
    const mastEvents=new Set(detailedCollisionRisks.filter(r=>r.code==='JIB_MAST_PROXIMITY').map(r=>String(r.liftId)));
    for(const row of schedule)if(!row.jibMastFeasible && !mastEvents.has(String(row.liftId)))
      issue('CRANE_MAST_SWEEP',`Swept jib for ${row.liftId} may cross another crane mast.`,1,{liftId:row.liftId,craneId:row.craneId});
    // JIB_MAST_PROXIMITY is the more specific geometry/time sample for the
    // same lift. Do not double-penalize it as CRANE_MAST_SWEEP too.
    const reported=new Set();
    for(const r of detailedCollisionRisks){
      const key=[r.code,r.liftId,...(r.craneIds||[]).slice().sort()].join('|');
      if(reported.has(key))continue;reported.add(key);
      issue(r.code,`3D planning clearance conflict near ${r.liftId}, cranes ${r.craneIds.join(' / ')}.`,1,r);
    }
    const makespan=schedule.reduce((m,r)=>Math.max(m,r.end),0),maxCrew=maxResourceUsage(schedule,0,makespan,0);
    if(maxCrew>p.resources.riggingCrews+EPS)issue('CREW_RESOURCE','Rigging crew capacity exceeded.',(maxCrew-p.resources.riggingCrews)/p.resources.riggingCrews,{required:maxCrew,available:p.resources.riggingCrews});
    const deliveries=buildDeliveries(p,plan);
    deliveries.forEach(d=>{if(!mm[d.materialId])issue('UNKNOWN_MATERIAL','Unknown ordered material '+d.materialId);if(!finite(d.time)||d.time<0||!finite(d.quantity)||d.quantity<=0)issue('INVALID_ORDER','Orders require nonnegative time and positive quantity.');});
    let holdingCost=0,peakInventory=0,materialShortage=0;
    const materialLedger=[];
    p.materials.forEach(m=>{
      const events=[];
      if(p.assumptions.truckMode){(plan.truckTrips||[]).forEach(t=>{const l=lm[t.liftId];if(l?.materialId===m.id)events.push({time:t.arrival,delta:l.quantity,type:'arrival',id:t.id});});}
      else deliveries.filter(d=>d.materialId===m.id&&finite(d.arrival)&&finite(d.quantity)).forEach(d=>events.push({time:d.arrival,delta:d.quantity,type:'arrival',id:d.id}));
      schedule.filter(r=>r.materialId===m.id).forEach(r=>events.push({time:r.start,delta:-r.quantity,type:'consume',id:r.liftId}));
      events.sort((a,b)=>Math.abs(a.time-b.time)<1e-7?(a.delta<0?1:-1):(a.time-b.time));let stock=m.initialStock,last=0;peakInventory=Math.max(peakInventory,stock);
      if(finite(m.storageCapacity)&&stock>m.storageCapacity+EPS)issue('STORAGE_CAPACITY','Initial storage capacity exceeded for '+m.id,(stock-m.storageCapacity)/Math.max(1,m.storageCapacity),{materialId:m.id,time:0,stock,capacity:m.storageCapacity});
      events.forEach(e=>{holdingCost+=Math.max(0,stock)*Math.max(0,Math.min(e.time,makespan)-Math.min(last,makespan))*m.holdingCostPerMinute;stock+=e.delta;last=e.time;peakInventory=Math.max(peakInventory,stock);materialLedger.push({materialId:m.id,time:e.time,change:e.delta,stock,event:e.type,id:e.id});
        if(stock< -EPS){materialShortage=Math.max(materialShortage,-stock);issue('MATERIAL_SHORTAGE','Material '+m.id+' unavailable at '+e.time.toFixed(2)+' min.',-stock,{materialId:m.id,liftId:e.type==='consume'?e.id:undefined});}
        if(finite(m.storageCapacity)&&stock>m.storageCapacity+EPS)issue('STORAGE_CAPACITY','Storage capacity exceeded for '+m.id,(stock-m.storageCapacity)/Math.max(1,m.storageCapacity),{materialId:m.id});
      });
      holdingCost+=Math.max(0,stock)*Math.max(0,makespan-last)*m.holdingCostPerMinute;
    });
    let fixedCost=0,operatingCost=0,idleCost=0,energyKWh=0,mobilizationCarbon=0,activeMinutes=0;
    const craneMetrics=cranes.map(c=>{if(!c.model)return {craneId:c.id};const active=schedule.filter(r=>r.craneId===c.id).reduce((s,r)=>s+r.duration,0),idle=Math.max(0,makespan-active),energy=(active*num(c.model.activePowerKW,0)+idle*num(c.model.idlePowerKW,0))/60;fixedCost+=c.model.fixedCost;operatingCost+=active*c.model.costPerMinute;idleCost+=idle*c.model.costPerMinute*p.assumptions.idleCostFraction;energyKWh+=energy;mobilizationCarbon+=num(c.model.mobilizationCarbon,0);activeMinutes+=active;return {craneId:c.id,activeMinutes:active,idleMinutes:idle,utilization:makespan?active/makespan:0,energyKWh:energy};});
    const truckTrips=Array.isArray(plan.truckTrips)?plan.truckTrips:[];
    if(p.assumptions.truckMode){
      const byLift=lookup(truckTrips.map(t=>Object.assign({},t,{id:t.liftId})));
      schedule.forEach(r=>{if(lm[r.liftId]?.route300==='stock'&&lm[r.liftId]?.operation300==='install')return;const t=byLift[r.liftId];if(!t)issue('TRUCK_MISSING','No truck scheduled for '+r.liftId,1,{liftId:r.liftId});else{
        if(t.trailerId!==r.trailerId)issue('TRUCK_DOCK','Truck assigned to wrong trailer stop',1,{liftId:r.liftId});
        if(t.arrival>r.start+EPS)issue('TRUCK_NOT_ARRIVED','Crane starts before truck arrival',(t.arrival-r.start)/10,{liftId:r.liftId});
        if(t.pickupDone+EPS<r.truckClearanceAt || t.roadExitStart+EPS<r.truckClearanceAt)issue('TRUCK_LOAD_CLEARANCE','Truck departure begins before the load is raised clear of the trailer',1,{liftId:r.liftId,requiredTime:r.truckClearanceAt,departureTime:t.roadExitStart});
      }});
      // Bay occupancy intervals; one truck per stop, with direct off-road pull-in/pull-out.
      const stops={};truckTrips.forEach(t=>(stops[t.trailerId]??=[]).push(t));
      Object.entries(stops).forEach(([id,ts])=>{ts.sort((a,b)=>a.arrival-b.arrival);for(let i=1;i<ts.length;i++)if(ts[i].arrival<ts[i-1].pickupDone-EPS)issue('TRAILER_BAY_BUSY','Parking bay conflict at '+id,(ts[i-1].pickupDone-ts[i].arrival)/10,{trailerId:id});});
      const stageTrucks=truckTrips.filter(t=>t.queueSlot!==null&&t.queueSlot!==undefined).slice();
      const byQueueSlot={};stageTrucks.forEach(t=>(byQueueSlot[t.queueSlot]??=[]).push(t));
      Object.entries(byQueueSlot).forEach(([q,ts])=>{
        ts.sort((a,b)=>a.queueArrival-b.queueArrival);
        for(let j=1;j<ts.length;j++)if(ts[j].queueArrival<ts[j-1].queueRelease-EPS)issue('QUEUE_BERTH_CONFLICT','Loading-point wait Q'+(Number(q)+1)+' occupied twice',1,{queueSlot:Number(q)});
      });
      const fifo=stageTrucks.sort((a,b)=>a.queueArrival-b.queueArrival);
      for(let j=1;j<fifo.length;j++)if(fifo[j].queueRelease<fifo[j-1].queueRelease-EPS)issue('WAITING_FIFO','Holding vehicles overtook queue order',1,{truckIds:[fifo[j-1].truckId,fifo[j].truckId]});
      const byVehicle={};truckTrips.forEach(t=>(byVehicle[t.truckId]??=[]).push(t));
      Object.entries(byVehicle).forEach(([id,ts])=>{ts.sort((a,b)=>a.entry-b.entry);for(let i=1;i<ts.length;i++)if(ts[i].entry<ts[i-1].exit-EPS)issue('TRUCK_RESOURCE','Truck '+id+' assigned overlapping trips',1,{truckId:id});});
      const gateTimes=truckTrips.flatMap(t=>[t.entry,t.exit]).sort((a,b)=>a-b),gap=p.assumptions.truckGateHeadwayMin;
      for(let i=1;i<gateTimes.length;i++)if(gateTimes[i]<gateTimes[i-1]+gap-1e-5)issue('GATE_OCCUPANCY','Single gate time separation violated',1,{time:gateTimes[i]});
      // v1.0 independent validation of vehicle spacing on the one-way loop.
      // A candidate with physical overlap cannot be reported as feasible.
      const sep=Math.max(6,p.assumptions.truckVehicleLengthM||12)+Math.max(2,p.assumptions.truckFollowingGapM||3);
      function traceAt(trace,t){if(!trace?.length)return 0;if(t<=trace[0][0])return trace[0][1];if(t>=trace.at(-1)[0])return trace.at(-1)[1];let l=0,h=trace.length-1;while(l+1<h){let m=(l+h)>>1;if(trace[m][0]<t)l=m;else h=m;}const a=trace[l],b=trace[h];return a[1]+(b[1]-a[1])*(t-a[0])/(b[0]-a[0]||1)}
      function roadS(tr,t){if(t<tr.entry||t>=tr.exit)return null;if(t<tr.arrival)return traceAt(tr.inTrace,t);if(t<tr.roadExitStart)return tr.stopDistance;if(t<tr.returnToGate)return traceAt(tr.outTrace,t);return p.trailers.length?((plan.truckRoad||truckRoadDefinition(p)).totalMeters):0;}
      const chronology=truckTrips.slice().sort((a,b)=>a.entry-b.entry),window=20;
      for(let i=0;i<chronology.length;i++){
        const b=chronology[i];for(let j=i-1;j>=0&&j>i-window;j--){const f=chronology[j];if(f.exit<b.entry||b.exit<f.entry)continue;
          let collision=false,minDistance=Infinity;
          const start=Math.max(f.entry,b.entry),end=Math.min(f.exit,b.exit);
          for(let t=start;t<end+1e-6;t+=.09){const aS=roadS(f,t),bS=roadS(b,t);if(aS===null||bS===null)continue;const d=Math.abs(aS-bS);minDistance=Math.min(minDistance,d);if(d+0.15<sep){collision=true;break;}}
          if(collision)issue('TRUCK_PHYSICAL_OVERLAP','Trucks overlap on the one-way road. '+f.truckId+' / '+b.truckId,Math.max(.1,(sep-minDistance)/sep),{truckIds:[f.truckId,b.truckId]});
        }
      }
    }
    const truckDrivingFuel=truckTrips.reduce((v,t)=>v+num(t.driveFuelL,0),0),truckIdlingFuel=truckTrips.reduce((v,t)=>v+num(t.idleFuelL,0),0);
    const truckDrivingCost=truckDrivingFuel*p.assumptions.truckDieselTHBPerL,truckIdlingCost=truckIdlingFuel*p.assumptions.truckDieselTHBPerL;
    const truckDrivingCarbon=truckDrivingFuel*p.assumptions.truckDieselCO2KgPerL,truckIdlingCarbon=truckIdlingFuel*p.assumptions.truckDieselCO2KgPerL;
    const procurementCost=deliveries.reduce((s,d)=>s+num(d.cost,0),0),deliveryCarbon=deliveries.reduce((s,d)=>s+num(d.carbon,0),0),siteOverhead=makespan*p.assumptions.siteOverheadPerMinute;
    const cost=fixedCost+operatingCost+idleCost+holdingCost+procurementCost+siteOverhead+truckDrivingCost+truckIdlingCost;
    const trailerOnly=p.assumptions.trailerOnly331||p.assumptions.trailerRate330!=null;
    const carbon=trailerOnly ? (p.assumptions.trailerRate330==null?null:truckTrips.reduce((sum,t)=>sum+t.carbon,0)) : energyKWh*p.assumptions.gridCarbonFactor+mobilizationCarbon+deliveryCarbon+truckDrivingCarbon+truckIdlingCarbon;
    const violation=violations.reduce((s,v)=>s+v.amount,0);
    return {feasible:violations.length===0,violation,violations,objectives:{cost,time:makespan,carbon},objectiveValues:[cost,makespan,carbon],schedule,cranes,zones,deliveries,materialLedger,truckTrips,truckRoad:plan.truckRoad||truckRoadDefinition(p),plan,units:p.units,limitations:p.limitations,
      metrics:{slewDetourCount:schedule.reduce((n,r)=>n+r.alternativeSlewCount,0),slewDetourMinutes:schedule.reduce((n,r)=>n+r.slewExtraMinutes,0),
      ropeClearanceEvents:violations.filter(v=>v.code==='JIB_ROPE_PROXIMITY'||v.code==='JIB_JIB_PROXIMITY'),
      loadChartWarnings:loadChartCoverage(p.models),liftCount:schedule.length,requiredLiftCount:p.lifts.length,activeMinutes,sharedConflicts,craneConflicts,maxCrew,materialShortage,peakInventory,energyKWh,craneMetrics,sharedZoneWaitMinutes:num(plan.meta&&plan.meta.sharedZoneWaitMinutes,0),outageWaitMinutes:num(plan.meta&&plan.meta.outageWaitMinutes,0),crewWaitMinutes:num(plan.meta&&plan.meta.crewWaitMinutes,0),totalScheduleWaitMinutes:num(plan.meta&&plan.meta.totalScheduleWaitMinutes,0),truckTripCount:truckTrips.length,truckFleetSize:p.assumptions.truckFleetSize,truckTotalDistanceMeters:truckTrips.reduce((v,t)=>v+num(t.distanceMeters,0),0),truckWaitingMinutes:truckTrips.reduce((v,t)=>v+num(t.waitMinutes,0),0),truckHoldingQueueMinutes:truckTrips.reduce((v,t)=>v+num(t.queueWaitMinutes,0),0),truckQueueTrips:truckTrips.filter(t=>t.queueSlot!==null&&t.queueSlot!==undefined).length,truckGateQueueMinutes:truckTrips.reduce((v,t)=>v+num(t.gateEntryWait,0)+num(t.exitQueueMinutes,0),0),truckFuelL:truckDrivingFuel+truckIdlingFuel,truckSiteClearTime:truckTrips.reduce((m,t)=>Math.max(m,t.exit),0),costBreakdown:{fixed:fixedCost,operating:operatingCost,idle:idleCost,holding:holdingCost,procurement:procurementCost,siteOverhead,truckDriving:truckDrivingCost,truckIdling:truckIdlingCost},carbonBreakdown:trailerOnly?{trailerOnSite:carbon}:{electricity:energyKWh*p.assumptions.gridCarbonFactor,mobilization:mobilizationCarbon,deliveries:deliveryCarbon,truckDriving:truckDrivingCarbon,truckIdling:truckIdlingCarbon}},
      assumptions:clone(p.assumptions),scenario:clone(p.scenario)};
  }

  function createOptimizationProblem(raw,settings={}) {
    const p=normalizeProblem(raw);installProjectContext(p);const validation=validateProblem(p);
    if(!validation.valid)throw new Error('Invalid optimization problem: '+validation.errors.map(e=>e.path+' '+e.message).join('; '));
    const cN=p.cranes.length,lN=p.lifts.length,mN=p.materials.length;
    const staticProcurement=p.assumptions.disableDeliveryLeadTime===true;
    const dimensions=2*cN+3*lN+(staticProcurement?0:2*mN);
    const index=(v,n)=>Math.min(n-1,Math.floor(clamp(num(v,0.5),0,1)*n));
    function decode(vector) {
      installProjectContext(p);
      const v=Array.from({length:dimensions},(_,i)=>clamp(num(vector&&vector[i],0.5),0,1));let offset=0;
      const cranes=p.cranes.map((c,i)=>{const model=p.models[index(v[offset++],p.models.length)];const site=p.sites.length?p.sites[index(v[offset++],p.sites.length)]:c.position;const choice={id:c.id,modelId:model.id,siteId:site.id,position:point(site)};if(settings.prepareCrane311)settings.prepareCrane311(choice,model,i,vector,dimensions);return choice;});
      const genes=p.lifts.map(l=>{const ci=index(v[offset++],cN),u=v[offset++],allowed=p.trailers.map((t,i)=>({t,i})).filter(({t})=>!l.allowedPickupIds300||l.allowedPickupIds300.includes(t.id));return {lift:l,craneIndex:ci,trailerIndex:allowed[index(u,allowed.length)]?.i??0,priority:v[offset++]};});
      let repairedAssignments=0;
      if(p.assumptions.repairReachAssignments!==false){
        const resolvedForReach=resolveCranes(p,{cranes});
        const trailerCount=p.trailers.length;
        const loadCounts=new Array(cN).fill(0);
        for(const g of genes){
          const originalCrane=resolvedForReach[g.craneIndex],originalTrailer=p.trailers[g.trailerIndex];
          const dest=g.lift.destination;
          const good=(c,t)=>c?.model&&t&&(!g.lift.allowedPickupIds300||g.lift.allowedPickupIds300.includes(t.id))&&
            (!finite(c.installedJibM333)||Math.max(dest.z,t.z+(t.kind300==='stock'?0:p.assumptions.pickupHeightOffset))+(g.lift.halfHeight300??0)+(g.lift.riggingHeight321??p.assumptions.riggingHeightM280??0)<=c.position.z+c.hookHeightM+EPS)&&
            safeChartPrecheck(c,dest,g.lift.id,'L',chartLoad321(p,g.lift,c),p.assumptions.capacityFactor)&&
            safeChartPrecheck(c,t,t.id,'T',chartLoad321(p,g.lift,c),p.assumptions.capacityFactor);
          if(!good(originalCrane,originalTrailer)){
            let best=null,bestScore=Infinity;
            for(let ci=0;ci<cN;ci++)for(let ti=0;ti<trailerCount;ti++){
              const c=resolvedForReach[ci],t=p.trailers[ti];if(!good(c,t))continue;
              const cost=loadCounts[ci]*.08+dist(t,dest)*.015+dist(c.position,dest)*.003+
                (ci===g.craneIndex?0:.01)+(ti===g.trailerIndex?0:.002);
              if(cost<bestScore){bestScore=cost;best={ci,ti};}
            }
            if(best){g.craneIndex=best.ci;g.trailerIndex=best.ti;repairedAssignments++;}
          }
          loadCounts[g.craneIndex]++;
        }
      }
      const demand={};p.lifts.forEach(l=>{if(l.materialId)demand[l.materialId]=(demand[l.materialId]||0)+l.quantity;});
      const orders=(staticProcurement?p.materials.map(m=>({materialId:m.id,time:0,quantity:Math.max(0,(demand[m.id]||0)-m.initialStock),expedited:false})):p.materials.map(m=>({materialId:m.id,time:v[offset++]*p.assumptions.maximumOrderTime,quantity:Math.max(0,(demand[m.id]||0)-m.initialStock),expedited:v[offset++]>=0.5}))).filter(o=>o.quantity>0);
      // Local angle-selection subproblem after crane type/site and lift assignment
      // are decoded. Minimize initial slewing to the first assigned pickup, then
      // choose a separate non-clashing parking azimuth near the demand centroid.
      const stageOf=l=>10*floorOfZ(l.destination.z)+Math.max(0,Math.min(2,l.constructionStage??2));
      const preferred={initial:{},parking:{}};
      for(const c of cranes){
        const gs=genes.filter(g=>cranes[g.craneIndex].id===c.id).sort((a,b)=>stageOf(a.lift)-stageOf(b.lift)||a.priority-b.priority);
        if(gs.length){
          const first=p.trailers[gs[0].trailerIndex];
          preferred.initial[c.id]=Math.atan2(first.y-c.position.y,first.x-c.position.x);
          let sx=0,sy=0;
          for(const g of gs){const dest=g.lift.destination,a=Math.atan2(dest.y-c.position.y,dest.x-c.position.x);sx+=Math.cos(a);sy+=Math.sin(a);}
          // Prefer outward-facing parking sectors: keep the idle jib away from
          // other mast/rope envelopes, while initial heading follows pickup.
          let ax=0,ay=0;
          for(const other of cranes){if(other.id===c.id)continue;
            const dx=c.position.x-other.position.x,dy=c.position.y-other.position.y,d=Math.hypot(dx,dy)||1;
            ax+=dx/d;ay+=dy/d;
          }
          preferred.parking[c.id]=Math.hypot(ax,ay)>.2?Math.atan2(ay,ax):
            (Math.hypot(sx,sy)>1e-6?Math.atan2(sy,sx):preferred.initial[c.id]);
        }
      }
      // resolve model and site before checking actual jib/mast geometry.
      const decodedCranes=resolveCranes(p,{cranes});
      const angles=chooseSafeCraneOrientations(decodedCranes,p.assumptions,preferred);
      decodedCranes.forEach((c,i)=>Object.assign(cranes[i],{initialAngle:c.initialAngle,parkAngle:c.parkAngle,
        initialHook:c.initialHook,parkedHook:c.parkedHook}));
      const plan={cranes,assignments:[],orders,meta:{initialOrientationFeasible:angles.initialValid,parkingOrientationFeasible:angles.parkingValid,
        selectedInitialAnglesDeg:angles.initial.map(a=>Math.round(a*180/Math.PI*10)/10),
        repairedReachAssignments:repairedAssignments,selectedParkingAnglesDeg:angles.parking.map(a=>Math.round(a*180/Math.PI*10)/10),
        sharedZoneWaitMinutes:0,outageWaitMinutes:0,crewWaitMinutes:0,totalScheduleWaitMinutes:0,decoder:'deterministic random-key serial schedule generation; no capacity-feasibility repair'}};
      const resolved=resolveCranes(p,plan),arrivals=buildDeliveries(p,plan),available={};p.materials.forEach(m=>{available[m.id]=m.initialStock>=(demand[m.id]||0)?0:Math.max(0,...arrivals.filter(d=>d.materialId===m.id).map(d=>d.arrival));});
      const rows=[],done={},state=Object.fromEntries(resolved.map(c=>[c.id,{end:0,previous:c.initialHook||c.position}]));
      const dispatcher=p.assumptions.truckMode?createTruckDispatcher(p):null;
      plan.truckTrips=[];
      const pending=genes.slice();let guard=0;
      // The sequence is floor 1 → 2 → 3; within a floor, exported vertical panels
      // precede Structural Framing, which precedes slab/other horizontal pieces.
      // This is a conservative planning-stage barrier, not a certified structural support dependency.
      const phaseKey=l=>p.phase300||p.assumptions.enforceAssemblySequence===false?0:10*floorOfZ(l.destination.z)+Math.max(0,Math.min(2,l.constructionStage??2));
      const phaseById=Object.fromEntries(p.lifts.map(l=>[l.id,phaseKey(l)]));
      const phases=[...new Set(genes.map(g=>phaseKey(g.lift)))].sort((a,b)=>a-b);
      let phasePointer=0,lowerPhaseFinish=0;
      while(pending.length&&guard++<lN+phases.length+2){
        const activePhase=phases[phasePointer];
        const inPhase=pending.filter(g=>phaseKey(g.lift)===activePhase);
        if(!inPhase.length){
          lowerPhaseFinish=Math.max(lowerPhaseFinish,...rows.filter(r=>phaseById[r.liftId]===activePhase).map(r=>r.end));
          phasePointer++;
          continue;
        }
        const ready=inPhase.filter(g=>g.lift.predecessors.every(id=>done[id])&&(!p.phase300||GCPhase300.floorReady(p,g.lift,done)));
        if(!ready.length)break;
        ready.sort((a,b)=>a.priority-b.priority||a.lift.id.localeCompare(b.lift.id));const g=ready[0];pending.splice(pending.indexOf(g),1);
        const l=g.lift,c=resolved[g.craneIndex],t=p.trailers[g.trailerIndex],s=state[c.id];
        const predEnd=l.predecessors.reduce((m,id)=>Math.max(m,p.phase300?GCPhase300.dependencyTime(p,l,id,done[id]):done[id].end),0);
        if(p.phase300)lowerPhaseFinish=GCPhase300.floorTime(p,l,done);
        let start=Math.max(s.end,l.release,available[l.materialId]||0,predEnd,lowerPhaseFinish);
        let picked=collisionAwareRow(p,l,c,t,s.previous,start,resolved,rows),row=picked.row;
        let sharedDelay330=0;const earliest=start;let shifted=true,iterations=0;
        while(shifted&&iterations++<rows.length*3+50){
          shifted=false;let next=start,sharedEnd=start,outageEnd=start,crewEnd=start;
          picked=collisionAwareRow(p,l,c,t,s.previous,start,resolved,rows);row=picked.row;
          if(picked.conflicts.length){
            const ends=picked.conflicts.map(r=>r.otherActiveUntil).filter(x=>Number.isFinite(x)&&x>start+EPS);
            if(ends.length)sharedEnd=Math.max(sharedEnd,...ends.map(x=>x+p.scenario.planningBuffer));
          }
          outages(p,c.id).forEach(o=>{if(overlap(row,o))outageEnd=Math.max(outageEnd,o.end);});
          rows.forEach(r=>{if(sharedConflict(row,r)&&overlap(row,r,p.scenario.planningBuffer))sharedEnd=Math.max(sharedEnd,r.end+p.scenario.planningBuffer);});
          if(maxResourceUsage(rows,row.start,row.end,row.crewDemand)>p.resources.riggingCrews+EPS){const ends=rows.filter(r=>overlap(row,r)).map(r=>r.end).filter(x=>x>start+EPS);if(ends.length)crewEnd=Math.max(crewEnd,Math.min(...ends));}
          next=Math.max(outageEnd,sharedEnd,crewEnd);
          if(next>start+EPS){const delay=next-start;if(next===outageEnd)plan.meta.outageWaitMinutes+=delay;else if(next===sharedEnd){plan.meta.sharedZoneWaitMinutes+=delay;sharedDelay330+=delay;}else plan.meta.crewWaitMinutes+=delay;start=next;row.start=start;row.end=start+row.duration;shifted=true;}
        }
        let truckBooking=null;
        if(dispatcher&&t&&!(l.route300==='stock'&&l.operation300==='install')){
          truckBooking=dispatcher.schedule(l,t,row,start);
          if(truckBooking.trip.arrival>start+EPS){
            start=truckBooking.trip.arrival;row.start=start;row.end=start+row.duration;
            let loop=0,updated=true;
            while(updated&&loop++<rows.length*3+50){updated=false;let n=start;
              picked=collisionAwareRow(p,l,c,t,s.previous,start,resolved,rows);row=picked.row;
              let clear=start;
              for(const conflict of picked.conflicts)if(conflict.otherActiveUntil>start+EPS)clear=Math.max(clear,conflict.otherActiveUntil+p.scenario.planningBuffer);
              n=Math.max(n,clear);
              outages(p,c.id).forEach(o=>{if(overlap(row,o))n=Math.max(n,o.end)});
              rows.forEach(r=>{if(sharedConflict(row,r)&&overlap(row,r,p.scenario.planningBuffer))n=Math.max(n,r.end+p.scenario.planningBuffer)});
              if(maxResourceUsage(rows,row.start,row.end,row.crewDemand)>p.resources.riggingCrews+EPS){let ends=rows.filter(r=>overlap(row,r)).map(r=>r.end).filter(x=>x>start+EPS);if(ends.length)n=Math.max(n,Math.min(...ends))}
              if(n>start+EPS){if(n===clear){sharedDelay330+=n-start;plan.meta.sharedZoneWaitMinutes+=n-start;}start=n;row.start=start;row.end=start+row.duration;updated=true;}
            }
          }
          // The truck departs only after the final alternative-slew motion is
          // selected; otherwise pickupDone and crane duration could disagree.
          picked=collisionAwareRow(p,l,c,t,s.previous,start,resolved,rows);
          row=picked.row;
          dispatcher.commit(truckBooking,row);
        }else{
          picked=collisionAwareRow(p,l,c,t,s.previous,start,resolved,rows);
          row=picked.row;
        }
        if(picked.conflicts.length)plan.meta.unresolvedRopeScreenings=(plan.meta.unresolvedRopeScreenings||0)+picked.conflicts.length;
        plan.meta.totalScheduleWaitMinutes+=Math.max(0,start-earliest);
        rows.push(row);done[l.id]=row;s.end=row.end;s.previous=row.parkedHook;plan.assignments.push({liftId:l.id,craneId:c.id,trailerId:t.id,start,sharedDelay330,turnChoices:row.turnChoices});
      }
      if(dispatcher){plan.truckTrips=dispatcher.trips;plan.truckRoad=dispatcher.road;plan.meta.truckSiteClearTime=dispatcher.trips.reduce((m,t)=>Math.max(m,t.exit),0)}
      return plan;
    }
    function evaluate(plan) {const result=evaluatePlan(p,plan,{normalized:true,trustedNormalized:true});return {objectives:result.objectiveValues,violation:result.violation,feasible:result.feasible,plan,result,evaluation:result};}
    function baselineVector() {
      const v=Array(dimensions).fill(0.25);let k=0;
      p.cranes.forEach(c=>{v[k++]=(Math.max(0,p.models.findIndex(m=>m.id===c.modelId))+0.5)/p.models.length;v[k++]=(Math.max(0,p.sites.findIndex(s=>s.id===c.siteId))+0.5)/Math.max(1,p.sites.length);});
      const cs=resolveCranes(p,{}),workload=Array(cN).fill(0);
      p.lifts.forEach((l,i)=>{
        const candidates=[];cs.forEach((c,ci)=>p.trailers.forEach((t,ti)=>{if(l.allowedPickupIds300&&!l.allowedPickupIds300.includes(t.id))return;const rp=dist(c.position,t),rd=dist(c.position,l.destination),cp=capacityAtRadius(c.model,rp,p.assumptions.capacityFactor),cd=capacityAtRadius(c.model,rd,p.assumptions.capacityFactor);if(cp!==null&&cd!==null&&Math.min(cp,cd)+EPS>=l.weight)candidates.push({ci,ti,d:movementTime(c,t,l.destination,p.assumptions)});}));
        candidates.sort((a,b)=>(a.d+workload[a.ci])-(b.d+workload[b.ci]));const best=candidates[0]||{ci:i%cN,ti:0,d:1};workload[best.ci]+=best.d+p.assumptions.setupMinutes;v[k++]=(best.ci+0.5)/cN;const allowed=p.trailers.map((t,i)=>({t,i})).filter(({t})=>!l.allowedPickupIds300||l.allowedPickupIds300.includes(t.id));v[k++]=(Math.max(0,allowed.findIndex(x=>x.i===best.ti))+.5)/Math.max(1,allowed.length);v[k++]=i/lN;
      });
      if(!staticProcurement)p.materials.forEach(()=>{v[k++]=0;v[k++]=0.25;});return v;
    }
    return {dimensions,dimension:dimensions,objectiveCount:3,objectiveNames:['cost','time','carbon'],objectiveUnits:['THB','min','kgCO2e'],bounds:Array.from({length:dimensions},()=>[0,1]),problem:p,decode,evaluate,baselineVector,seedVector:baselineVector(),description:'Mixed-discrete random-key decoder with one-way site-truck routing, gate headway, finite reusable fleet, dock occupancy, fuel/carbon and crane pickup-after-truck-arrival constraints.'};
  }

  function evaluateScenarios(problem,plan,scenarios) {
    return scenarios.map(s=>{const p=normalizeProblem(problem);p.scenario=Object.assign({},p.scenario,s);return {name:s.name||'Scenario',result:evaluatePlan(p,plan,{normalized:true})};});
  }
  function importProblem(json) {
    let raw;try{raw=typeof json==='string'?JSON.parse(json):json;}catch(e){return {ok:false,errors:[{path:'',message:'Invalid JSON: '+e.message}]};}
    const v=validateProblem(raw);return v.valid?{ok:true,problem:normalizeProblem(raw),errors:[]}:{ok:false,errors:v.errors};
  }
  return {version:'3.3.5',baselineVersion:'1.7.0',craneStateAt,segmentDistanceXY,headingAtFlight,rowCraneState,counterJib280,mastRadius280,loadChartCoverage,installReachTable,pointOnFlight,obstacleTop,parkJib,jibHeightAt:craneVisualHeight,makeDefaultProblem,normalizeProblem,validateProblem,importProblem,evaluatePlan,createOptimizationProblem,makeOptimizationProblem:createOptimizationProblem,evaluateScenarios,capacityAtRadius,movementTime,effectiveHoistSpeed,sweptBox,boxesOverlap,sharedConflict,resolveCranes,buildZones,sourceData:SOURCE,truckRoadDefinition,roadLeg,limitations:LIMITATIONS,defaultAssumptions:DEFAULT_ASSUMPTIONS,floorOfZ,FLOOR_Z_BREAKS};
});


