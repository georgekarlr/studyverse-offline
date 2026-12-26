import type { StudyRepository } from '../../persistence/repository';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Check, Download, FileText, X } from 'lucide-react';
import {
  arrangeWordEntries, createStudyWord, MAX_WORD_ITEMS, MAX_WORD_SETS, wordCatalog,
  type WordEntry, type WordSource,
} from '../../engine/studyWordExport';
import { TopLayerDialog } from '../ui/TopLayerDialog';
import { primary, secondary } from '../ui/WorkspaceUi';
import { LayoutStep, QuestionStep, ReviewStep, SetStep, type WordLayout } from './WordExportSteps';

type Props = {
  repo: StudyRepository;
  sources: readonly WordSource[];
  initialSetIds: readonly string[];
  onClose: () => void;
  editor?: boolean;
};

const steps = [
  {id:'sets', label:'Study sets', title:'Choose study sets'},
  {id:'questions', label:'Questions', title:'Select questions'},
  {id:'layout', label:'Layout', title:'Set up your document'},
  {id:'review', label:'Review', title:'Review your export'},
] as const;

function downloadWord(blob:Blob) {
  const url=URL.createObjectURL(blob);
  const anchor=document.createElement('a');
  try {
    anchor.href=url;
    anchor.download='study-reviewer.docx';
    document.body.appendChild(anchor);
    anchor.click();
  } finally {
    anchor.remove();
    window.setTimeout(()=>URL.revokeObjectURL(url),60000);
  }
}

export function StudyWordExportDialog({repo,sources,initialSetIds,onClose,editor=false}:Props) {
  const titleId=useId();
  const heading=useRef<HTMLHeadingElement>(null);
  const flow=editor?steps.slice(1):steps;
  const [index,setIndex]=useState(0);
  const step=flow[index];
  const [ids,setIds]=useState(()=>[...initialSetIds]);
  const sourcesById=useMemo(()=>new Map(sources.map(source=>[source.id,source])),[sources]);
  const chosen=useMemo(()=>ids.map(id=>sourcesById.get(id)).filter((s):s is WordSource=>!!s),[ids,sourcesById]);
  const catalog=useMemo(()=>wordCatalog(chosen),[chosen]);
  const [selected,setSelected]=useState(()=>catalog.slice(0,MAX_WORD_ITEMS).map(e=>e.key));
  const selection=useMemo(()=>new Set(selected),[selected]);
  const ordered=useMemo(()=>{
    const byKey=new Map(catalog.map(entry=>[entry.key,entry]));
    return selected.map(key=>byKey.get(key)!);
  },[catalog,selected]);
  const [layout,setLayout]=useState<WordLayout>({group:'none',order:'custom',answers:'none'});
  const [reviewed,setReviewed]=useState<WordEntry[]>([]);
  const [error,setError]=useState('');
  const [downloaded,setDownloaded]=useState(false);
  const canContinue=chosen.length>0 && (step.id==='sets'||selected.length>0);
  const last=step.id==='review';

  useEffect(()=>{heading.current?.focus({preventScroll:true});},[index]);

  function toggleSet(id:string,checked:boolean) {
    const source=sourcesById.get(id);
    if(!source || (checked && ids.length>=MAX_WORD_SETS))return;
    const next=checked?[...ids,id]:ids.filter(key=>key!==id);
    setIds(next);
    if(checked) {
      changeSelection(wordCatalog([source]),true);
    } else {
      changeSelection(catalog.filter(e=>e.setId===id),false);
    }
    if(next.length<2 && (layout.group==='set'||layout.group==='both')){
      setLayout({...layout,group:layout.group==='both'?'type':'none'});
    }
  }

  function changeSelection(entries:WordEntry[],checked:boolean) {
    setError('');
    setSelected(previous=>{
      const next=new Set(previous);
      for(const {key} of entries){
        if(!checked)next.delete(key);
        else if(next.size<MAX_WORD_ITEMS)next.add(key);
      }
      return [...next];
    });
  }

  function move(from:number,to:number) {
    if(from===to||to<0||to>=selected.length)return;
    setSelected(previous=>{
      const next=[...previous];
      const [key]=next.splice(from,1);
      next.splice(to,0,key);
      return next;
    });
  }

  function navigate(target:number) {
    if(target<0||target>=flow.length||target>index+1||(target>index&&!canContinue))return;
    setError('');
    setDownloaded(false);
    if(flow[target].id==='review'){
      try {
        setReviewed(arrangeWordEntries(chosen,selected,layout.group,layout.order));
      } catch(reason) {
        setError(reason instanceof Error?reason.message:'Check the selected questions and try again.');
        return;
      }
    }
    setIndex(target);
  }

  const [preparing,setPreparing]=useState(false);
  async function download() {
    if(preparing)return;
    setPreparing(true);
    setError('');
    setDownloaded(false);
    try {
      // Keep the reviewed question order even when randomization is selected.
      const keys=reviewed.map(entry=>entry.key);
      downloadWord(await createStudyWord(chosen,keys,layout.group,'custom',layout.answers,(setId,id)=>{
        const image=repo.getStudyImage(setId,id);
        return new Blob([image.bytes.slice()],{type:image.mime});
      }));
      setDownloaded(true);
    } catch(reason) {
      setError(reason instanceof Error?reason.message:'Could not create the Word document.');
    } finally { setPreparing(false); }
  }

  return <TopLayerDialog titleId={titleId} onCancel={onClose} busy={preparing}>
    <div className="app-top-layer-panel rounded-2xl sm:min-h-[min(32rem,75dvh)]">
      <header className="app-top-layer-heading space-y-2 px-4 py-3 sm:px-6">
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
            <FileText size={21} className="hidden text-indigo-700 dark:text-sky-300 sm:block" aria-hidden="true"/>
            <h2 id={titleId} className="text-lg font-bold">Export to Word</h2>
            <span className="rounded-full bg-indigo-500/10 px-2.5 py-1 text-xs font-semibold text-indigo-800 dark:text-sky-200">
              Step {index+1} of {flow.length}
            </span>
          </div>
          <button type="button" aria-label="Close export" disabled={preparing} className="grid size-11 shrink-0 place-items-center rounded-xl hover:bg-slate-400/10" onClick={onClose}>
            <X size={20} aria-hidden="true"/>
          </button>
        </div>
        <nav aria-label="Export steps" className="flex gap-2 [@media(max-height:420px)]:hidden">
          {flow.map(({id,label},i)=><button key={id} type="button" disabled={preparing||i>=index}
            onClick={()=>navigate(i)} aria-current={i===index?'step':undefined}
            className={'flex min-w-0 flex-1 flex-col items-center justify-center gap-2 rounded-lg text-xs font-semibold sm:text-sm '+
              (i===index?'text-indigo-700 dark:text-sky-300':i<index?'text-emerald-800 hover:underline dark:text-emerald-300':'text-slate-500 dark:text-slate-400')}>
            <span className={'h-1 w-full rounded-full '+(i<index?'bg-emerald-500':i===index?'bg-indigo-600 dark:bg-sky-400':'bg-slate-200 dark:bg-slate-700')}/>
            <span className="inline-flex items-center gap-1">{i<index&&<Check size={14} aria-hidden="true" className="hidden sm:inline"/>}{label}</span>
          </button>)}
        </nav>
      </header>
      <div key={step.id} className="app-top-layer-body space-y-4 p-4 sm:p-6">
        <h3 ref={heading} tabIndex={-1} className="text-base font-semibold outline-none">
          <span className="sr-only">Step {index+1} of {flow.length}. </span>{step.title}
        </h3>
        {step.id==='sets' && <SetStep sources={sources} ids={ids} toggle={toggleSet}/>}
        {step.id==='questions' && <QuestionStep catalog={catalog} selection={selection} change={changeSelection}
          editorTitle={editor?chosen[0]?.title??'':undefined}/>}
        {step.id==='layout' && <LayoutStep entries={ordered} multiple={chosen.length>1} layout={layout}
          change={next=>{setLayout(next);setError('');}} move={move}/>}
        {last && <ReviewStep entries={reviewed} layout={layout} shuffle={()=>navigate(index)}/>}
      </div>
      <footer className="app-top-layer-actions space-y-2 border-t border-slate-400/25 p-3 sm:px-6 sm:py-4">
        {error && <div role="alert" className="max-h-[18dvh] overflow-y-auto text-sm text-rose-700 [overflow-wrap:anywhere] dark:text-rose-300">
          {error} {last && <button type="button" className="font-semibold underline" onClick={()=>navigate(flow.findIndex(s=>s.id==='questions'))}>Edit selection</button>}
        </div>}
        {downloaded && <p role="status" className="text-sm text-emerald-800 dark:text-emerald-300">Word document prepared. Check your downloads.</p>}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button type="button" className={secondary} disabled={preparing} onClick={()=>index?navigate(index-1):onClose()}>
            {index>0 && <ArrowLeft size={16} aria-hidden="true"/>}{index?'Back':'Cancel'}
          </button>
          <span role="status" className="text-xs font-medium tabular-nums text-slate-600 dark:text-slate-300 max-[385px]:sr-only">
            {step.id==='sets'?ids.length+' / '+MAX_WORD_SETS+' sets':selected.length+(selected.length===1?' question':' questions')}
          </span>
          {last?<button key="export" type="button" className={primary} onClick={download} disabled={preparing||!reviewed.length}>
            <Download size={16} aria-hidden="true"/>{preparing?'Preparing…':'Download Word'}
          </button>:<button key="next" type="button" className={primary} disabled={!canContinue} onClick={()=>navigate(index+1)}>
            {flow[index+1].id==='review'?'Review':'Next'}<ArrowRight size={16} aria-hidden="true"/>
          </button>}
        </div>
      </footer>
    </div>
  </TopLayerDialog>;
}
