import {GameWorkload} from './GameWorkload';
import {useGameMode} from './useGameMode';
import React, {useEffect, useState, type RefObject} from 'react';
import {Activity} from 'lucide-react';
import {validateGuestDiagnosticPayload, type RuntimeDiagnosticsSnapshot, type RuntimeDiagnosticsStore} from '../../engine/runtime/graphicsDiagnostics';

import { readGraphicsSupport, type GraphicsSupport } from '../../engine/advancedGraphics';
import { DeviceAdvice, GameProfileControls } from './GameProfileControls';
import { readGameProfile } from '../../services/gameProfiles';
import {
  defaultGamePreferences, deviceGraphicsAdvice, gamePreferences, graphicsModes as modes,
  type GamePreferences, type GraphicsMode as Mode,
} from '../../engine/studyPlatform';
import { useStudyPlatform } from '../player/StudyPlatform';

type Support = 'pending'|'available'|'unavailable'|'fps'|'resolution';

function supportedModes(support:Support) {
  if (support==='fps') return modes.filter(([mode])=>mode!=='high');
  if (support==='resolution') return modes.filter(([mode])=>mode!=='ultra');
  return modes;
}

function describeMode(mode:Mode,support:Support) {
  if (support==='pending') return 'Checking game support…';
  if (support==='unavailable') return 'This game manages its own graphics.';
  if (support==='fps') {
    const rate=(mode==='battery'||mode==='performance')?30:mode==='ultra'?120:60;
    return mode==='auto'?'Game controls frame rate.':rate+' FPS target · frame rate only';
  }
  if (support==='resolution') {
    const scale=mode==='battery'?60:mode==='performance'?75:mode==='balanced'?90:100;
    return (mode==='auto'?'Automatic resolution':scale+'% render scale')+' · game controls frame rate';
  }
  return modes.find(m=>m[0]===mode)?.[2];
}
type Source = {store:RuntimeDiagnosticsStore; onMenuStats?:(snapshot:RuntimeDiagnosticsSnapshot)=>void}
  | {snapshot:RuntimeDiagnosticsSnapshot|null};

// A preference can never update study or game state. Only the current frame
// receives a preset, with a one-use reply port for feature detection.
export function useGamePerformance(root:RefObject<HTMLElement|null>, enabled:boolean, source:Source, id:string, standaloneOwner?:string, suspended=false) {
  const {options,awake}=useGameMode(enabled);
  const session = useStudyPlatform();
  const owner = session?.owner ?? standaloneOwner ?? '';
  // Session games resume their exact checkpoint. Standalone games start
  // from the device profile each time their launch host mounts.
  const [local, setLocal] = useState<GamePreferences>(() =>
    (standaloneOwner && readGameProfile(standaloneOwner, id)) || defaultGamePreferences
  );
  const settings = session
    ? session.settings.games?.find(game => game.id === id)?.preferences ?? gamePreferences(session.settings)
    : local;
  const { graphics: mode, overlay: visible } = settings;
  const onMenuStats='store' in source ? source.onMenuStats : undefined;
  const menuStore=onMenuStats && 'store' in source ? source.store : undefined;
  const change = (next: GamePreferences) => session ? session.update(id, next) : setLocal(next);
  const update = (patch: Partial<GamePreferences>) => change({...settings, ...patch});
  const setMode = (graphics: Mode) => update({graphics});
  const [advancedSupport, setAdvancedSupport] = useState<GraphicsSupport>({});
  // Overlay visibility requests native GPU timings. Session snapshots are cloned when a different game or the overlay changes.
  // Avoid reapplying unrelated settings from a cloned snapshot.
  const overrides = JSON.stringify(settings.advanced ?? {});
  const [support,setSupport] = useState<Support>('pending');
  useEffect(()=>{
    const container=root.current;
    if(!enabled||!container)return;
    const autoScale=deviceGraphicsAdvice().scale;
    const advanced=JSON.parse(overrides);
    let stop:()=>void=()=>{};
    const sync=()=>{
      stop();
      const frame=container.querySelector<HTMLIFrameElement>('.immersive-game-stage iframe');
      const unavailable=()=>{setSupport('unavailable');setAdvancedSupport({});};
      if(!frame?.contentWindow || typeof MessageChannel==='undefined'){unavailable();return;}
      const channel=new MessageChannel();
      // Bound the checking indicator. A slow native device can still answer
      // on the same port until this frame or its settings are replaced.
      const timer=window.setTimeout(unavailable,1800);
      stop=()=>{
        window.clearTimeout(timer);
        channel.port1.onmessage=null;
        channel.port1.close();
      };
      channel.port1.onmessage=event=>{
        stop();
        if (!frame.isConnected) return;
        const reply=event.data;
        if (suspended && menuStore && onMenuStats && reply?.menuStats) {
          // Only bounded metrics may cross the settings channel. Never
          // accept a guest error or a launch-state change on this port.
          const result=validateGuestDiagnosticPayload({stage:'render',severity:'info',
            code:'unknown_error',metrics:reply.menuStats});
          if (result.ok && result.payload.metrics?.fps!=null) {
            menuStore.recordGuestDiagnostic(result.payload);
            onMenuStats(menuStore.getSnapshot());
          }
        }
        if (reply?.status!=='applied') {unavailable();return;}
        const controls=readGraphicsSupport(reply.advanced);
        const fps=reply.fps===true, resolution=reply.resolution===true;
        if (!fps && !resolution && !Object.values(controls).some(Boolean)) {unavailable();return;}
        setAdvancedSupport(controls);
        setSupport(fps && resolution ? 'available' : fps ? 'fps' : resolution ? 'resolution' : 'unavailable');
      };
      const preset = {
        type:'STUDYVERSE_GRAPHICS_PRESET',
        mode, autoScale, advanced, gameMode:options.enabled, profileGpu:visible, menuStats:!!onMenuStats, suspended,
      };
      try{frame.contentWindow.postMessage(preset,'*',[channel.port2]);}
      catch{stop();unavailable();}
    };
    const load=(e:Event)=>{if(e.target instanceof HTMLIFrameElement)sync();};
    container.addEventListener('load',load,true);
    sync();
    return ()=>{stop();container.removeEventListener('load',load,true);};
  },[root,enabled,mode,overrides,options.enabled,visible,suspended,menuStore,onMenuStats]);
  // Collapse duplicate presets when the game exposes only one control.
  const selection=support==='fps'&&mode==='high'?'balanced':
    support==='resolution'&&mode==='ultra'?'high':mode;
  const controls=<section className="rounded-xl border border-slate-400/30 bg-slate-500/10 p-3 text-sm">
    <label className="flex flex-wrap items-center justify-between gap-2 font-semibold">
      <span className="inline-flex items-center gap-1.5"><Activity size={16} aria-hidden="true"/>Graphics</span>
      <select value={selection} disabled={support==='pending'||support==='unavailable'}
        onChange={e=>setMode(e.target.value as Mode)}
        className="min-h-10 rounded-lg border border-slate-400/40 bg-white px-2 text-sm text-slate-900 disabled:opacity-60 dark:bg-slate-900 dark:text-slate-100">
        {supportedModes(support).map(([value,label])=><option key={value} value={value}>{label}</option>)}
      </select>
    </label>
    <p className="mt-1 text-xs opacity-80">
      {describeMode(selection,support)}
    </p>
    {options.enabled && <p className="mt-2 flex items-center gap-2 text-xs font-medium">
      <span aria-hidden="true" className="size-2 rounded-full bg-emerald-500"/>Game Mode on{awake?' · Screen awake':''}
    </p>}
    {settings.advanced && Object.keys(settings.advanced).length > 0 &&
      <p className="mt-1 text-xs">Supported advanced settings take priority over this preset.</p>}
    {support!=='unavailable' && support!=='pending' && <div className="mt-2">
      <DeviceAdvice mode={selection} onSelect={setMode} supports={supportedModes(support).map(([key])=>key)} />
    </div>}
    <label className="mt-2 flex min-h-10 cursor-pointer items-center justify-between gap-3 border-t border-slate-400/25 pt-2">
      Show performance overlay
      <input type="checkbox" checked={visible} onChange={e=>update({overlay:e.target.checked})}
        className="size-5 accent-indigo-500"/>
    </label>
    <label className="flex min-h-11 items-center justify-between gap-2">
      Menu position
      <select value={settings.menuSide} onChange={e=>update({menuSide:e.target.value==='left'?'left':'right'})}
        className="min-h-10 rounded-lg border border-slate-400/40 bg-white px-2 text-sm text-slate-900 dark:bg-slate-900 dark:text-slate-100">
        <option value="left">Left</option><option value="right">Right</option>
      </select>
    </label>
    {session && <label className="flex min-h-11 cursor-pointer items-center justify-between gap-3">
      Show item progress
      <input type="checkbox" checked={settings.showProgress} onChange={e=>update({showProgress:e.target.checked})}
        className="size-5 accent-indigo-500" />
    </label>}
    {owner && <GameProfileControls key={id} checking={support==='pending'} support={advancedSupport} owner={owner} id={id} value={settings} onChange={change} />}
  </section>;
  return {controls,settings,
    overlay:visible&&enabled?<PerformanceOverlay source={source} menuOnLeft={settings.menuSide==='left'}/>:null};
}

const mib=(bytes:number)=> (bytes/1048576).toFixed(1)+' MiB';
const ms=(value:number|null)=>value===null?'—':value.toFixed(1)+' ms';

function PerformanceOverlay({source,menuOnLeft}:{source:Source;menuOnLeft:boolean}){
  const store='store' in source ? source.store : null;
  const [live,setLive]=useState(()=>store?.getSnapshot());
  useEffect(()=>{
    if(!store)return;
    let unsubscribe: (() => void) | undefined;
    const sync = () => {
      unsubscribe?.();
      unsubscribe = document.hidden ? undefined : store.subscribe(setLive, {transfers: true});
    };
    sync();
    document.addEventListener('visibilitychange', sync);
    return () => {
      document.removeEventListener('visibilitychange', sync);
      unsubscribe?.();
    };
  },[store]);
  const d='snapshot' in source?source.snapshot:live;
  if(!d)return null;
  return <aside aria-label="Game performance" className="pointer-events-none absolute z-[8] select-none rounded-xl border border-white/15 bg-slate-950/90 px-3 py-2 text-[11px] leading-4 text-slate-200 shadow-lg tabular-nums"
    style={{
      top:'max(8px,env(safe-area-inset-top))',
      ...(menuOnLeft ? {right:'max(8px,env(safe-area-inset-right))'} : {left:'max(8px,env(safe-area-inset-left))'}),
    }}>
    <div className="flex items-baseline gap-2 font-semibold text-white">
      {d.fps===null ? 'FPS unavailable' : <span className="text-sm text-teal-300">{d.fps} FPS</span>}
      {d.frameIntervalP95Ms!==null && <span>P95 {ms(d.frameIntervalP95Ms)}</span>}
    </div>
    {d.frameIntervalP50Ms!==null && <div>Median frame {ms(d.frameIntervalP50Ms)}</div>}
    {d.cpuSubmissionMs!==null && <div>{d.engineRenderMs!=null?'Scene preparation':'Callback CPU'} {ms(d.cpuSubmissionMs)}</div>}
    {d.animationMs!=null && <div>Animation {ms(d.animationMs)}</div>}
    {d.physicsMs!=null && <div>Physics {ms(d.physicsMs)}</div>}
    {d.effectsMs!=null && <div>Effects {ms(d.effectsMs)}</div>}
    {d.renderMs!=null && <div>Render CPU {ms(d.renderMs)}</div>}
    {d.gpuElapsedMs!==null && <div>GPU {ms(d.gpuElapsedMs)}</div>}
    <GameWorkload data={d} compact />
    <div>Cache {mib(d.encodedCachedBytes)} · {d.cachedResourceCount} entries</div>
    {d.decodedEstimatedBytes>0 && <div>Decoded est. {mib(d.decodedEstimatedBytes)}</div>}
    {d.reportedGpuBytes!==null && <div>Reported GPU {mib(d.reportedGpuBytes)}</div>}
    {d.activeRequests+d.queuedRequests>0 && <div>{d.activeRequests} loading · {d.queuedRequests} queued</div>}
    {d.stageTimingsMs.launchMs!==null && <div>Launch {ms(d.stageTimingsMs.launchMs)}</div>}
  </aside>;
}
