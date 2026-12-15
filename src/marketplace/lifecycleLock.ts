/** Browser-local cross-tab coordination for managed generation mutations
 * and recovery writes only. Fail closed for managed operations on browsers
 * lacking Web Locks; ordinary local games keep their existing behavior.
 * SQLite CAS remains the durable source of truth; this lock is not a DB.
 */
export async function withManagedLifecycleLock<T>(owner:string,mode:'shared'|'exclusive',work:()=>Promise<T>):Promise<T>{
 if(typeof navigator==='undefined'||!navigator.locks)throw new Error('Managed games require browser storage coordination support.');
 return navigator.locks.request('studyverse:marketplace:lifecycle:'+owner,{mode},()=>work());
}

/** Ordinary restores can still run without Web Locks when the staged database
 * has no managed generations. When available, acquire the same locks even
 * for an empty library so first installation cannot race a restore. */
export async function withLibraryRestoreCoordination<T>(owner:string|null,work:(managedLockHeld:boolean)=>Promise<T>):Promise<T>{
 if(!owner||typeof navigator==='undefined'||!navigator.locks)return work(false);
 return withManagedPlaybackMutation(owner,()=>withManagedLifecycleLock(owner,'exclusive',()=>work(true)));
}

/** Separate lock from checkpoint coordination: a player can save while
 * holding its shared playback lease. Retirement never queues behind a run.
 */
function playbackKey(owner:string):string{return 'studyverse:marketplace:playback:'+owner;}
export async function withManagedPlaybackMutation<T>(owner:string,work:()=>Promise<T>):Promise<T>{
 if(typeof navigator==='undefined'||!navigator.locks)throw new Error('Managed games require browser storage coordination support.');
 return navigator.locks.request(playbackKey(owner),{mode:'exclusive',ifAvailable:true},lock=>{
  if(!lock)throw new Error('Close the active managed game in every StudyVerse tab before changing installations.');
  return work();
 });
}
export async function acquireManagedPlayback(owner:string,signal:AbortSignal):Promise<()=>void>{
 if(typeof navigator==='undefined'||!navigator.locks)throw new Error('Managed games require browser storage coordination support.');
 return new Promise((resolve,reject)=>{
  if(signal.aborted){reject(signal.reason??new DOMException('Aborted','AbortError'));return;}
  void navigator.locks.request(playbackKey(owner),{mode:'shared',ifAvailable:true},async lock=>{
   if(!lock)throw new Error('A managed installation is changing. Reopen the game when ready.');
   if(signal.aborted)throw signal.reason??new DOMException('Aborted','AbortError');
   await new Promise<void>(release=>{
    const close=()=>{signal.removeEventListener('abort',close);release();};
    signal.addEventListener('abort',close,{once:true});
    resolve(close);
    if(signal.aborted)close();
   });
  }).catch(reject);
 });
}
