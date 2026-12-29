// Only a loop with no running application needs a browser clock. Release
// the clock completely when the loop adopts PlayCanvas or stops.
export const BROWSER_CLOCK_SOURCE = String.raw`
  function browserFrameClock(frame,maxDt) {
    let request=null, previous=null;
    function draw(now) {
      if (request===null) return;
      request=null;
      const dt=previous===null ? 0 : Math.min(maxDt,Math.max(0,(now-previous)/1000));
      previous=now;
      frame(dt,now);
    }
    return {
      schedule(){if (request===null) request=requestAnimationFrame(draw);},
      reset(){previous=null;},
      cancel(){
        if (request!==null) cancelAnimationFrame(request);
        request=previous=null;
      }
    };
  }
`;

// Standalone HTML activities have no PlayCanvas SoundManager. Never create
// a second context once PlayCanvas has been loaded, even for a silent app.
export const BROWSER_AUDIO_SOURCE = String.raw`
  function standaloneAudioContext() {
    if (playCanvasLoaded || typeof window==='undefined') return null;
    const Ctor=window.AudioContext || window.webkitAudioContext;
    return Ctor ? new Ctor() : null;
  }
`;
