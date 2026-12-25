import {useEffect,useState,useSyncExternalStore} from 'react';
import {beginGameMode,getGameMode,subscribeGameMode} from '../../runtime/gameMode';

export const useGameModeOptions = () => useSyncExternalStore(subscribeGameMode,getGameMode,getGameMode);
export const supportsScreenLock = () => typeof navigator!=='undefined' && typeof navigator.wakeLock?.request==='function';

export function useGameMode(playing:boolean) {
  const options=useGameModeOptions();
  const [awake,setAwake]=useState(false);
  const active=playing && options.enabled;
  useEffect(()=>{ if(active) return beginGameMode(); },[active]);
  useEffect(()=>{
    setAwake(false);
    if (!active || !options.awake || !supportsScreenLock()) return;
    let generation=0;
    let lock: WakeLockSentinel | undefined;
    let pending=false;
    function release() {
      generation++;
      pending=false;
      const previous=lock;
      lock=undefined;
      if (previous) void previous.release().catch(()=>{});
    }
    function suspend() {
      release();
      setAwake(false);
    }
    async function acquire() {
      if (document.visibilityState!=='visible' || pending || lock) return;
      const ticket=++generation;
      pending=true;
      try {
        const next=await navigator.wakeLock.request('screen');
        if (ticket!==generation || document.hidden || next.released) {
          await next.release();
          return;
        }
        lock=next;
        setAwake(true);
        next.addEventListener('release',()=>{
          if (lock===next) {lock=undefined;setAwake(false);}
        },{once:true});
      } catch { /* Browser or system battery policy takes precedence. */ }
      finally { if(ticket===generation) pending=false; }
    }
    const sync=()=>{if(document.hidden) suspend(); else void acquire();};
    document.addEventListener('visibilitychange',sync);
    window.addEventListener('pagehide',suspend);
    window.addEventListener('pageshow',sync);
    sync();
    return ()=>{
      document.removeEventListener('visibilitychange',sync);
      window.removeEventListener('pagehide',suspend);
      window.removeEventListener('pageshow',sync);
      release();
    };
  },[active,options.awake]);
  return {options,awake};
}
