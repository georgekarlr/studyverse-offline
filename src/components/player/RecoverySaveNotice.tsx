import React from 'react';
import { RecoveryConflictError } from '../../persistence/recoveryStore';

/** Friendly, non-diagnostic feedback; keep the live study runtime mounted. */
export function recoverySaveMessage(error: unknown): string {
  return error instanceof RecoveryConflictError
    ? 'Another StudyVerse window has newer saved progress. Finish your current study or reopen the saved session before relying on recovery.'
    : 'Current progress could not be protected on this device. Keep this session open and retry saving.';
}

export function RecoverySaveNotice({message,onRetry,immersive=false}:{
  message:string|null;onRetry:()=>void;immersive?:boolean;
}){
  if(!message)return null;
  return <div role="alert" className={(immersive?'absolute z-20 left-1/2 -translate-x-1/2 top-[max(3rem,var(--app-safe-top))] w-[min(90%,28rem)] ':'mx-4 my-2 ')+'rounded-xl border border-amber-400/60 bg-amber-50 text-amber-950 dark:bg-amber-950 dark:text-amber-100 p-3 text-sm shadow-sm'}>
    <p>{message}</p>
    <button type="button" className="holo-btn-secondary mt-2 min-h-11 rounded-lg px-3 py-1 text-xs font-semibold" onClick={onRetry}>Retry recovery save</button>
  </div>;
}
