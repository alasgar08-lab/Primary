// @ts-nocheck — verbatim port of III-GCrane v3.3.5 src/js/03-solvers17.js (dependency-free MOEA library).
// Only the UMD wrapper was replaced by an ES export; algorithm code is unchanged so results match GCrane,
// except that the initial population may take extra seed vectors (problem.seedVectors) after the anchor.
/* GenCrane multiobjective optimizer, dependency-free UMD, all objectives minimized.
 * Educational/research baseline implementations, not a certified optimizer.
 * Every attempted candidate consumes exactly one common evaluator call, including
 * initialization and memetic local search. No surrogate/fabricated scores.
 */
const factory = function () {
  'use strict';
  const EPS = 1e-9;
  const VERSION = '1.0.0';
  const ALGORITHMS = Object.freeze([
    {id:'nsga2', name:'NSGA-II', description:'Fast nondominated sorting, crowding-distance elitist survival, binary tournament, bounded SBX and polynomial mutation.', simplifications:'Real-valued random-key encoding is decoded by the common problem adapter; no domain-specific genetic operators.'},
    {id:'memetic', name:'Memetic NSGA-II', description:'NSGA-II with budget-charged coordinate/swap local search on a subset of offspring.', simplifications:'A declared custom memetic variant, not a reproduction of one specific paper. Two neighborhood trials per selected child by default; accepts feasibility/Pareto improvements or normalized scalar improvements among incomparable feasible solutions.'},
    {id:'nsga3', name:'NSGA-III', description:'Nondominated sorting with Das–Dennis reference directions, extreme-point hyperplane normalization and least-occupied-niche survival.', simplifications:'Static reference directions with persistent ideal/extreme points; singular/invalid hyperplanes fall back to current objective ranges. Random mating with feasibility preference, no adaptive reference-point extension.'},
    {id:'moead', name:'MOEA/D', description:'Reference-weight decomposition, neighborhood mating and normalized Tchebycheff replacement.', simplifications:'SBX/polynomial variation, dynamic observed feasible objective ranges, at most two neighborhood replacements per child by default. This is a constrained normalized-Tchebycheff variant, not an exact original-paper reproduction.'},
    {id:'mopso', name:'MOPSO', description:'Particle velocities, personal bests and Pareto-archive social guides selected from sparse objective-grid cells.', simplifications:'A bounded continuous MOPSO variant with reflected/clamped velocities and polynomial turbulence. Bounded crowding-truncated guide archive; returned nondominated archive retains all distinct observed objective vectors.'}
  ]);
  const SINGLE_OBJECTIVE_METHOD = Object.freeze({id:'single-ga',name:'Single-objective GA',description:'Feasibility-first elitist real-coded genetic algorithm with binary tournament, SBX and polynomial mutation.',simplifications:'An explicit single-objective baseline, not an NSGA-III or other multiobjective algorithm. Exactly one selected objective drives selection; all original objective values remain in the evaluation result.'});
  const aliases = {'single-ga':'single-ga','ga':'single-ga','nsga-ii':'nsga2','nsga ii':'nsga2','nsga2':'nsga2','memetic nsga-ii':'memetic','memetic-nsga2':'memetic','memetic-nsga-ii':'memetic','memetic':'memetic','nsga-iii':'nsga3','nsga iii':'nsga3','nsga3':'nsga3','moea/d':'moead','moea-d':'moead','moead':'moead','mopso':'mopso'};
  const clamp = (x, lo=0, hi=1) => Math.max(lo, Math.min(hi, x));
  const now = () => typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now();
  function createRng(seed=1) {
    const str = String(seed); let h=2166136261;
    for (let i=0;i<str.length;i++) h=Math.imul(h^str.charCodeAt(i),16777619);
    let a=h>>>0;
    const rng = function () { a=(a+0x6D2B79F5)>>>0; let t=a; t=Math.imul(t^(t>>>15),t|1); t^=t+Math.imul(t^(t>>>7),t|61); return ((t^(t>>>14))>>>0)/4294967296; };
    rng.int = n => Math.floor(rng()*n);
    rng.pick = xs => xs[rng.int(xs.length)];
    return rng;
  }
  function shuffled(xs,rng) { const a=xs.slice(); for(let i=a.length-1;i>0;i--){const j=rng.int(i+1);[a[i],a[j]]=[a[j],a[i]];}return a; }
  function constraintCompare(a,b) {
    const av=a.violation||0,bv=b.violation||0,af=av<=EPS,bf=bv<=EPS;
    if(af!==bf)return af?-1:1;
    if(!af && Math.abs(av-bv)>EPS)return av<bv?-1:1;
    return 0;
  }
  function dominates(a,b) {
    const cv=constraintCompare(a,b); if(cv)return cv<0;
    // Deb's feasibility rule: equally infeasible points remain incomparable.
    if((a.violation||0)>EPS)return false;
    let strict=false;
    for(let i=0;i<a.objectives.length;i++) {if(a.objectives[i]>b.objectives[i]+EPS)return false;if(a.objectives[i]<b.objectives[i]-EPS)strict=true;}
    return strict;
  }
  function nondominatedSort(population) {
    const dominated=population.map(()=>[]), counts=population.map(()=>0), fronts=[[]];
    for(let i=0;i<population.length;i++)for(let j=i+1;j<population.length;j++){
      if(dominates(population[i],population[j])){dominated[i].push(j);counts[j]++;}
      else if(dominates(population[j],population[i])){dominated[j].push(i);counts[i]++;}
    }
    for(let i=0;i<population.length;i++)if(counts[i]===0){population[i].rank=0;fronts[0].push(i);}
    for(let r=0;r<fronts.length&&fronts[r].length;r++){
      const next=[]; for(const i of fronts[r])for(const j of dominated[i])if(--counts[j]===0){population[j].rank=r+1;next.push(j);}
      if(next.length)fronts.push(next);
    }
    return fronts.filter(f=>f.length).map(f=>f.map(i=>population[i]));
  }
  function crowdingDistance(front) {
    for(const p of front)p.crowding=0;
    if(front.length<=2){for(const p of front)p.crowding=Infinity;return front;}
    const m=front[0].objectives.length;
    for(let j=0;j<m;j++){
      const sorted=front.slice().sort((a,b)=>a.objectives[j]-b.objectives[j]||a.id-b.id);
      const range=sorted[sorted.length-1].objectives[j]-sorted[0].objectives[j];
      if(range<=EPS)continue;
      sorted[0].crowding=Infinity;sorted[sorted.length-1].crowding=Infinity;
      for(let i=1;i<sorted.length-1;i++)sorted[i].crowding+=(sorted[i+1].objectives[j]-sorted[i-1].objectives[j])/range;
    }
    return front;
  }
  function nsga2Survival(population,size) {
    const selected=[];
    for(const front of nondominatedSort(population)){
      crowdingDistance(front);
      if(selected.length+front.length<=size)selected.push(...front);
      else{selected.push(...front.slice().sort((a,b)=>b.crowding-a.crowding||a.id-b.id).slice(0,size-selected.length));break;}
    }
    return selected;
  }
  function tournament(pop,rng) {
    const a=rng.pick(pop),b=rng.pick(pop);
    if(a.rank!==b.rank)return a.rank<b.rank?a:b;
    if(a.crowding!==b.crowding)return a.crowding>b.crowding?a:b;
    return rng()<0.5?a:b;
  }
  function polynomialMutation(vector,rng,probability=1/vector.length,eta=20) {
    return vector.map(y=>{
      if(rng()>probability)return y;
      const u=rng(),power=1/(eta+1);let delta;
      if(u<=0.5)delta=Math.pow(2*u+(1-2*u)*Math.pow(1-y,eta+1),power)-1;
      else delta=1-Math.pow(2*(1-u)+2*(u-0.5)*Math.pow(y,eta+1),power);
      return clamp(y+delta);
    });
  }
  function sbx(a,b,rng,eta=15,probability=0.9) {
    if(rng()>probability)return [a.slice(),b.slice()];
    const x=a.slice(),y=b.slice();
    for(let j=0;j<a.length;j++){
      if(rng()>0.5||Math.abs(a[j]-b[j])<1e-14)continue;
      const lo=Math.min(a[j],b[j]),hi=Math.max(a[j],b[j]),u=rng();
      let beta=1+2*lo/(hi-lo),alpha=2-Math.pow(beta,-(eta+1));
      let q=u<=1/alpha?Math.pow(u*alpha,1/(eta+1)):Math.pow(1/(2-u*alpha),1/(eta+1));
      const c1=clamp(0.5*((lo+hi)-q*(hi-lo)));
      beta=1+2*(1-hi)/(hi-lo);alpha=2-Math.pow(beta,-(eta+1));
      q=u<=1/alpha?Math.pow(u*alpha,1/(eta+1)):Math.pow(1/(2-u*alpha),1/(eta+1));
      const c2=clamp(0.5*((lo+hi)+q*(hi-lo)));
      if(rng()<0.5){x[j]=c2;y[j]=c1;}else{x[j]=c1;y[j]=c2;}
    }
    return [x,y];
  }
  function variation(a,b,ctx) { return sbx(a.vector,b.vector,ctx.rng,ctx.config.crossoverEta,ctx.config.crossoverProbability).map(v=>polynomialMutation(v,ctx.rng,ctx.config.mutationProbability,ctx.config.mutationEta)); }
  function objectiveBounds(points,m) {
    const lo=Array(m).fill(Infinity),hi=Array(m).fill(-Infinity);
    for(const p of points)for(let j=0;j<m;j++){lo[j]=Math.min(lo[j],p.objectives[j]);hi[j]=Math.max(hi[j],p.objectives[j]);}
    return {lo,hi};
  }
  function generateReferenceDirections(m,count) {
    if(m===1)return [[1]];
    if(!Number.isInteger(m)||m<1||m>10)throw new Error('Reference directions require 1–10 objectives.');
    function combination(n,k){let x=1;for(let i=1;i<=k;i++)x=x*(n-k+i)/i;return x;}
    let h=1;while(combination(h+m-1,m-1)<count)h++;
    const dirs=[];
    function visit(prefix,left,remaining){if(remaining===1){dirs.push([...prefix,left/h]);return;}for(let x=0;x<=left;x++)visit([...prefix,x/h],left-x,remaining-1);}
    visit([],h,m);return dirs;
  }
  function exactDirections(m,count) {
    if(m===1)return Array.from({length:count},()=>[1]);
    const dirs=generateReferenceDirections(m,count);
    if(dirs.length<=count)return dirs;
    const selected=[],remaining=new Set(dirs.map((_,i)=>i));
    // Greedy max-min Euclidean subset preserves spread, deterministic.
    for(let j=0;j<m&&selected.length<count;j++) {const i=dirs.findIndex(d=>d[j]===1);if(i>=0&&remaining.has(i)){selected.push(i);remaining.delete(i);}}
    while(selected.length<count){let best=-1,dist=-1;for(const i of remaining){const d=Math.min(...selected.map(k=>dirs[i].reduce((s,v,j)=>s+(v-dirs[k][j])**2,0)));if(d>dist){best=i;dist=d;}}selected.push(best);remaining.delete(best);}
    return selected.map(i=>dirs[i]);
  }
  function linearSolve(matrix,b) {
    const n=b.length,a=matrix.map((r,i)=>[...r,b[i]]);
    for(let j=0;j<n;j++){
      let p=j;for(let i=j+1;i<n;i++)if(Math.abs(a[i][j])>Math.abs(a[p][j]))p=i;
      if(Math.abs(a[p][j])<1e-12)return null;[a[j],a[p]]=[a[p],a[j]];
      const div=a[j][j];for(let k=j;k<=n;k++)a[j][k]/=div;
      for(let i=0;i<n;i++)if(i!==j){const x=a[i][j];for(let k=j;k<=n;k++)a[i][k]-=x*a[j][k];}
    }
    return a.map(row=>row[n]);
  }
  function normalizeNSGA3(points,state={}) {
    const feasible=points.filter(p=>(p.violation||0)<=EPS);
    if(feasible.length&&!state.hasFeasible){delete state.ideal;delete state.worst;delete state.extremes;state.hasFeasible=true;}
    const normalizers=feasible.length?feasible:points;
    const m=points[0].objectives.length,current=objectiveBounds(normalizers,m);
    // The ideal and extreme points are carried across generations: a discarded
    // ideal-contributing point must not make normalization regress.
    const lo=current.lo.map((v,j)=>Math.min(v,state.ideal?.[j]??Infinity));
    const worst=current.hi.map((v,j)=>Math.max(v,state.worst?.[j]??-Infinity));
    const candidates=[...normalizers.map(p=>p.objectives),...(state.extremes||[])];
    const shiftedCandidates=candidates.map(p=>p.map((v,j)=>v-lo[j]));
    const extremes=[];
    for(let j=0;j<m;j++){
      let best=0,score=Infinity;
      for(let i=0;i<candidates.length;i++){const asf=Math.max(...shiftedCandidates[i].map((v,k)=>v/(k===j?1:1e-6)));if(asf<score){score=asf;best=i;}}
      extremes.push(candidates[best].slice());
    }
    const matrix=extremes.map(p=>p.map((v,j)=>v-lo[j]));
    const solution=linearSolve(matrix,Array(m).fill(1));
    let intercepts=solution&&solution.map(v=>1/v);
    const residual=solution?Math.max(...matrix.map(row=>Math.abs(row.reduce((sum,v,j)=>sum+v*solution[j],0)-1))):Infinity;
    const fallback=!intercepts||residual>1e-6||intercepts.some((v,j)=>!Number.isFinite(v)||v<=EPS||v+lo[j]>worst[j]+EPS);
    if(fallback)intercepts=current.hi.map((v,j)=>Math.max(EPS,v-lo[j]));
    state.ideal=lo;state.worst=worst;state.extremes=extremes;
    return {vectors:points.map(p=>p.objectives.map((x,j)=>(x-lo[j])/Math.max(EPS,intercepts[j]))),fallback,ideal:lo,intercepts};
  }
  function associate(vector,directions) {
    let index=0,distance=Infinity;
    for(let i=0;i<directions.length;i++){
      const d=directions[i],norm=d.reduce((s,v)=>s+v*v,0),projection=vector.reduce((s,v,j)=>s+v*d[j],0)/norm;
      const dist=Math.sqrt(vector.reduce((s,v,j)=>s+(v-projection*d[j])**2,0));
      if(dist<distance){distance=dist;index=i;}
    }
    return {index,distance};
  }
  function nsga3Survival(population,size,directions,rng,diagnostics={},normalizationState={}) {
    const fronts=nondominatedSort(population),selected=[];let last=[];
    for(const f of fronts){if(selected.length+f.length<=size)selected.push(...f);else{last=f;break;}}
    const combined=[...selected,...last],normalized=normalizeNSGA3(combined,normalizationState);
    if(selected.length===size||!last.length)return selected;
    if(normalized.fallback)diagnostics.normalizationFallbacks=(diagnostics.normalizationFallbacks||0)+1;
    const associations=normalized.vectors.map(v=>associate(v,directions)),counts=directions.map(()=>0),buckets=directions.map(()=>[]);
    for(let i=0;i<selected.length;i++)counts[associations[i].index]++;
    for(let i=selected.length;i<combined.length;i++)buckets[associations[i].index].push({point:combined[i],distance:associations[i].distance});
    while(selected.length<size){
      const available=buckets.map((b,i)=>b.length?i:-1).filter(i=>i>=0);if(!available.length)break;
      const min=Math.min(...available.map(i=>counts[i])),j=rng.pick(available.filter(i=>counts[i]===min));
      const bucket=buckets[j];let k;
      if(counts[j]===0){k=0;for(let i=1;i<bucket.length;i++)if(bucket[i].distance<bucket[k].distance)k=i;}
      else k=rng.int(bucket.length);
      selected.push(bucket.splice(k,1)[0].point);counts[j]++;
    }
    return selected;
  }
  function sameObjectives(a,b) {return Math.abs(a.violation-b.violation)<=EPS&&a.objectives.every((v,j)=>Math.abs(v-b.objectives[j])<=EPS);}
  function updateArchive(archive,p) {
    if(archive.some(q=>dominates(q,p)||sameObjectives(q,p)))return archive;
    return [...archive.filter(q=>!dominates(p,q)),p];
  }
  function publicPoint(p) {return {id:p.id,vector:p.vector.slice(),decoded:p.decoded,objectives:p.objectives.slice(),violation:p.violation,feasible:p.feasible,result:p.result};}
  function integer(value,def,lo,hi,label) {const n=value===undefined?def:Number(value);if(!Number.isInteger(n)||n<lo||n>hi)throw new Error(`${label} must be an integer from ${lo} to ${hi}.`);return n;}
  async function runAlgorithm(options={}) {
    const algorithm=aliases[String(options.algorithm||'nsga2').toLowerCase()];
    if(!algorithm)throw new Error('Unknown algorithm: '+options.algorithm);
    const problem=options.problem;
    if(!problem||typeof problem.evaluate!=='function')throw new Error('problem.evaluate(decoded) is required.');
    const dimensions=integer(problem.dimensions,undefined,1,20000,'problem.dimensions');
    const budget=integer(options.budget,2000,1,1000000,'budget');
    const requestedPopulation=integer(options.populationSize,48,2,500,'populationSize');
    const populationSize=Math.min(requestedPopulation,budget);
    const m=integer(problem.objectiveCount??(typeof problem.objectives==='number'?problem.objectives:undefined),3,1,10,'objectiveCount');
    if(m===1&&algorithm!=='single-ga')throw new Error('Multiobjective algorithms require at least two objectives. Use runSingleObjective for the explicitly labeled single-objective GA baseline.');
    if(algorithm==='single-ga'&&m!==1)throw new Error('single-ga requires one selected objective; use runSingleObjective.');
    const supplied=options.parameters||{};
    const numeric=(key,def,lo,hi)=>{const v=supplied[key]===undefined?def:Number(supplied[key]);if(!Number.isFinite(v)||v<lo||v>hi)throw new Error(`${key} must be between ${lo} and ${hi}.`);return v;};
    const config={budget,populationSize,requestedPopulation,dimensions,objectiveCount:m,
      crossoverProbability:numeric('crossoverProbability',0.9,0,1),crossoverEta:numeric('crossoverEta',15,1,1000),mutationEta:numeric('mutationEta',20,1,1000),mutationProbability:numeric('mutationProbability',1/dimensions,0,1),
      localFraction:numeric('localFraction',0.2,0,1),localSteps:integer(supplied.localSteps,2,0,20,'localSteps'),
      neighborhoodSize:Math.min(populationSize,integer(supplied.neighborhoodSize,Math.min(20,Math.max(2,Math.floor(populationSize/3))),1,500,'neighborhoodSize')),
      neighborhoodProbability:numeric('neighborhoodProbability',0.9,0,1),maxReplacements:integer(supplied.maxReplacements,2,1,500,'maxReplacements'),
      archiveSize:integer(supplied.archiveSize,Math.max(50,populationSize*2),2,5000,'archiveSize'),gridBins:integer(supplied.gridBins,10,2,100,'gridBins'),inertia:numeric('inertia',0.4,0,1.2),cognitive:numeric('cognitive',1.5,0,4),social:numeric('social',1.5,0,4),velocityLimit:numeric('velocityLimit',0.2,0.001,1),
      yieldEvery:integer(options.yieldEvery,32,1,100000,'yieldEvery'),historyEvery:integer(options.historyEvery,Math.max(1,Math.floor(budget/100)),1,1000000,'historyEvery'),recordVectors:options.recordVectors!==false,maxGenerations:options.maxGenerations==null?Number.MAX_SAFE_INTEGER:integer(options.maxGenerations,30,1,100000,'maxGenerations')};
    const seed=options.seed??1,rng=createRng(seed),started=now(),history=[],rawLog=[],diagnostics={};
    let evaluations=0,generation=0,archive=[],cancelled=false,feasibleEvaluations=0,lastYield=0,lastHistory=0;
    const checkCancel=()=>{if(options.signal?.aborted||options.shouldCancel?.()){cancelled=true;return true;}return false;};
    function snapshot(){return {evaluations,generation,elapsedMs:now()-started,archiveSize:archive.length,feasibleArchiveSize:archive.filter(p=>p.feasible).length,feasibleEvaluations,bestViolation:archive.length?Math.min(...archive.map(p=>p.violation)):null,ideal:archive.length?objectiveBounds(archive,m).lo:null};}
    function emit(force=false){if(force||evaluations-lastHistory>=config.historyEvery){const s=snapshot();if(!history.length||history[history.length-1].evaluations!==evaluations)history.push(s);lastHistory=evaluations;if(options.onArchiveCheckpoint)options.onArchiveCheckpoint({evaluations,generation,front:archive.filter(p=>p.feasible).map(p=>p.objectives.slice())});if(options.onProgress)options.onProgress({...s,budget,algorithm,...(options.includeProgressArchive?{archive:archive.map(publicPoint)}:{})});}}
    async function evaluate(vector,phase){
      if(evaluations>=budget||checkCancel())return null;
      if(evaluations-lastYield>=config.yieldEvery){await new Promise(resolve=>setTimeout(resolve,0));lastYield=evaluations;if(checkCancel())return null;}
      const clean=vector.map(v=>clamp(v));
      if(clean.length!==dimensions||clean.some(v=>!Number.isFinite(v)))throw new Error('Invalid decision vector.');
      const decoded=problem.decode?await problem.decode(clean.slice()):clean.slice();
      // Count actual common evaluator invocations, even if the evaluator rejects.
      evaluations++;
      let result;try{result=await problem.evaluate(decoded);}catch(error){throw new Error(`Evaluator failed at evaluation ${evaluations}: ${error.message}`,{cause:error});}
      const objectives=Array.isArray(result?.objectives)?result.objectives.slice():result?.objectives&&['cost','time','carbon'].map(k=>result.objectives[k]);
      if(!objectives||objectives.length!==m||objectives.some(v=>typeof v!=='number'||!Number.isFinite(v)))throw new Error(`Evaluator must return ${m} finite objective values (evaluation ${evaluations}).`);
      const violation=Number(result.violation??result.constraintViolation??(result.feasible===false?NaN:0));
      if(!Number.isFinite(violation)||violation<0)throw new Error('Evaluator must return a nonnegative normalized violation; infeasible outputs require an explicit violation.');
      const feasible=violation<=EPS;
      if(result.feasible!==undefined&&Boolean(result.feasible)!==feasible)throw new Error('Evaluator feasible flag is inconsistent with normalized violation.');
      const p={id:evaluations,vector:clean,decoded,objectives,violation,feasible,result};
      if(feasible)feasibleEvaluations++;
      archive=updateArchive(archive,p);
      const log={evaluation:evaluations,generation,phase,objectives:objectives.slice(),violation,feasible,elapsedMs:now()-started};if(config.recordVectors)log.vector=clean.slice();if(Array.isArray(result.allObjectives))log.allObjectives=result.allObjectives.slice();rawLog.push(log);emit();
      return p;
    }
    const ctx={rng,config,evaluate,canEvaluate:()=>evaluations<budget&&!checkCancel(),setGeneration:g=>generation=g,diagnostics,getArchive:()=>archive};
    let population=[];
    if(problem.seedVector!==undefined&&(!Array.isArray(problem.seedVector)||problem.seedVector.length!==dimensions||problem.seedVector.some(v=>!Number.isFinite(v)||v<0||v>1)))throw new Error('problem.seedVector must contain dimensions values in [0,1].');
    const extraSeeds=(problem.seedVectors||[]).filter(s=>Array.isArray(s)&&s.length===dimensions&&s.every(x=>Number.isFinite(x)&&x>=0&&x<=1));
    for(let i=0;i<populationSize&&ctx.canEvaluate();i++){let v=Array.from({length:dimensions},()=>rng());if(i===0&&problem.seedVector)v=problem.seedVector.slice();else if(i-(problem.seedVector?1:0)<extraSeeds.length)v=extraSeeds[i-(problem.seedVector?1:0)].slice();const p=await evaluate(v,i===0&&problem.seedVector?'initialization-anchor':'initialization');if(p)population.push(p);}
    diagnostics.anchorEvaluations=problem.seedVector&&population.length?1:0;
    diagnostics.initializationEvaluations=population.length;
    if(population.length&&ctx.canEvaluate()){
      if(algorithm==='moead')population=await runMOEAD(population,ctx);
      else if(algorithm==='mopso')population=await runMOPSO(population,ctx);
      else population=await runNSGA(population,ctx,algorithm);
    }
    checkCancel();emit(true);
    const metadata=algorithm==='single-ga'?SINGLE_OBJECTIVE_METHOD:ALGORITHMS.find(a=>a.id===algorithm);
    return {version:VERSION,algorithm,name:metadata.name,seed,evaluations,generations:generation,elapsedMs:now()-started,cancelled,termination:cancelled?'cancelled':evaluations>=budget?'evaluation-budget':'generation-limit',archive:archive.map(publicPoint),population:population.map(publicPoint),history,rawLog,config,diagnostics,method:metadata,feasibleEvaluations};
  }
  async function runNSGA(pop,ctx,algorithm){
    const {rng,config}=ctx,size=pop.length,dirs=algorithm==='nsga3'?generateReferenceDirections(config.objectiveCount,size):null;
    if(dirs)ctx.diagnostics.referenceDirectionCount=dirs.length;
    pop=nsga2Survival(pop,size);let generation=0,localEvaluations=0;const normalizationState={};
    while(ctx.canEvaluate()&&generation<ctx.config.maxGenerations){
      ctx.setGeneration(++generation);const children=[];
      while(children.length<size&&ctx.canEvaluate()){
        const mate=()=>{if(algorithm!=='nsga3')return tournament(pop,rng);const a=rng.pick(pop),b=rng.pick(pop),cv=constraintCompare(a,b);return cv<0?a:cv>0?b:(rng()<0.5?a:b);};
        const [x,y]=variation(mate(),mate(),ctx);
        for(const v of [x,y])if(children.length<size&&ctx.canEvaluate()){const p=await ctx.evaluate(v,'offspring');if(p)children.push(p);}
      }
      if(algorithm==='memetic'&&children.length&&ctx.canEvaluate()){
        const bounds=objectiveBounds([...pop,...children],config.objectiveCount);
        const chosen=shuffled(children.map((_,i)=>i),rng).slice(0,Math.ceil(children.length*config.localFraction));
        for(const index of chosen){
          const weights=Array.from({length:config.objectiveCount},()=>rng()+0.01);const total=weights.reduce((a,b)=>a+b,0);for(let j=0;j<weights.length;j++)weights[j]/=total;
          for(let step=0;step<config.localSteps&&ctx.canEvaluate();step++){
            const current=children[index],v=current.vector.slice();
            if(v.length>1&&rng()<0.3){const a=rng.int(v.length),b=rng.int(v.length);[v[a],v[b]]=[v[b],v[a]];}
            else{const j=rng.int(v.length);v[j]=clamp(v[j]+(rng()*2-1)*0.12/(step+1));}
            const candidate=await ctx.evaluate(v,'local-search');if(!candidate)break;localEvaluations++;
            const scalar=p=>p.objectives.reduce((sum,x,j)=>sum+weights[j]*(x-bounds.lo[j])/Math.max(EPS,bounds.hi[j]-bounds.lo[j]),0);
            if(dominates(candidate,current)||(!dominates(current,candidate)&&candidate.feasible&&current.feasible&&scalar(candidate)<scalar(current)))children[index]=candidate;
          }
        }
      }
      if(!children.length)break;
      pop=algorithm==='nsga3'?nsga3Survival([...pop,...children],size,dirs,rng,ctx.diagnostics,normalizationState):nsga2Survival([...pop,...children],size);
    }
    if(algorithm==='memetic')ctx.diagnostics.localSearchEvaluations=localEvaluations;
    return pop;
  }
  async function runMOEAD(pop,ctx){
    const {rng,config}=ctx,n=pop.length,m=config.objectiveCount,weights=exactDirections(m,n);
    const neighbors=weights.map((w,i)=>weights.map((v,j)=>({j,d:w.reduce((s,x,k)=>s+(x-v[k])**2,0)})).sort((a,b)=>a.d-b.d||a.j-b.j).slice(0,config.neighborhoodSize).map(o=>o.j));
    const all=pop.map((_,i)=>i);let generation=0,replacements=0,hasFeasible=pop.some(p=>p.feasible);
    let bounds=objectiveBounds(hasFeasible?pop.filter(p=>p.feasible):pop,m);
    const scalar=(p,w)=>Math.max(...p.objectives.map((v,j)=>Math.max(1e-6,w[j])*Math.abs(v-bounds.lo[j])/Math.max(EPS,bounds.hi[j]-bounds.lo[j])));
    while(ctx.canEvaluate()&&generation<ctx.config.maxGenerations){
      ctx.setGeneration(++generation);
      for(const i of shuffled(all,rng)){
        if(!ctx.canEvaluate())break;
        const pool=rng()<config.neighborhoodProbability?neighbors[i]:all;
        const a=rng.pick(pool),choices=pool.filter(j=>j!==a),b=choices.length?rng.pick(choices):a;
        const child=await ctx.evaluate(variation(pop[a],pop[b],ctx)[0],'decomposition-offspring');if(!child)break;
        if(child.feasible&&!hasFeasible){hasFeasible=true;bounds=objectiveBounds([child],m);}
        if(child.feasible||!hasFeasible)for(let j=0;j<m;j++){bounds.lo[j]=Math.min(bounds.lo[j],child.objectives[j]);bounds.hi[j]=Math.max(bounds.hi[j],child.objectives[j]);}
        let count=0;
        for(const j of shuffled(pool,rng)){
          const cv=constraintCompare(child,pop[j]);
          if(cv<0||(cv===0&&scalar(child,weights[j])<=scalar(pop[j],weights[j]))){pop[j]=child;replacements++;if(++count>=config.maxReplacements)break;}
        }
      }
    }
    ctx.diagnostics.neighborhoodReplacements=replacements;ctx.diagnostics.referenceDirectionCount=weights.length;return pop;
  }
  function chooseGridLeader(archive,rng,bins){
    if(archive.length===1)return archive[0];
    const m=archive[0].objectives.length,{lo,hi}=objectiveBounds(archive,m),cells=new Map();
    for(const p of archive){const key=p.objectives.map((v,j)=>Math.min(bins-1,Math.floor((v-lo[j])/Math.max(EPS,hi[j]-lo[j])*bins))).join(',');if(!cells.has(key))cells.set(key,[]);cells.get(key).push(p);}
    const groups=[...cells.values()],weights=groups.map(g=>1/g.length),total=weights.reduce((a,b)=>a+b,0);let target=rng()*total;
    for(let i=0;i<groups.length;i++){target-=weights[i];if(target<=0)return rng.pick(groups[i]);}return rng.pick(groups[groups.length-1]);
  }
  async function runMOPSO(pop,ctx){
    const {rng,config}=ctx,n=pop.length;let generation=0,velocityUpdates=0;
    let particles=pop.map(p=>({point:p,best:p,velocity:p.vector.map(()=>(rng()*2-1)*config.velocityLimit)}));
    let guides=nsga2Survival(ctx.getArchive().slice(),config.archiveSize);
    while(ctx.canEvaluate()&&generation<ctx.config.maxGenerations){
      ctx.setGeneration(++generation);
      for(let i=0;i<n&&ctx.canEvaluate();i++){
        const particle=particles[i],leader=chooseGridLeader(guides,rng,config.gridBins),x=particle.point.vector;
        let v=x.map((value,j)=>{
          let speed=config.inertia*particle.velocity[j]+config.cognitive*rng()*(particle.best.vector[j]-value)+config.social*rng()*(leader.vector[j]-value);
          speed=clamp(speed,-config.velocityLimit,config.velocityLimit);let y=value+speed;
          if(y<0||y>1){speed*=-0.5;y=clamp(y);}particle.velocity[j]=speed;return y;
        });
        // Turbulence on one particle in three; all trials still use the evaluator.
        if(i%3===0)v=polynomialMutation(v,rng,config.mutationProbability,config.mutationEta);
        const child=await ctx.evaluate(v,'particle-update');if(!child)break;velocityUpdates++;particle.point=child;
        if(dominates(child,particle.best)||(!dominates(particle.best,child)&&rng()<0.5))particle.best=child;
        guides=updateArchive(guides,child);if(guides.length>config.archiveSize)guides=nsga2Survival(guides,config.archiveSize);
      }
    }
    ctx.diagnostics.velocityUpdates=velocityUpdates;ctx.diagnostics.guideArchiveSize=guides.length;return particles.map(p=>p.point);
  }
  async function runSingleObjective(options={}) {
    const original=options.problem;
    if(!original||typeof original.evaluate!=='function')throw new Error('problem.evaluate is required.');
    const names=['cost','time','carbon'],rawObjective=options.objective??'cost';
    const index=typeof rawObjective==='number'?rawObjective:names.indexOf(String(rawObjective).toLowerCase());
    const originalCount=original.objectiveCount??(typeof original.objectives==='number'?original.objectives:3);
    if(!Number.isInteger(index)||index<0||index>=originalCount)throw new Error('Select a valid objective index or cost, time, carbon.');
    const adapted={...original,objectiveCount:1,evaluate:async decoded=>{
      const result=await original.evaluate(decoded);
      const all=Array.isArray(result.objectives)?result.objectives.slice():names.map(k=>result.objectives[k]);
      if(all.some(v=>!Number.isFinite(v)))throw new Error('All common-evaluator objective values must be finite.');
      return {...result,objectives:[all[index]],allObjectives:all,selectedObjective:index};
    }};
    const result=await runAlgorithm({...options,algorithm:'single-ga',problem:adapted});
    result.selectedObjective={index,name:names[index]||'objective-'+(index+1)};
    result.originalObjectiveCount=originalCount;
    return result;
  }
  async function runBenchmark(options={}) {
    const seeds=options.seeds===undefined?Array.from({length:30},(_,i)=>i+1):options.seeds.slice();
    if(!seeds.length||seeds.length>10000)throw new Error('Provide from 1 to 10000 independent seeds.');
    if(new Set(seeds.map(String)).size!==seeds.length)throw new Error('Benchmark seeds must be distinct.');
    const single=options.mode==='single',requested=single?['single-ga']:(options.algorithms||ALGORITHMS.map(a=>a.id));
    const algorithms=requested.map(a=>aliases[String(a).toLowerCase()]);
    if(!algorithms.length||algorithms.some(a=>!a||(!single&&a==='single-ga')))throw new Error('Select valid multiobjective algorithms, or mode: single.');
    if(new Set(algorithms).size!==algorithms.length)throw new Error('Benchmark algorithms must be distinct.');
    const started=now(),runs=[],requestedRuns=seeds.length*algorithms.length;let cancelled=false,totalEvaluations=0;
    const shouldCancel=()=>Boolean(options.signal?.aborted||options.shouldCancel?.());
    // Paired seeds: identical initialization per algorithm, separate PRNG per run.
    for(const seed of seeds){
      for(const algorithm of algorithms){
        if(shouldCancel()){cancelled=true;break;}
        const index=runs.length;
        const args={...options,algorithm,seed,onProgress:progress=>options.onProgress?.({...progress,runIndex:index,runNumber:index+1,requestedRuns,completedRuns:runs.length,seed,totalEvaluations:totalEvaluations+progress.evaluations})};
        const result=single?await runSingleObjective(args):await runAlgorithm(args);
        runs.push(result);totalEvaluations+=result.evaluations;
        if(options.onRun)await options.onRun(result,index,requestedRuns);
        if(result.cancelled){cancelled=true;break;}
        // Yield between independent runs even with large per-run yieldEvery.
        await new Promise(resolve=>setTimeout(resolve,0));
      }
      if(cancelled)break;
    }
    const summary=algorithms.map(algorithm=>{
      const completed=runs.filter(r=>r.algorithm===algorithm&&!r.cancelled),all=runs.filter(r=>r.algorithm===algorithm);
      const times=completed.map(r=>r.elapsedMs),evals=all.map(r=>r.evaluations);
      const average=a=>a.length?a.reduce((s,v)=>s+v,0)/a.length:null;
      const variance=times.length>1?times.reduce((s,v)=>s+(v-average(times))**2,0)/(times.length-1):null;
      return {algorithm,completedRuns:completed.length,attemptedRuns:all.length,feasibleRuns:completed.filter(r=>r.archive.some(p=>p.feasible)).length,totalEvaluations:evals.reduce((s,v)=>s+v,0),meanElapsedMs:average(times),sampleStdElapsedMs:variance===null?null:Math.sqrt(variance),meanArchiveSize:average(completed.map(r=>r.archive.length))};
    });
    return {version:VERSION,mode:single?'single':'multi',objective:single?(options.objective??'cost'):null,seeds,algorithms,requestedRuns,completedRuns:runs.filter(r=>!r.cancelled).length,totalEvaluations,elapsedMs:now()-started,cancelled,runs,summary,
      notes:'Paired independent seeds; equal evaluator-call budgets include initialization and local search. Runtime is measured, environment-dependent and not deterministic. Archive size is not a quality ranking; no unsupported significance or superiority claim is calculated.'};
  }
  return {VERSION,ALGORITHMS,SINGLE_OBJECTIVE_METHOD,algorithms:ALGORITHMS,runAlgorithm,runSingleObjective,runBenchmark,createRng,dominates,constraintCompare,nondominatedSort,crowdingDistance,generateReferenceDirections,
    _test:{sbx,polynomialMutation,nsga2Survival,nsga3Survival,normalizeNSGA3,linearSolve,exactDirections,chooseGridLeader,updateArchive}};
};

const api = factory();
export default api;
export const { runAlgorithm, runSingleObjective, runBenchmark, dominates, nondominatedSort, createRng, ALGORITHMS } = api;
