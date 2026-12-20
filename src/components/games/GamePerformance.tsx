import React, {useEffect, useRef, useState, type RefObject} from 'react';
import {Activity} from 'lucide-react';
import type {RuntimeDiagnosticsSnapshot, RuntimeDiagnosticsStore} from '../../engine/runtime/graphicsDiagnostics';

const modes = [
  ['auto','Automatic','Adjust to device and frame time'],
  ['performance','Performance','30 FPS target · lower detail'],
  ['balanced','Balanced','60 FPS target · medium detail'],
  ['high','High','60 FPS target · high detail'],
  ['ultra','Ultra','120 FPS target · display permitting'],
] as const;
type Mode = typeof modes[number][0];
type Support = 'pending'|'available'|'unavailable';
type Source = {store:RuntimeDiagnosticsStore} | {snapshot:RuntimeDiagnosticsSnapshot|null};

// A preference can never update study or game state. Only the current frame
// receives a preset, with a one-use reply port for feature detection.
export function useGamePerformance(root:RefObject<HTMLElement|null>, enabled:boolean, source:Source) {
  const checkSupport=useRef<(() => void) | null>(null);
  const [mode, setMode] = useState<Mode>('auto');
  const [visible,setVisible] = useState(false);
  const [support,setSupport] = useState<Support>('pending');
  useEffect(()=>{
    const container=root.current;
    if(!enabled||!container)return;
    let stop:()=>void=()=>{};
    const sync=()=>{
      stop();
      const frame=container.querySelector<HTMLIFrameElement>('.immersive-game-stage iframe');
      if(!frame?.contentWindow || typeof MessageChannel==='undefined'){setSupport('unavailable');return;}
      const channel=new MessageChannel();
      const timer=window.setTimeout(()=>{channel.port1.close();setSupport('unavailable');},1800);
      stop=()=>{window.clearTimeout(timer);channel.port1.close();};
      channel.port1.onmessage=event=>{
        stop();
        if(frame.isConnected && event.data==='applied')setSupport('available');
        else setSupport('unavailable');
      };
      try{frame.contentWindow.postMessage({type:'STUDYVERSE_GRAPHICS_PRESET',mode},'*',[channel.port2]);}
      catch{stop();setSupport('unavailable');}
    };
    const load=(e:Event)=>{if(e.target instanceof HTMLIFrameElement)sync();};
    checkSupport.current=sync;
    container.addEventListener('load',load,true);
    sync();
    return ()=>{checkSupport.current=null;stop();container.removeEventListener('load',load,true);};
  },[root,enabled,mode]);
  const controls=<section className="rounded-xl border border-slate-400/30 bg-slate-500/10 p-3 text-sm">
    <label className="flex flex-wrap items-center justify-between gap-2 font-semibold">
      <span className="inline-flex items-center gap-1.5"><Activity size={16} aria-hidden="true"/>Graphics</span>
      <select value={mode} disabled={support!=='available'}
        onChange={e=>setMode(e.target.value as Mode)}
        className="min-h-10 rounded-lg border border-slate-400/40 bg-white px-2 text-sm text-slate-900 disabled:opacity-60 dark:bg-slate-900 dark:text-slate-100">
        {modes.map(([value,label])=><option key={value} value={value}>{label}</option>)}
      </select>
    </label>
    <p className="mt-1 text-xs opacity-80">{support==='available' ? modes.find(m=>m[0]===mode)?.[2] :
      support==='pending' ? 'Checking game support…' : 'This game manages its own graphics.'}</p>
    <label className="mt-2 flex min-h-10 cursor-pointer items-center justify-between gap-3 border-t border-slate-400/25 pt-2">
      Show performance overlay
      <input type="checkbox" checked={visible} onChange={e=>setVisible(e.target.checked)}
        className="size-5 accent-indigo-500"/>
    </label>
  </section>;
  return {controls,refresh:()=>checkSupport.current?.(),overlay:visible&&enabled?<PerformanceOverlay source={source}/>:null};
}

const mib=(bytes:number)=> (bytes/1048576).toFixed(1)+' MiB';
const ms=(value:number|null)=>value===null?'—':value.toFixed(1)+' ms';

function PerformanceOverlay({source}:{source:Source}){
  const store='store' in source ? source.store : null;
  const [live,setLive]=useState(()=>store?.getSnapshot());
  useEffect(()=>{
    if(!store)return;
    setLive(store.getSnapshot());
    return store.subscribe(setLive);
  },[store]);
  const d='snapshot' in source?source.snapshot:live;
  if(!d)return null;
  return <aside aria-label="Game performance" className="pointer-events-none absolute z-[8] select-none rounded-xl border border-white/15 bg-slate-950/90 px-3 py-2 text-[11px] leading-4 text-slate-200 shadow-lg tabular-nums"
    style={{left:'max(8px,env(safe-area-inset-left))',top:'max(8px,env(safe-area-inset-top))'}}>
    <div className="flex items-baseline gap-2 font-semibold text-white">
      {d.fps===null ? 'FPS unavailable' : <span className="text-sm text-teal-300">{d.fps} FPS</span>}
      {d.frameIntervalP95Ms!==null && <span>P95 {ms(d.frameIntervalP95Ms)}</span>}
    </div>
    {d.frameIntervalP50Ms!==null && <div>Median frame {ms(d.frameIntervalP50Ms)}</div>}
    {d.cpuSubmissionMs!==null && <div>CPU submission {ms(d.cpuSubmissionMs)}</div>}
    {d.gpuElapsedMs!==null && <div>GPU {ms(d.gpuElapsedMs)}</div>}
    <div>Cache {mib(d.encodedCachedBytes)} · {d.cachedResourceCount} entries</div>
    {d.decodedEstimatedBytes>0 && <div>Decoded est. {mib(d.decodedEstimatedBytes)}</div>}
    {d.reportedGpuBytes!==null && <div>Reported GPU {mib(d.reportedGpuBytes)}</div>}
    {d.activeRequests+d.queuedRequests>0 && <div>{d.activeRequests} loading · {d.queuedRequests} queued</div>}
    {d.stageTimingsMs.launchMs!==null && <div>Launch {ms(d.stageTimingsMs.launchMs)}</div>}
  </aside>;
}
