import React,{useEffect,useMemo,useRef,useState} from 'react';
import {ArrowDown,ArrowUp,FileText,X} from 'lucide-react';
import {createStudyWord,wordCatalog,wordQuestion,WORD_LABELS,WORD_TYPES,MAX_WORD_ITEMS,MAX_WORD_SETS,type WordSource,type WordGroup,type WordOrder,type WordAnswers} from '../../engine/studyWordExport';

type Props={sources:readonly WordSource[];initialSetIds:readonly string[];onClose:()=>void;editor?:boolean};
const field='holo-input w-full rounded-xl px-3 py-2 text-sm';
const secondary='holo-btn-secondary rounded-xl px-3 py-2 text-sm font-medium disabled:opacity-40';
export function StudyWordExportDialog({sources,initialSetIds,onClose,editor=false}:Props){
 const dialog=useRef<HTMLDialogElement>(null);
 const [setIds,setSetIds]=useState<string[]>(()=>[...initialSetIds]);
 const chosen=useMemo(()=>setIds.map(id=>sources.find(s=>s.id===id)).filter((s):s is WordSource=>!!s),[setIds,sources]);
 const catalog=useMemo(()=>wordCatalog(chosen),[chosen]);
 const [selected,setSelected]=useState<string[]>(()=>wordCatalog(sources.filter(s=>initialSetIds.includes(s.id))).slice(0,MAX_WORD_ITEMS).map(e=>e.key));
 const [group,setGroup]=useState<WordGroup>('none'),[order,setOrder]=useState<WordOrder>('custom'),[answers,setAnswers]=useState<WordAnswers>('none');
 const [error,setError]=useState(''),[notice,setNotice]=useState('');
 const [search,setSearch]=useState(''),[filter,setFilter]=useState('all');
 const selectedSet=useMemo(()=>new Set(selected),[selected]);
 const map=useMemo(()=>new Map(catalog.map(e=>[e.key,e])),[catalog]);
 const ordered=selected.map(k=>map.get(k)).filter((e):e is NonNullable<typeof e>=>!!e);
 const remaining=catalog.filter(e=>!selectedSet.has(e.key));
 const shown=[...ordered,...remaining].filter(e=>(filter==='all'||filter===e.data.item_type)&&(!search.trim()||(wordQuestion(e.data)+' '+e.setTitle).toLowerCase().includes(search.trim().toLowerCase())));
 useEffect(()=>{dialog.current?.showModal();},[]);
 const toggleSet=(id:string,checked:boolean)=>{
  const next=checked?[...setIds,id]:setIds.filter(x=>x!==id);
  if(next.length>MAX_WORD_SETS){setError('Choose at most 10 Study Sets.');return;}
  const nextSources=next.map(k=>sources.find(s=>s.id===k)).filter((s):s is WordSource=>!!s);
  const nextCatalog=wordCatalog(nextSources),allowed=new Set(nextCatalog.map(e=>e.key));
  setSetIds(next);setSelected(old=>{
   const keep=old.filter(k=>allowed.has(k));
   return checked?[...keep,...nextCatalog.filter(e=>e.setId===id&&!keep.includes(e.key)).map(e=>e.key)].slice(0,MAX_WORD_ITEMS):keep;
  });
  if(next.length<2&&(group==='set'||group==='both'))setGroup('none');
  setError('');setNotice('');
 };
 const changeSelection=(keys:readonly string[],checked:boolean)=>{
  const ids=new Set(keys);
  setSelected(old=>checked?[...new Set([...old,...keys])].slice(0,MAX_WORD_ITEMS):old.filter(k=>!ids.has(k)));
  setNotice('');
 };
 const move=(key:string,to:number)=>{
  setSelected(old=>{const from=old.indexOf(key);if(from<0||to<0||to>=old.length||from===to)return old;
   const next=[...old];next.splice(from,1);next.splice(to,0,key);return next;});
 };
 const download=()=>{
  setError('');setNotice('');
  try{
   const blob=createStudyWord(chosen,selected,group,order,answers),url=URL.createObjectURL(blob);
   try{const a=document.createElement('a');a.href=url;a.download='study-reviewer.docx';document.body.appendChild(a);try{a.click();}finally{a.remove();}}
   finally{window.setTimeout(()=>URL.revokeObjectURL(url),60000);}
   setNotice('Word document prepared. Check your downloads.');
  }catch(e){setError(e instanceof Error?e.message:'Could not create the Word document.');}
 };
 return <dialog ref={dialog} aria-label="Export to Word" onCancel={e=>{e.preventDefault();onClose();}}
  className="m-auto max-h-[90dvh] w-[min(95vw,64rem)] overflow-y-auto rounded-2xl border border-slate-300 bg-white p-4 text-slate-900 backdrop:bg-black/60 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 sm:p-6">
  <div className="flex items-center justify-between gap-3"><h2 className="text-xl font-bold">Export to Word</h2><button className={secondary} onClick={onClose}><X className="inline h-4 w-4"/> Close</button></div>
  <p className="my-3 text-sm text-slate-600 dark:text-slate-300">{editor?'Export the current editor snapshot, including unsaved edits.':'Export locally saved Study Sets.'} The document is created on this device and is not encrypted. Include answers only when you intend to share them.</p>
  {!editor&&<fieldset className="mb-4 rounded-xl border border-slate-300 p-3 dark:border-slate-700">
   <legend className="px-2 font-semibold">Study Sets ({setIds.length}/{MAX_WORD_SETS})</legend>
   <div className="max-h-40 space-y-2 overflow-y-auto">{sources.map(s=><label key={s.id} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={setIds.includes(s.id)} disabled={!s.items.length} onChange={e=>toggleSet(s.id,e.target.checked)}/>{s.title} ({s.items.length})</label>)}</div>
  </fieldset>}
  <div className="grid gap-3 sm:grid-cols-3">
   <label className="text-sm font-semibold">Group by<select className={field} value={group} onChange={e=>setGroup(e.target.value as WordGroup)}>
    <option value="none">Mixed items (no grouping)</option>{chosen.length>1&&<option value="set">Study Sets</option>}<option value="type">Study Item types</option>{chosen.length>1&&<option value="both">Study Sets, then types</option>}
   </select></label>
   <label className="text-sm font-semibold">Arrangement<select className={field} value={order} onChange={e=>setOrder(e.target.value as WordOrder)}>
    <option value="custom">Custom arrangement</option><option value="original">Original order</option><option value="random">Randomized order</option>
   </select></label>
   <label className="text-sm font-semibold">Answer key<select className={field} value={answers} onChange={e=>setAnswers(e.target.value as WordAnswers)}>
    <option value="none">No answers</option><option value="inline">After each question</option><option value="end">At the end</option>
   </select></label>
  </div>
  <p className="my-2 text-xs text-slate-500 dark:text-slate-400">Questions are numbered directly; type headings appear only with type grouping. Grouping takes priority over order. For random mixed sets, use Mixed items and Randomized order.</p>
  <fieldset className="my-3 rounded-xl border border-slate-300 p-3 dark:border-slate-700"><legend className="px-2 font-semibold">Include item types</legend>
   <div className="flex flex-wrap gap-3">{WORD_TYPES.map(type=>{
    const entries=catalog.filter(e=>e.data.item_type===type);if(!entries.length)return null;
    const count=entries.filter(e=>selectedSet.has(e.key)).length;
    return <label key={type} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={count===entries.length} ref={el=>{if(el)el.indeterminate=count>0&&count<entries.length;}} onChange={e=>changeSelection(entries.map(x=>x.key),e.target.checked)}/>{WORD_LABELS[type]} ({count}/{entries.length})</label>;
   })}</div>
  </fieldset>
  <div className="flex flex-wrap items-center gap-2">
   <button className={secondary} onClick={()=>changeSelection(catalog.map(e=>e.key),true)}>Include all</button>
   <button className={secondary} onClick={()=>setSelected([])}>Exclude all</button>
   <span className="text-sm">{selected.length} of {catalog.length} selected (max {MAX_WORD_ITEMS})</span>
  </div>
  {catalog.length>MAX_WORD_ITEMS&&<p className="my-2 text-sm text-amber-700 dark:text-amber-200">Only 2,000 items can be included per export. Exclude items to make room for other selections.</p>}
  <div className="my-3 grid gap-2 sm:grid-cols-2"><input className={field} aria-label="Search questions" placeholder="Search questions" value={search} onChange={e=>setSearch(e.target.value)}/><select className={field} aria-label="Filter item type" value={filter} onChange={e=>setFilter(e.target.value)}><option value="all">All types</option>{WORD_TYPES.map(t=><option key={t} value={t}>{WORD_LABELS[t]}</option>)}</select></div>
  <div className="max-h-[36vh] space-y-2 overflow-y-auto rounded-xl border border-slate-300 p-2 dark:border-slate-700">
   {shown.map(e=>{const index=selected.indexOf(e.key);return <div key={e.key} className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 p-2 dark:border-slate-700">
    <label className="flex min-w-0 flex-1 items-start gap-2 text-sm"><input type="checkbox" className="mt-1" checked={index>=0} disabled={index<0&&selected.length>=MAX_WORD_ITEMS} onChange={event=>changeSelection([e.key],event.target.checked)}/>
      <span className="min-w-0 break-words">{wordQuestion(e.data)||'Incomplete question'}<span className="block text-xs text-slate-500 dark:text-slate-400">{e.setTitle} · {WORD_LABELS[e.data.item_type]}</span></span></label>
    {index>=0&&order==='custom'&&<div className="flex items-center gap-1"><input aria-label="Move to position" key={e.key+':'+index} type="number" min={1} max={selected.length} defaultValue={index+1} className="holo-input w-20 rounded-lg px-2 py-1 text-sm" onBlur={event=>{const pos=Number(event.target.value);if(Number.isInteger(pos)&&pos>=1&&pos<=selected.length)move(e.key,pos-1);else event.target.value=String(index+1);}} onKeyDown={event=>{if(event.key==='Enter')event.currentTarget.blur();}}/><button aria-label="Move up" className={secondary} disabled={index===0} onClick={()=>move(e.key,index-1)}><ArrowUp className="h-4 w-4"/></button><button aria-label="Move down" className={secondary} disabled={index===selected.length-1} onClick={()=>move(e.key,index+1)}><ArrowDown className="h-4 w-4"/></button></div>}
   </div>;})}
   {!shown.length&&<p className="p-3 text-sm text-slate-500">No items match the selection.</p>}
  </div>
  <div className="mt-4 flex flex-wrap items-center gap-3"><button className="holo-btn-primary inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold disabled:opacity-40" disabled={!selected.length||!chosen.length} onClick={download}><FileText className="h-4 w-4"/> Export Word document</button>
   {notice&&<span role="status" className="text-sm text-emerald-700 dark:text-emerald-300">{notice}</span>}</div>
  {error&&<p role="alert" className="mt-2 text-sm text-rose-600 dark:text-rose-300">{error}</p>}
 </dialog>;
}
