import {queryWorkerBuildId} from './updateManager';

const rootScope=()=>new URL('/',window.location.origin).href;
function workers(reg:ServiceWorkerRegistration):ServiceWorker[]{
  return [reg.active,reg.waiting,reg.installing].filter((w):w is ServiceWorker=>w!==null);
}
export function isRootRegistration(reg:ServiceWorkerRegistration):boolean{
  return reg.scope===rootScope();
}

export async function findCanonicalRegistration():Promise<ServiceWorkerRegistration|null>{
  const existing=(await navigator.serviceWorker.getRegistrations()).find(isRootRegistration);
  if(!existing)return null;
  // Reuse the exact root registration on every refresh. Only a missing or
  // legacy script requires register(); a different scope is not canonical.
  const newest=existing.installing??existing.waiting??existing.active;
  return newest?.scriptURL===new URL('/sw.js',window.location.origin).href &&
    existing.updateViaCache==='none'?existing:null;
}

/** Only positively identify StudyVerse registrations. Unknown same-origin
 * workers may belong to other applications; never unregister those blindly. */
export async function inspectStudyVerseRegistrations(){
  const registrations=await navigator.serviceWorker.getRegistrations();
  const identified=await Promise.all(registrations.map(async reg=>{
    if(new URL(reg.scope).origin!==window.location.origin)return null;
    const candidates=workers(reg);
    if(candidates.some(worker=>{
      const url=new URL(worker.scriptURL);
      return url.origin===window.location.origin && url.pathname==='/sw.js';
    }))return reg;
    // Older scripts can identify themselves through the existing build protocol.
    for(const worker of candidates){
      if(await queryWorkerBuildId(worker))return reg;
    }
    return null;
  }));
  return identified.filter((reg):reg is ServiceWorkerRegistration=>reg!==null);
}

function requestConsolidation(worker:ServiceWorker,claim:boolean):Promise<void>{
  return new Promise((resolve,reject)=>{
    const channel=new MessageChannel();
    let settled=false;
    const finish=(error?:string)=>{
      if(settled)return;
      settled=true;
      window.clearTimeout(timer);
      channel.port1.close();
      if(error)reject(new Error(error));else resolve();
    };
    const timer=window.setTimeout(()=>finish('The offline worker could not confirm safe registration cleanup.'),10000);
    channel.port1.onmessage=event=>{
      if(event.data?.type!=='STUDYVERSE_CONSOLIDATION_RESULT')return;
      if(event.data.ok===true)finish();
      else finish(event.data.reason==='other_clients'
        ? 'Save your work and close all other StudyVerse tabs and installed windows before repairing.'
        : 'The offline worker could not confirm safe registration cleanup.');
    };
    try{worker.postMessage({type:'STUDYVERSE_CONSOLIDATE',claim},[channel.port2]);}
    catch{finish('Unable to contact the verified offline worker.');}
  });
}

/** Called only after an explicit checkpoint flush and verified root activation.
 * Unregister registrations, not caches or user data. Same-scope worker versions
 * are already replaced by the browser lifecycle; never unregister the root. */
export async function consolidateStudyVerseRegistrations(
  canonical:ServiceWorkerRegistration,active:ServiceWorker,protect:()=>Promise<void>
):Promise<number>{
  const assertRoot=()=>{
    if(!isRootRegistration(canonical)||canonical.active!==active||active.state!=='activated')
      throw new Error('The verified root worker changed during repair.');
  };
  assertRoot();
  const found=await inspectStudyVerseRegistrations();
  const legacy=found.filter(reg=>!isRootRegistration(reg));
  if(legacy.length){
    await protect();
    await requestConsolidation(active,false);
    for(const old of legacy){
      assertRoot();
      await requestConsolidation(active,false);
      // Check the registration is still the same identified legacy scope.
      const current=(await inspectStudyVerseRegistrations()).find(reg=>reg.scope===old.scope);
      if(current&&!isRootRegistration(current)){
        await protect();
        await requestConsolidation(active,false);
        if(!await current.unregister())throw new Error('An old offline registration could not be retired. Try repair again.');
      }
    }
  }
  assertRoot();
  const remaining=await inspectStudyVerseRegistrations();
  if(remaining.some(reg=>!isRootRegistration(reg)))throw new Error('An obsolete StudyVerse registration is still present. Try repair again.');
  const match=await navigator.serviceWorker.getRegistration(window.location.href);
  if(!match||!isRootRegistration(match)||match.active!==active)
    throw new Error('Another service worker still matches this page. No unrelated registration was removed.');
  if(navigator.serviceWorker.controller!==active){
    await protect();
    await requestConsolidation(active,true);
  }
  return remaining.length;
}
