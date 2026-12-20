import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, RotateCcw } from 'lucide-react';
import {
  formatIecBytes, getLaunchPhaseLabel,
  type FrameReport, type RuntimeDiagnosticsSnapshot,
} from '../../engine/runtime/graphicsDiagnostics';
import {computeConservativeRuntimeBudget} from '../../engine/runtime/universal/resourceBudget';
import {performanceAdvice} from './performanceAdvice';

const muted='text-slate-600 dark:text-slate-300';
const surface='rounded-lg border border-slate-200/80 bg-white/70 p-2.5 dark:border-slate-700 dark:bg-slate-950/50';
const staleMs=4000;
const maxReports=60;
const ms=(n:number|null|undefined)=> n==null?'—':n.toFixed(1)+' ms';

function useFrameHistory(report:FrameReport|undefined, paused:boolean) {
  const [history,setHistory]=useState<FrameReport[]>([]);
  const previous=useRef<FrameReport | undefined>(undefined);
  useEffect(()=>{
    if (previous.current===report) return;
    previous.current=report;
    if (!report) {setHistory([]);return;}
    if (paused || Date.now()-report.at>staleMs) return;
    setHistory(rows=>{
      const last=rows.at(-1);
      if (last && last.at>report.at) return [report];
      if (last && report.at-last.at<900) return rows;
      return [...rows.slice(1-maxReports),report];
    });
  },[paused,report]);
  return {history,clear:()=>setHistory([])};
}

function FrameChart({rows,metric,goal}:{
  rows:readonly FrameReport[];metric:'fps'|'p95';goal:number;
}) {
  const fps=metric==='fps';
  const title=fps?'Frame rate':'Slow frames · P95';
  const values=rows.map(r=>r[metric]).filter((v):v is number=>v!==null);
  const latest=rows.at(-1)?.[metric];
  const format=(v:number)=>fps?v.toFixed(1)+' FPS':ms(v);
  const max=Math.max(goal,...values)*1.15;
  const y=(v:number)=>56-v/max*52;
  const x=(i:number)=>rows.length>1?4+292*i/(rows.length-1):150;
  const points=rows.flatMap((row,index)=>{
    const value=row[metric];
    if (value===null) return [];
    const prev=rows[index-1];
    const join=prev && prev[metric]!==null && row.at-prev.at<=3500;
    return [{x:x(index),y:y(value),join}];
  });
  const line=points.map(p=>(p.join?'L':'M')+p.x+','+p.y).join(' ');
  const range=values.length ? format(Math.min(...values))+' – '+format(Math.max(...values)) : 'No reports yet';
  return <div className={surface+' min-w-0'}>
    <div className="flex flex-wrap items-baseline justify-between gap-1">
      <span className="font-semibold">{title}</span>
      <strong className="text-sm tabular-nums">{latest==null?'—':format(latest)}</strong>
    </div>
    {points.length>0 ? <svg viewBox="0 0 300 60" preserveAspectRatio="none" role="img"
      aria-label={title+' range '+range+', goal '+format(goal)}
      className={'my-1 h-16 w-full '+(fps?'text-emerald-600 dark:text-emerald-400':'text-indigo-600 dark:text-indigo-300')}>
      <path d="M0 56H300 M0 30H300" stroke="currentColor" opacity=".12"/>
      <path d={'M0 '+y(goal)+'H300'} stroke="currentColor" strokeDasharray="4 4" opacity=".6"/>
      <path d={line} fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" vectorEffect="non-scaling-stroke"/>
      {points.map((p,i)=>i===points.length-1 || (!p.join&&!points[i+1]?.join)
        ? <circle key={i} cx={p.x} cy={p.y} r="3" fill="currentColor"/> : null)}
    </svg> : <div className={'grid h-16 place-content-center '+muted}>Waiting for {fps?'FPS':'frame times'}</div>}
    <div className={'flex flex-wrap justify-between gap-1 text-[11px] tabular-nums '+muted}>
      <span>{range}</span><span>Goal {format(goal)}</span>
    </div>
  </div>;
}

function AssetProfile({profile}:{profile:RuntimeDiagnosticsSnapshot['assetProfile']}) {
  if (!profile?.count) return <p className={muted}>No separate project assets reported for this run.</p>;
  return <section className={surface+' space-y-2'}>
    <div className="flex flex-wrap justify-between gap-1">
      <h4 className="font-semibold">Largest assets</h4>
      <span className={muted}>{profile.count} total · {formatIecBytes(profile.totalBytes)}</span>
    </div>
    <ol className="space-y-2">
      {profile.largest.map(asset=><li key={asset.position}>
        <div className="mb-1 flex flex-wrap items-baseline justify-between gap-1 tabular-nums">
          <span>{asset.kind} #{asset.position}
            {!!asset.width && !!asset.height && <span className={muted}> · {asset.width} × {asset.height}</span>}
          </span>
          <strong>{formatIecBytes(asset.bytes)}</strong>
        </div>
        <div className="h-1 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700" aria-hidden="true">
          <div className="h-full rounded-full bg-indigo-500 dark:bg-sky-400" style={{width:(asset.bytes/profile.largest[0].bytes*100)+'%'}}/>
        </div>
      </li>)}
    </ol>
    <p className={muted}>Ranked by stored size. Numbers refer to positions in this run’s asset list.</p>
    {profile.measuredImages>0 && <p className={muted}>
      {formatIecBytes(profile.imageEstimate)} estimated if {profile.measuredImages} {profile.measuredImages===1?'image is':'images are'} decoded together at 4 bytes per pixel. Actual texture formats vary.
    </p>}
  </section>;
}

function CleanupSummary({d}:{d:RuntimeDiagnosticsSnapshot}) {
  const budget=d.resourceBudgetBytes;
  const usage=d.trackedBytes;
  const percentage=budget && usage!=null ? Math.round(100*usage/budget) : null;
  if (percentage===null && !d.trimmedCacheBytes && !d.gpuEvictions) return null;
  return <section className={surface+' space-y-2'}>
    <div className="flex flex-wrap items-center justify-between gap-1">
      <h4 className="font-semibold">Automatic cleanup</h4>
      {d.memoryPressure && <span className="rounded-full bg-amber-500/15 px-2 py-0.5 font-semibold text-amber-800 dark:text-amber-300">Memory pressure</span>}
    </div>
    {percentage!==null && <>
      <p className="tabular-nums">Tracked resources · {formatIecBytes(usage)} of {formatIecBytes(budget)} ({percentage}%)</p>
      <div aria-hidden="true" className="relative h-2 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
        <div style={{width:Math.min(100,percentage)+'%'}} className={'h-full rounded-full '+(d.memoryPressure?'bg-amber-500':'bg-teal-500')}/>
        <div className="absolute inset-y-0 left-[90%] w-px bg-slate-800 dark:bg-white"/>
      </div>
    </>}
    {d.gpuEvictions!=null && <p className="tabular-nums">GPU resources unloaded · {d.gpuEvictions} · {formatIecBytes(d.gpuEvictedBytes)} estimated</p>}
    {d.trimmedCacheBytes!=null && <p className="tabular-nums">Cached data cleared · {formatIecBytes(d.trimmedCacheBytes)}</p>}
    <p className={muted}>Totals cover this run. Shared objects are counted once. The budget applies to tracked resources and does not measure free GPU memory.</p>
  </section>;
}

export function PerformanceAnalyzer({diagnostics:d,paused,open,id}:{
  diagnostics:RuntimeDiagnosticsSnapshot;paused:boolean;open:boolean;id:string;
}) {
  const [target,setTarget]=useState(60);
  const {history,clear}=useFrameHistory(d.frameReport,paused);
  const [expired,setExpired]=useState(false);
  const latest=history.at(-1);
  useEffect(()=>{
    if (!open || !latest || paused) return;
    const remaining=latest.at+staleMs-Date.now();
    setExpired(remaining<=0);
    if (remaining<=0) return;
    const timer=window.setTimeout(()=>setExpired(true),remaining);
    return ()=>window.clearTimeout(timer);
  },[latest,open,paused]);
  const budget=useMemo(()=>{
    const hardware=typeof navigator==='undefined'?undefined:navigator as Navigator & {deviceMemory?:number};
    return computeConservativeRuntimeBudget({deviceMemoryGiB:hardware?.deviceMemory});
  },[]);
  if (!open) return null;
  const active=d.launchPhase==='active' && !paused;
  const idle=expired || (!!latest && Date.now()-latest.at>staleMs);
  const live=active && !!latest && !idle;
  const {advice,onTarget,enough}=performanceAdvice(d,history,target,budget,live);
  const status=paused?'Paused':!active?getLaunchPhaseLabel(d.launchPhase):
    !latest?'Waiting for frames':idle?'Last report · idle':'Live';
  const renderer=d.rendererKind==='unknown'?'Renderer':d.rendererKind.toUpperCase();
  const compatibility=d.rendererSupport==='supported'?'support reported':
    d.rendererSupport==='unsupported'?'support unavailable':'support unconfirmed';
  const readings=[
    ['Encoded cache',d.hasCacheReport?formatIecBytes(d.encodedCachedBytes):'Unknown'],
    ['Decoded estimate',d.hasDecodedEstimate?formatIecBytes(d.decodedEstimatedBytes):'Unknown'],
    ['GPU estimate',formatIecBytes(d.gpuEstimatedBytes)],
    ['GPU reported',formatIecBytes(d.reportedGpuBytes)],
    ['CPU submission',ms(latest?.cpu)],['GPU time',ms(latest?.gpu)],
    ['Launch',ms(d.stageTimingsMs.launchMs)],['Transfers',d.activeRequests+' active · '+d.queuedRequests+' queued'],
  ];
  return <div id={id} role="region" aria-label="Performance analyzer" tabIndex={0}
    className="max-h-[min(42dvh,30rem)] space-y-3 overflow-y-auto overscroll-contain border-t border-slate-300/60 pr-1 pt-2 leading-relaxed dark:border-slate-700">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div>
        <h3 className="text-sm font-semibold">Performance analyzer</h3>
        <p className={muted}>{status} · {history.length} of {maxReports} recent reports</p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <label className="flex items-center gap-1.5 font-medium">Goal
          <select className="min-h-9 rounded-lg border border-slate-300 bg-white px-2 dark:border-slate-600 dark:bg-slate-900"
            value={target} onChange={e=>setTarget(Number(e.target.value))}>
            {[30,60,120].map(v=><option value={v} key={v}>{v} FPS</option>)}
          </select>
        </label>
        <button type="button" onClick={clear} disabled={!history.length}
          className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-slate-300 px-2 font-medium disabled:opacity-50 dark:border-slate-600">
          <RotateCcw size={13} aria-hidden="true"/>Clear graphs
        </button>
      </div>
    </div>
    <div className="grid gap-2" style={{gridTemplateColumns:'repeat(auto-fit,minmax(min(100%,14rem),1fr))'}}>
      <FrameChart rows={history} metric="fps" goal={target}/>
      <FrameChart rows={history} metric="p95" goal={1000/target}/>
    </div>
    <p className={muted}>{history.length
      ? 'Newest reports are on the right. Dashed lines show the goal. P95 is the time that 95% of frames stayed at or below.'
      : 'Play a moving scene to collect reports. Static scenes and games without frame telemetry may leave the graphs empty.'}
      {' '}Changing the goal only affects analysis.
    </p>
    <section className={surface+' space-y-1.5'}>
      <h4 className="font-semibold">This device · {renderer} {compatibility}</h4>
      <p className={muted}>Suggested working set {formatIecBytes(d.resourceBudgetBytes ?? budget.workingSetBudgetBytes)} · {d.resourceBudgetBytes?'runtime budget':budget.memoryHintAvailable?'based on a browser memory hint':'conservative default'}</p>
      {enough && <p className={muted}>Frame warnings require at least 3 of the last 5 reports to cross a threshold.</p>}
      {advice.map(hint=><div className="flex items-start gap-1.5" key={hint}>
        <AlertTriangle className="mt-0.5 shrink-0 text-amber-600 dark:text-amber-300" size={14} aria-hidden="true"/>
        <p>{hint}</p>
      </div>)}
      {!advice.length && (onTarget ? <p className="flex items-center gap-1 text-emerald-700 dark:text-emerald-300">
        <CheckCircle2 size={14} aria-hidden="true"/>Near the goal over the last five reports.
      </p> : <p className={muted}>{!live?'Frame analysis needs live reports.':!enough?
        'Collecting five recent reports before checking frame consistency.':'No recurring frame issue detected in the available data.'}</p>)}
    </section>
    <dl className="grid grid-cols-2 gap-2 tabular-nums" style={{gridTemplateColumns:'repeat(auto-fit,minmax(min(100%,8rem),1fr))'}}>
      {readings.map(([label,value])=><div className={surface} key={label}>
        <dt className={muted}>{label}</dt><dd className="font-semibold">{value}</dd>
      </div>)}
    </dl>
    <p className={muted}>Estimates cover resources tracked by the game. Reported GPU memory comes from the game. These values can overlap and do not measure total device memory.</p>
    <CleanupSummary d={d}/>
    {d.optimizedTextures!=null && <section className={surface}>
      <h4 className="font-semibold">Texture optimization</h4>
      <p className="tabular-nums">{d.optimizedTextures} optimized loads · {formatIecBytes(d.avoidedTextureBytes)} estimated texture data avoided</p>
      <p className={muted}>Cumulative for this run. Counts smaller color maps and skipped compressed levels, including repeat loads.</p>
    </section>}
    <AssetProfile profile={d.assetProfile}/>
  </div>;
}
