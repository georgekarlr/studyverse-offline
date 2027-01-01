// One visibility subscription shared by recovery, warmup and managed work.
export const VISIBILITY_SOURCE=String.raw`
  let syncVisibility;
  // One browser visibility snapshot per guest. A tab switch or a cached
  // page restore resets each application's clocks together, even with
  // several loops. Input, simulation and rendering read only the snapshot.
  const visibilityObservers=new Set();
  function readHidden(){return typeof document!=='undefined' && !!document.hidden;}
  let pageHidden=readHidden();
  function refreshVisibility(restored){
    pageHidden=readHidden();
    syncVisibility?.();
    if (visibilityObservers.size) for (const notify of Array.from(visibilityObservers)) {
      if (visibilityObservers.has(notify)) try {notify(restored);} catch (_e) {}
    }
  }
  function visibilityChanged(){refreshVisibility(false);}
  function pageShown(event){if (event.persisted) refreshVisibility(true);}
  if (typeof document!=='undefined') document.addEventListener?.('visibilitychange',visibilityChanged);
  if (typeof window!=='undefined') window.addEventListener?.('pageshow',pageShown);
  registerGlobalCleanup?.(()=>{
    if (typeof document!=='undefined') document.removeEventListener?.('visibilitychange',visibilityChanged);
    if (typeof window!=='undefined') window.removeEventListener?.('pageshow',pageShown);
    visibilityObservers.clear();
  });
`;

// Shared only by SDKs that actually own resources or simulation work.
export const BACKGROUND_SOURCE=String.raw`
  function bindingFor(app) {
    return activeBinding?.app===app ? activeBinding : null;
  }
  let activeBinding=null;
  ${VISIBILITY_SOURCE}
  syncVisibility=()=>{
    if (pageHidden) idleResources?.sweep(true);
    else if (!gameplayPaused) for (const resume of backgroundObservers) resume();
    activeBinding?.visibilityChanged();
  };
  // Optional work follows changes in gameplay activity, never the frame tick.
  const backgroundObservers=new Set();
  let gameplayPaused=false;
  function syncBackground(){
    gameplayPaused=hostPaused || !!activeBinding?.idle;
    if (typeof __syncAssetTurns==='function') __syncAssetTurns(gameplayPaused);
    if (!gameplayPaused) for (const resume of backgroundObservers) resume();
  }
  // Only suspend SDK-managed work. Native updates, manual draw requests and
  // the game's own pause flags remain under their existing owners.
  if (typeof __menuPause!=='undefined') {
    function menuChanged(paused){
      if (hostPaused===paused) return;
      hostPaused=paused;
      syncBackground();
      if (typeof resetAdaptation==='function') resetAdaptation();
      activeBinding?.reset();
    }
    __menuPause.changed=menuChanged;
    menuChanged(__menuPause.active);
    registerGlobalCleanup?.(()=>{if (__menuPause.changed===menuChanged) __menuPause.changed=null;});
  }
  function soleApp() {
    return activeBinding?.app;
  }
`;
