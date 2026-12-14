/** Browser-local cross-tab coordination for managed generation mutations
 * and recovery writes only. Fail closed for managed operations on browsers
 * lacking Web Locks; ordinary local games keep their existing behavior.
 * SQLite CAS remains the durable source of truth; this lock is not a DB.
 */
export async function withManagedLifecycleLock<T>(owner:string,mode:'shared'|'exclusive',work:()=>Promise<T>):Promise<T>{
 if(typeof navigator==='undefined'||!navigator.locks)throw new Error('Managed games require browser storage coordination support.');
 return navigator.locks.request('studyverse:marketplace:lifecycle:'+owner,{mode},()=>work());
}
