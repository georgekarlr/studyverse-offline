import React from 'react';
import {GAME_DEVICE_PRESETS,clampPreviewDimension,type GameDevicePreset,type GameStageSize} from '../games/gameViewport';

export function resolveLiveTestSize(preset:GameDevicePreset,custom:GameStageSize):GameStageSize|undefined{
  return preset==='full'?undefined:preset==='custom'?custom:GAME_DEVICE_PRESETS[preset];
}
export function LiveTestViewportControls({id,preset,customSize,onPreset,onCustomSize,onRotate}:{id:string;preset:GameDevicePreset;customSize:GameStageSize;onPreset:(preset:GameDevicePreset)=>void;onCustomSize:(size:GameStageSize)=>void;onRotate?:()=>void}){
  const size=resolveLiveTestSize(preset,customSize);
  return <div className="flex min-w-0 flex-wrap items-center gap-1">
    <label className="sr-only" htmlFor={id}>Device viewport</label>
    <select id={id} value={preset} onChange={e=>onPreset(e.target.value as GameDevicePreset)} className="holo-input rounded-lg px-2 py-1 text-xs max-w-full">
      <option value="full">Available space</option><option value="small">Small phone · 320×568</option><option value="mobile">Phone · 390×844</option><option value="large">Large phone · 430×932</option><option value="landscape">Landscape · 844×390</option><option value="tablet">Tablet · 768×1024</option><option value="desktop">Desktop · 1440×900</option><option value="custom">Custom viewport</option>
    </select>
    {preset==='custom'&&(['width','height'] as const).map(axis=><label key={axis} className="text-xs capitalize">{axis} <input key={axis+'-'+customSize[axis]} aria-label={'Preview '+axis} type="number" min={240} max={2560} defaultValue={customSize[axis]} onBlur={e=>{const value=clampPreviewDimension(Number(e.target.value));e.target.value=String(value);onCustomSize({...customSize,[axis]:value});}} className="holo-input w-20 rounded-lg px-2 py-1" onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();e.currentTarget.blur();}}}/></label>)}
    {onRotate&&size&&<button type="button" className="holo-btn-secondary rounded-lg px-2 py-1 text-xs font-medium" onClick={onRotate}>Rotate viewport</button>}
  </div>;
}
