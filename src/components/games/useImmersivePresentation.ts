import {canPresent,fullscreenElement,leavePresentation,present,systemFullscreen,watchPresentation} from '../../pwa/presentation';
import {useCallback,useEffect,useRef,useState} from 'react';

/** Presentation only. Never owns a guest, game attempt, or study state.
 * Request native fullscreen solely from the trusted host's user action.
 * CSS immersive mode remains active if the API is unavailable or rejects. */
export function useImmersivePresentation<T extends HTMLElement=HTMLDivElement>(enabled=true){
  const root=useRef<T>(null);
  const [system,setSystem]=useState(systemFullscreen);
  const [nativeFullscreen,setNativeFullscreen]=useState(false);
  const [fullscreenNotice,setFullscreenNotice]=useState('');
  useEffect(()=>{
    if(!enabled)return;
    const element=root.current;
    const html=document.documentElement;
    const x=window.scrollX,y=window.scrollY;
    html.classList.add('immersive-game-active');
    window.scrollTo(0,0);
    const change=()=>{
      const current=fullscreenElement();
      setSystem(systemFullscreen());
      setNativeFullscreen(Boolean(current && (current===element || current===html)));
    };
    const stop=watchPresentation(change);
    change();
    return()=>{
      stop();
      html.classList.remove('immersive-game-active');
      if(element&&fullscreenElement()===element)void leavePresentation().catch(()=>{});
      window.scrollTo(x,y);
    };
  },[enabled]);
  const toggleFullscreen=useCallback(async()=>{
    const element=root.current;
    if(!enabled||!element)return;
    try{
      setFullscreenNotice('');
      // App fullscreen already covers this game. Exit it only on explicit user action;
      // unmount cleanup above still exits only a fullscreen element owned by this host.
      if(fullscreenElement()===element || fullscreenElement()===document.documentElement){await leavePresentation();return;}
      if(fullscreenElement()){setFullscreenNotice('Exit the other fullscreen view first.');return;}
      if(!canPresent())throw Error('Unavailable');
      await present(element);
      if(!element.isConnected&&fullscreenElement()===element)await leavePresentation();
    }catch{
      setFullscreenNotice('Device fullscreen unavailable. The game still uses the available screen.');
    }
  },[enabled]);
  return {root,nativeFullscreen:enabled&&nativeFullscreen,fullscreenNotice,toggleFullscreen,
    fullscreenSupported:typeof document!=='undefined'&&!system&&canPresent()};
}
