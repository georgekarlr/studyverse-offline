import { useCallback, useEffect, useRef, type RefObject } from 'react';
import { injectViewportBridgeIntoHtml } from '../../engine/runtime/prepareRuntime';

export interface GameStageSize { width: number; height: number }
export type GameDevicePreset = 'full' | 'small' | 'mobile' | 'large' | 'landscape' | 'tablet' | 'desktop' | 'custom';
export const GAME_DEVICE_PRESETS: Record<Exclude<GameDevicePreset,'full'|'custom'>,GameStageSize> = {
  small:{width:320,height:568},mobile:{width:390,height:844},large:{width:430,height:932},
  landscape:{width:844,height:390},tablet:{width:768,height:1024},desktop:{width:1440,height:900},
};
export const clampPreviewDimension=(value:number)=>Math.min(2560,Math.max(240,Math.round(value)||390));

// Only non-sensitive presentation data crosses this bridge; no grading state or answer keys.
export function withGameViewportBridge(html:string,token:string):string {
  return injectViewportBridgeIntoHtml(html, token);
}
export function useGameViewport(frame:RefObject<HTMLIFrameElement|null>,token:string,immersive:boolean) {
  const probe=useRef<HTMLDivElement>(null);
  const send=useCallback(()=>{
    const style=probe.current?getComputedStyle(probe.current):null;
    const inset=(v:string|undefined)=>Math.min(160,Math.max(0,parseFloat(v||'0')||0));
    const safeArea=immersive?{top:inset(style?.paddingTop),right:inset(style?.paddingRight),bottom:inset(style?.paddingBottom),left:inset(style?.paddingLeft)}:{top:0,right:0,bottom:0,left:0};
    frame.current?.contentWindow?.postMessage({type:'STUDYVERSE_VIEWPORT',token,safeArea},'*');
  },[frame,token,immersive]);
  useEffect(()=>{
    const observer=typeof ResizeObserver==='function'?new ResizeObserver(send):null;
    if(frame.current)observer?.observe(frame.current);
    if(probe.current)observer?.observe(probe.current);
    window.addEventListener('resize',send);
    window.visualViewport?.addEventListener('resize',send);
    send();
    return()=>{observer?.disconnect();window.removeEventListener('resize',send);window.visualViewport?.removeEventListener('resize',send);};
  },[send,frame]);
  return {probe,send};
}
