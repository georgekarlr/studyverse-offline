export const LAUNCH_HINTS = String.raw`
  var launchHints = typeof window === 'object' && typeof window.name === 'string'
    ? /^sv-game:(default|low-power|high-performance):(warm|cold)(?::quiet)?$/.exec(window.name) : null;
  var gameModeEnabled = !!launchHints;
  var gamePower = launchHints && launchHints[1]!=='default' ? launchHints[1] : null;
  var gameRelief = false;
`;

export const PROFILE_READERS = String.raw`
  // An advisory starting point without allocating a probe GL context.
  var performanceProfiles = Object.freeze({
    low: Object.freeze({tier:'low',particleScale:0.5,shadowInterval:3,farAnimationInterval:4,lodScale:1.5}),
    medium: Object.freeze({tier:'medium',particleScale:0.75,shadowInterval:2,farAnimationInterval:3,lodScale:1.15}),
    high: Object.freeze({tier:'high',particleScale:1,shadowInterval:1,farAnimationInterval:2,lodScale:1})
  });
  const profileListeners=new Set();
  function refreshProfile(){
    if (!profileListeners.size) return;
    const profile=getPerformanceProfile();
    profileListeners.forEach(function(fn){try {fn(profile);} catch (_e) {}});
  }
  var deviceTier;
  function defaultPerformanceTier() {
    if (!deviceTier) {
      const small=(hardwareConcurrency>0 && hardwareConcurrency<=2) || workingSetLimit()<=67108864;
      deviceTier=small ? 'low' : deviceMemoryGiB>=8 && hardwareConcurrency>=6 ? 'high' : 'medium';
    }
    return deviceTier;
  }
  function getPerformanceProfile() {
    var requested=graphicsModes[graphicsMode].tier;
    var lower=gameRelief || memoryPressure || gamePower==='low-power';
    return performanceProfiles[requested || (lower ? 'low' : defaultPerformanceTier())];
  }

`;

export const GRAPHICS_MODES = String.raw`
  var graphicsModes = {
    auto: {fps:0,scale:1,tier:null},
    battery: {fps:30,scale:0.6,tier:'low'},
    performance: {fps:30,scale:0.75,tier:'low'},
    balanced: {fps:60,scale:0.9,tier:'medium'},
    high: {fps:60,scale:1,tier:'high'},
    ultra: {fps:120,scale:1,tier:'high'}
  };
`;

// Projects using only advisory tiers do not need render controls, effects,
// managed devices, a frame loop or GPU telemetry.
export function advisorySource(resources:boolean) {
  return String.raw`
  ${LAUNCH_HINTS}
  ${GRAPHICS_MODES}
  let graphicsMode='auto';
  ${resources ? 'let hostPaused=false, frameReports=hostTelemetry;' : 'let memoryPressure=false;'}
  ${PROFILE_READERS}
  function receiveTier(event){
    if (window.parent===window || event.source!==window.parent ||
        event.data?.type!=='STUDYVERSE_GRAPHICS_PRESET' || !event.ports?.[0]) return;
    const {mode}=event.data, port=event.ports[0];
    if (typeof mode==='string' && Object.hasOwn(graphicsModes,mode)) {
      if (graphicsMode!==mode) {
        graphicsMode=mode;
        refreshProfile();
      }
      ${resources ? `
      if (hostPaused!==(event.data.suspended===true)) {
        hostPaused=event.data.suspended===true;
        syncBackground();
      }
      frameReports=hostTelemetry && event.data.profileGpu===true && !hostPaused;
      if (!frameReports) cancelMemoryReport();
      if (typeof __setAssetReports==='function') __setAssetReports(frameReports);
      ` : ''}
    }
    port.postMessage({status:'unsupported'});
    port.close();
  }
  if (typeof window!=='undefined' && window.addEventListener) {
    window.addEventListener('message',receiveTier);
    registerGlobalCleanup?.(()=>{
      window.removeEventListener('message',receiveTier);
      profileListeners.clear();
    });
  }
`;
}
