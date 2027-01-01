// Ask the SDK for its presentation history only when the panel is opened.
export function createReport(mode,config){
  let read,ready=false;
  const last={};
  function record(size,kind,cpuMs,presentation){
    ready=true;
    last.width=size.width;last.height=size.height;
    last.shadow=size.shadow;last.tier=size.lowPower?'Low':config().name;
    last.kind=kind;last.cpuMs=cpuMs;
    last.backlogMs=presentation?.backlogMs??0;
    last.discardedMs=presentation?.discardedMs??0;
  }
  function view(){
    const sample=ready?read():null;
    return {mode:mode(),config:config(),stats:sample?{
      ...last,fps:sample.fps,gpuMs:sample.gpuElapsedMs??null,
      p95:sample.frameIntervalP95Ms??null,worst:sample.worstFrameIntervalMs??null
    }:null};
  }
  return {connect(getStats){read=getStats;},record,view};
}
