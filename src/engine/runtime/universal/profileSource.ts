export const LAUNCH_HINTS = String.raw`
  var launchHints = typeof window === 'object' && typeof window.name === 'string'
    ? /^sv-game:(default|low-power|high-performance):(warm|cold)(?::quiet)?$/.exec(window.name) : null;
  var gameModeEnabled = !!launchHints;
  var gamePower = launchHints && launchHints[1]!=='default' ? launchHints[1] : null;
  var gameRelief = false;
`;

export const LOD_SCALE={low:1.5,medium:1.15,high:1} as const;

// Also used by asset-only streams before a managed graphics profile is available.
export const DEVICE_TIER = String.raw`
  function __deviceTier(cores,ram,limited) {
    // A quad-core phone with little memory can be CPU-bound even at a low render scale.
    if (limited || (cores>0 && (cores<=2 || (cores<=4 && ram>0 && ram<=4)))) return 'low';
    return ram>=8 && cores>=6 ? 'high' : 'medium';
  }
`;

export const PROFILE_READERS = String.raw`
  // An advisory starting point without allocating a probe GL context.
  var performanceProfiles = Object.freeze({
    low: Object.freeze({tier:'low',particleScale:0.5,shadowInterval:3,farAnimationInterval:4,lodScale:${LOD_SCALE.low}}),
    medium: Object.freeze({tier:'medium',particleScale:0.75,shadowInterval:2,farAnimationInterval:3,lodScale:${LOD_SCALE.medium}}),
    high: Object.freeze({tier:'high',particleScale:1,shadowInterval:1,farAnimationInterval:2,lodScale:${LOD_SCALE.high}})
  });
  const profileListeners=new Set();
  function refreshProfile(){
    const profile=getPerformanceProfile();
    if (typeof __setLodScale==='function') __setLodScale(profile.lodScale);
    if (!profileListeners.size) return;
    profileListeners.forEach(function(fn){try {fn(profile);} catch (_e) {}});
  }
  ${DEVICE_TIER}
  var deviceTier;
  function defaultPerformanceTier() {
    return deviceTier ??= __deviceTier(hardwareConcurrency,deviceMemoryGiB,workingSetLimit()<=67108864);
  }
  function getPerformanceProfile() {
    var requested=graphicsModes[graphicsMode].tier;
    var lower=gameRelief || memoryPressure || gamePower==='low-power';
    return performanceProfiles[requested || (lower ? 'low' : defaultPerformanceTier())];
  }
  if (typeof __setLodScale==='function') __setLodScale(getPerformanceProfile().lodScale);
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
