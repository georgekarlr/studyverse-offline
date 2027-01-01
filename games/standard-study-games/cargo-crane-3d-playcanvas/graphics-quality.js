import {getPerformanceProfile} from 'studyverse/sdk';
const presets={
  Auto:{scale:1,lod:24},Low:{scale:.55,lod:48},Medium:{scale:.75,lod:28},
  High:{scale:1,lod:14},Ultra:{scale:1,lod:6}
};
export function createGraphicsControl(root){
  const select=root.querySelector('[data-graphics-quality]');
  const report=root.querySelector('[data-graphics-report]');
  let next=0,lastMode,lastProfile,config;
  function frame(){
    const mode=select?.value||'Auto';
    const profile=mode==='Auto'?getPerformanceProfile():null;
    if(mode!==lastMode||profile!==lastProfile){
      lastMode=mode;lastProfile=profile;
      const preset=presets[mode]||presets.Auto,low=mode==='Low'||profile?.tier==='low';
      config={scale:preset.scale,lod:low?Infinity:preset.lod*(profile?.lodScale??1),
        texture:!low,pixels:low?1050000:2100000};
    }
    return config;
  }
  function publish(kind,view,stats,start){
    const now=performance.now();
    if(now<next)return;
    next=now+600;
    const cpu=Math.max(0,now-start);
    if(report)report.textContent=['PlayCanvas',kind==='webgpu'?'WebGPU':'WebGL 2',
      view.width+' × '+view.height,stats.groups+' batches',stats.triangles+' triangles',
      cpu.toFixed(1)+' ms scene preparation'].join(' · ');
  }
  return {frame,publish};
}
