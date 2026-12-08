import {useCallback,useEffect,useRef,useState} from 'react';

/** Presentation only. Never owns a guest, game attempt, or study state.
 * Request native fullscreen solely from the trusted host's user action.
 * CSS immersive mode remains active if the API is unavailable or rejects. */
export function useImmersivePresentation<T extends HTMLElement=HTMLDivElement>(enabled=true){
  const root=useRef<T>(null);
  const [nativeFullscreen,setNativeFullscreen]=useState(false);
  const [fullscreenNotice,setFullscreenNotice]=useState('');
  useEffect(()=>{
    if(!enabled)return;
    const element=root.current;
    const html=document.documentElement;
    const x=window.scrollX,y=window.scrollY;
    html.classList.add('immersive-game-active');
    window.scrollTo(0,0);
    const change=()=>setNativeFullscreen(Boolean(document.fullscreenElement && (document.fullscreenElement===element || document.fullscreenElement===html)));
    document.addEventListener('fullscreenchange',change);
    change();
    return()=>{
      document.removeEventListener('fullscreenchange',change);
      html.classList.remove('immersive-game-active');
      if(element&&document.fullscreenElement===element)void document.exitFullscreen?.().catch(()=>{});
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
      if(document.fullscreenElement===element || document.fullscreenElement===document.documentElement){await document.exitFullscreen();return;}
      if(document.fullscreenElement){setFullscreenNotice('Exit the other fullscreen view first.');return;}
      if(!document.fullscreenEnabled||typeof element.requestFullscreen!=='function'||typeof document.exitFullscreen!=='function')throw Error('Unavailable');
      await element.requestFullscreen({navigationUI:'hide'});
      if(!element.isConnected&&document.fullscreenElement===element)await document.exitFullscreen();
    }catch{
      setFullscreenNotice('Device fullscreen unavailable. The game still uses the available screen.');
    }
  },[enabled]);
  return {root,nativeFullscreen:enabled&&nativeFullscreen,fullscreenNotice,toggleFullscreen,
    fullscreenSupported:typeof document!=='undefined'&&Boolean(document.fullscreenEnabled)};
}
