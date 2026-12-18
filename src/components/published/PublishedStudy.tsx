import { WorkspaceLink } from '../ui/WorkspaceLink';
import {useEffect,useRef,useState} from 'react';
import {ArrowLeft,BookOpen,CheckCircle2,ArrowRight} from 'lucide-react';
import {publishedApi,type StudyItem,type Receipt} from './published-api';
import {StudyItemRenderer} from './PublishedItem';
import {MediaApi} from './PublishedMedia';
import './published.css';

const marketplace='https://studyverse.ceintelly.com/marketplace?type=study_set';
type Props={owner:string;id:string};
type Run={total:number;offset:number;items:StudyItem[];index:number};
type Submission={answer:unknown;attempt:string};
const outcomes:Record<string,string>={
  correct:'Correct',incorrect:'Incorrect',partially_correct:'Partially correct',
  completed:'Reviewed',ungraded:'Answer recorded',pending:'Answer recorded'
};
function message(error:unknown){
  return error instanceof Error&&error.name==='Error'?error.message:'Check your connection and try again.';
}

// The account gate remounts this workspace for each owner. Publication data
// stays in memory and is never imported into a learner's editable library.
export default function PublishedStudy({owner,id}:Props){
  const [controller]=useState(()=>new AbortController());
  const [api]=useState(()=>publishedApi(owner,controller.signal));
  const [title,setTitle]=useState('');
  const [tryTitle,setTryTitle]=useState(0);
  const [session]=useState(()=>crypto.randomUUID());
  const [run,setRun]=useState<Run|null>(null);
  const [answer,setAnswer]=useState<unknown>(null);
  const [pending,setPending]=useState<Submission|null>(null);
  const [receipt,setReceipt]=useState<Receipt|null>(null);
  const [answered,setAnswered]=useState(0);
  const [correct,setCorrect]=useState(0);
  const [done,setDone]=useState(false);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const lock=useRef(false);
  const heading=useRef<HTMLHeadingElement>(null);
  const item=run?.items[run.index];
  const position=run?run.offset+run.index+1:0;
  useEffect(()=>()=>controller.abort(),[controller]);
  useEffect(()=>{
    let active=true;
    setError('');
    api.title(id).then(name=>{if(active)setTitle(name||'Published Study Set')})
      .catch(e=>{if(active)setError(message(e))});
    return ()=>{active=false};
  },[api,id,tryTitle]);
  useEffect(()=>{if(position||done)heading.current?.focus()},[position,done]);
  async function action(task:()=>Promise<void>){
    if(lock.current)return;
    lock.current=true;setBusy(true);setError('');
    try{await task()}catch(e){if(!controller.signal.aborted)setError(message(e))}
    finally{lock.current=false;setBusy(false)}
  }
  async function start(){
    const total=await api.start(id,session);
    const items=await api.page(id,session,0,total);
    setRun({total,offset:0,index:0,items});
  }
  async function check(){
    if(!item||!answer||receipt)return;
    const submission=pending??{answer,attempt:crypto.randomUUID()};
    setPending(submission);
    const result=await api.submit(session,item.id,submission.answer,submission.attempt);
    setPending(null);setReceipt(result);
    setAnswered(n=>n+1);
    if(result.evaluation_status==='correct')setCorrect(n=>n+1);
  }
  async function next(){
    if(!run||pending||position>=run.total)return;
    if(run.index+1<run.items.length)setRun({...run,index:run.index+1});
    else{
      const items=await api.page(id,session,position,run.total);
      setRun({total:run.total,offset:position,items,index:0});
    }
    setReceipt(null);setAnswer(null);
  }
  async function finish(){
    if(!answered||pending)return;
    await api.finish(session);
    setDone(true);setAnswer(null);setReceipt(null);
  }
  const explanation=receipt?.feedback?.explanation?.general;
  return <main className="published-study px-4 py-6 sm:py-10">
    <div className="mx-auto max-w-3xl space-y-6">
      <nav className="flex flex-wrap justify-between gap-4 text-sm font-semibold text-cyan-200">
        <WorkspaceLink className="inline-flex items-center gap-2" href={marketplace}><ArrowLeft size={17}/>Marketplace</WorkspaceLink>
        <WorkspaceLink href="https://creator-studyverse.ceintelly.com/creator" target="_blank" rel="noopener noreferrer">Creator</WorkspaceLink>
        <a href="/dashboard">Study + Games</a>
      </nav>
      <header className="space-y-3">
        <p className="flex items-center gap-2 text-sm font-semibold text-indigo-200"><BookOpen size={19}/>Published Study Set</p>
        <h1 className="break-words text-2xl font-bold text-white sm:text-3xl">{title||'StudyVerse Offline'}</h1>
      </header>
      <section className="space-y-6 rounded-3xl border border-slate-700 bg-slate-900/85 p-5 shadow-xl sm:p-8" aria-busy={busy}>
        {!title?!error&&<p role="status">Opening Study Set…</p>:done?
          <>
            <CheckCircle2 className="text-emerald-300" size={40}/>
            <h2 ref={heading} tabIndex={-1} className="text-xl font-bold">Practice complete</h2>
            <p>{answered} of {run?.total} answered · {correct} correct</p>
            <p className="text-sm text-slate-300">If you came from a Course, return to it and choose Verify completion.</p>
            <a className="sv-btn sv-btn-primary" href={'/study/published/'+id}>Practice again</a>
          </>:!run?
          <>
            <h2 className="text-xl font-semibold">Ready to practice?</h2>
            <p className="text-slate-300">Stay connected to check answers and save progress to your account. This set stays with its creator.</p>
            <button className="sv-btn sv-btn-primary" disabled={busy} onClick={()=>action(start)}>
              {busy?'Opening…':'Start practice'}<ArrowRight size={17}/>
            </button>
          </>:item&&<>
            <div>
              <h2 ref={heading} tabIndex={-1} className="text-sm font-semibold text-cyan-200">Question {position} of {run.total}</h2>
              <progress value={position} max={run.total} aria-label="Position in Study Set"/>
            </div>
            <MediaApi.Provider value={api}>
              <StudyItemRenderer key={item.id} item={item} disabled={busy||!!receipt||!!pending}
                userResponse={answer} onResponseChange={setAnswer}/>
            </MediaApi.Provider>
            {receipt&&<div role="status" className="space-y-2 rounded-2xl border border-slate-600 bg-slate-800 p-4">
              <strong>{outcomes[receipt.evaluation_status]??'Answer saved'}</strong>
              {typeof explanation==='string'&&<p className="whitespace-pre-wrap break-words text-sm">{explanation}</p>}
            </div>}
            <div className="flex flex-wrap gap-3">
              {!receipt&&<button className="sv-btn sv-btn-primary" disabled={!answer||busy} onClick={()=>action(check)}>
                {pending?'Retry answer':'Check answer'}
              </button>}
              {position<run.total&&<button className={'sv-btn '+(receipt?'sv-btn-primary':'sv-btn-secondary')}
                disabled={busy||!!pending} onClick={()=>action(next)}>{receipt?'Next question':'Skip'}<ArrowRight size={17}/></button>}
              {answered>0&&<button className={'sv-btn '+(position===run.total&&receipt?'sv-btn-primary':'sv-btn-secondary')}
                disabled={busy||!!pending} onClick={()=>action(finish)}>Finish session</button>}
            </div>
          </>}
        {error&&<div role="alert" className="space-y-3 text-sm text-amber-200"><p>{error}</p>
          {!title&&<button className="sv-btn sv-btn-secondary" onClick={()=>setTryTitle(n=>n+1)}>Try again</button>}
        </div>}
      </section>
    </div>
  </main>;
}
