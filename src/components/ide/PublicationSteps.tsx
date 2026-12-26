import {platformDetails,WEB_TARGET} from '../../marketplace/gamePlatform';
import {Check} from 'lucide-react';
import type {PublicationInput} from '../../marketplace/api';
import {pricingLabel} from '../../marketplace/gamePricing';
import {GameId} from './GameIdentity';

const steps=['Prepare','Live Test','Details','Release','Review'] as const;
export type PublicationStep=0|1|2|3|4;

export function PublicationSteps({step}:{step:PublicationStep}){
 return <nav aria-label="Publication progress" className="space-y-2">
  <p className="text-xs font-semibold text-indigo-700 dark:text-indigo-300 sm:hidden" aria-live="polite">
   Step {step+1} of {steps.length} · {steps[step]}
  </p>
  <ol className="grid grid-cols-5 gap-1.5 sm:gap-2">
   {steps.map((label,index)=><li key={label} aria-current={step===index?'step':undefined}
    className={'min-w-0 space-y-1.5 text-xs font-medium '+(index<=step?'text-indigo-700 dark:text-indigo-300':'text-slate-500 dark:text-slate-400')}>
    <span className={'block h-1.5 rounded-full '+(index<=step?'bg-indigo-500':'bg-slate-200 dark:bg-slate-700')}/>
    <span className="hidden items-center gap-1 sm:flex">
     {index<step?<Check size={14} aria-label="Complete"/>:<span>{index+1}.</span>}{label}
    </span>
   </li>)}
  </ol>
 </nav>;
}

export function PublicationReview({details,publicationId,size}:{
 details:PublicationInput['metadata'];publicationId:string|null;size:string;
}){
 const fields=[
  ['Price',pricingLabel(details.pricing)],['Visibility',details.visibility==='public'?'Public':'Only me'],
  ['Platform & OS',platformDetails[WEB_TARGET].label],['Player',platformDetails[WEB_TARGET].player],
  ['Version',details.versionLabel],['Game size',size],['Tags',details.tags.join(', ')],
  ['Gameplay video',details.youtubeUrl],['Release notes',details.releaseNotes]
 ];
 return <section className="holo-card-subtle space-y-3 rounded-2xl p-4 text-sm">
  <div className="space-y-1">
   <h4 className="break-words text-base font-semibold">{details.title}</h4>
   <p className="whitespace-pre-wrap break-words">{details.description}</p>
  </div>
  {publicationId&&<GameId id={publicationId}/>}
  <dl className="grid grid-cols-2 gap-3 border-t border-slate-400/25 pt-3">
   {fields.map(([label,value],i)=><div key={label} className={i>=6?'col-span-2 min-w-0':'min-w-0'}>
    <dt className="text-xs font-medium text-slate-500 dark:text-slate-400">{label}</dt>
    <dd className="mt-0.5 whitespace-pre-wrap break-words">{value}</dd>
   </div>)}
  </dl>
 </section>;
}
