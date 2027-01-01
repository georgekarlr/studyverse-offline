// Recent frame ring plus bounded per-action session summaries. No sorting or DOM writes in record.
const ACTION_LABELS=Object.freeze(['Ordinary movement','Blink','Dash','Orb','Smash','Summon / convergence','Familiar active','Shield / phase transition','Hero skill']);
export function frameActionMask(motion,skills=motion){
 const action=motion?.guardianAction?.kind||'',special=skills?.specialWarning?.id;let mask=0;
 if(action.startsWith('blink')||motion?.guardianAction?.linked==='blink')mask|=2;
 if(action.startsWith('dash')||motion?.guardianAction?.linked==='dash')mask|=4;
 if(action.startsWith('orb')||motion?.projectiles?.length)mask|=8;
 if(action.startsWith('smash'))mask|=16;
 if(special==='summon'||special==='convergence')mask|=32;
 for(const f of skills?.summons||[]){mask|=64;if(f.state==='appear')mask|=32;}
 for(const e of skills?.effects||[]){if(e.kind==='summon'||e.kind==='convergence'||e.kind==='familiar')mask|=32;if(e.kind==='step')mask|=2;if(e.kind==='heal'||e.kind==='barrier'||e.kind==='awakening'||e.kind==='dash'||e.kind==='blink')mask|=256;}
 if(skills?.phaseTransition>0||skills?.guardianAegis?.flash>0||skills?.guardianAegis?.transition>0||skills?.barrier>0)mask|=128;
 return mask||1;
}
export function createFrameTelemetry(){
 const size=600,sorted=new Float32Array(size),frame=new Float32Array(size),cpu=new Float32Array(size),dropped=new Float32Array(size),simulation=new Float32Array(size),hud=new Float32Array(size),callback=new Float32Array(size),debt=new Float32Array(size),visibility=new Float32Array(size),assembly=new Float32Array(size),submission=new Float32Array(size);
 const actionCount=new Uint32Array(ACTION_LABELS.length),actionLong=new Uint32Array(ACTION_LABELS.length),actionWorst=new Float32Array(ACTION_LABELS.length),actionCpu=new Float32Array(ACTION_LABELS.length),actionAssembly=new Float32Array(ACTION_LABELS.length),actionSubmit=new Float32Array(ACTION_LABELS.length),actionSim=new Float32Array(ACTION_LABELS.length),actionDebt=new Float32Array(ACTION_LABELS.length),actionDraws=new Uint32Array(ACTION_LABELS.length),actionUploads=new Uint32Array(ACTION_LABELS.length),actionGrowth=new Uint32Array(ACTION_LABELS.length);
 let cursor=0,count=0;const valid=n=>Number.isFinite(n)&&n>0?n:0;
 function actions(){return ACTION_LABELS.map((label,i)=>({label,frames:actionCount[i],longFrames:actionLong[i],worst:actionWorst[i],cpu:actionCpu[i],assembly:actionAssembly[i],submission:actionSubmit[i],simulation:actionSim[i],debt:actionDebt[i],draws:actionDraws[i],uploads:actionUploads[i],growth:actionGrowth[i]})).filter(a=>a.frames>0);}
 function reset(){cursor=count=0;for(const a of [actionCount,actionLong,actionWorst,actionCpu,actionAssembly,actionSubmit,actionSim,actionDebt,actionDraws,actionUploads,actionGrowth])a.fill(0);}
 return {reset,actions,record(ms,cost,lost,sim=0,ui=0,gap=0,backlog=0,stages=null,actionMask=1){if(!Number.isFinite(ms)||ms<=0)return;frame[cursor]=ms;cpu[cursor]=valid(cost);dropped[cursor]=valid(lost);simulation[cursor]=valid(sim);hud[cursor]=valid(ui);callback[cursor]=valid(gap);debt[cursor]=valid(backlog);visibility[cursor]=valid(stages?.visibilityMs);assembly[cursor]=valid(stages?.assemblyMs);submission[cursor]=valid(stages?.submissionMs);for(let i=0;i<ACTION_LABELS.length;i++){if(!(actionMask&(1<<i)))continue;actionCount[i]++;if(ms>=50)actionLong[i]++;actionWorst[i]=Math.max(actionWorst[i],ms);actionCpu[i]=Math.max(actionCpu[i],valid(cost));actionAssembly[i]=Math.max(actionAssembly[i],valid(stages?.assemblyMs));actionSubmit[i]=Math.max(actionSubmit[i],valid(stages?.submissionMs));actionSim[i]=Math.max(actionSim[i],valid(sim));actionDebt[i]=Math.max(actionDebt[i],valid(backlog));actionDraws[i]=Math.max(actionDraws[i],valid(stages?.draws));actionUploads[i]=Math.max(actionUploads[i],valid(stages?.uploadBytes)+valid(stages?.compositeUploadBytes));actionGrowth[i]+=valid(stages?.instanceGrowth)+valid(stages?.matrixGrowth);}
 cursor=(cursor+1)%size;count=Math.min(count+1,size);},
 view(){if(!count)return null;// Keep the chronological ring intact and sort only a reusable numeric copy.
 const values=sorted.subarray(0,count);
 values.set(frame.subarray(0,count));
 values.sort();
 let sum=0,loss=0,worstCpu=0,worstSimulation=0,worstHud=0,worstCallback=0,maxDebt=0,longFrames=0,worstVisibility=0,worstAssembly=0,worstSubmission=0;
 for(let i=0;i<count;i++){sum+=frame[i];loss+=dropped[i];worstCpu=Math.max(worstCpu,cpu[i]);worstSimulation=Math.max(worstSimulation,simulation[i]);worstHud=Math.max(worstHud,hud[i]);worstCallback=Math.max(worstCallback,callback[i]);maxDebt=Math.max(maxDebt,debt[i]);worstVisibility=Math.max(worstVisibility,visibility[i]);worstAssembly=Math.max(worstAssembly,assembly[i]);worstSubmission=Math.max(worstSubmission,submission[i]);if(frame[i]>=50)longFrames++;}
 return {fps:1000*count/sum,p50:values[Math.ceil(count*.5)-1],p95:values[Math.ceil(count*.95)-1],max:values.at(-1),worstCpu,worstSimulation,worstHud,worstCallback,maxDebt,longFrames,worstVisibility,worstAssembly,worstSubmission,dropped:loss,frames:count};}};
}
