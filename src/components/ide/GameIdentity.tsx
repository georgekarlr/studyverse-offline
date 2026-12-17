import {useEffect, useId, useRef, useState} from 'react';
import {Check, Copy} from 'lucide-react';

export function GameId({id}:{id:string}) {
  const value=useRef<HTMLElement>(null);
  const [status,setStatus]=useState<'idle'|'copied'|'manual'>('idle');
  useEffect(()=>setStatus('idle'),[id]);

  async function copy(){
    try {
      await navigator.clipboard.writeText(id);
      setStatus('copied');
    } catch {
      if(value.current) window.getSelection()?.selectAllChildren(value.current);
      setStatus('manual');
    }
  }
  return <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-2 text-xs">
    <div className="min-w-0 space-y-1">
      <span className="font-semibold text-slate-600 dark:text-slate-300">Game ID</span>
      <code ref={value} className="block select-all break-all">{id}</code>
    </div>
    <button type="button" className="inline-flex min-h-11 items-center gap-1.5 font-semibold text-indigo-700 hover:underline dark:text-sky-300"
      onClick={()=>void copy()}>
      {status==='copied'?<Check size={15} aria-hidden="true"/>:<Copy size={15} aria-hidden="true"/>}
      <span aria-live="polite">{status==='copied'?'Copied':'Copy game ID'}</span>
    </button>
    {status==='manual' && <p role="status">Use your device’s copy command on the selected game ID.</p>}
  </div>;
}

export function MarketplaceTitle({value,onChange,className,taken=false}:{
  value:string; onChange:(title:string)=>void; className:string; taken?:boolean;
}) {
  const helpId=useId();
  const field=useRef<HTMLInputElement>(null);
  useEffect(()=>{
    if(taken && field.current && !field.current.matches(':disabled'))field.current.focus();
  },[taken]);
  return <label className="block text-xs font-medium">Title
    <input ref={field} className={className} required maxLength={120} value={value}
      aria-invalid={taken} aria-describedby={helpId} onChange={e=>onChange(e.target.value)}/>
    <span id={helpId} className={'mt-1 block leading-5 '+(taken?'text-rose-700 dark:text-rose-300':'text-slate-600 dark:text-slate-300')}>
      {taken?'That title is taken. Choose a different title.':'Use a unique title across all game categories. Capitalization and extra spaces don’t make a title unique.'}
    </span>
  </label>;
}
