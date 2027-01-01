/** Standalone controls send menu changes to the current launch. */
export const STANDALONE_PRESENTATION_CSS=`
*{box-sizing:border-box}html,body{margin:0;width:100%;height:100%;overflow:hidden;overscroll-behavior:none}
body{font:16px system-ui,sans-serif;background:#0f172a;color:#f8fafc}
#sv-standalone-root{position:fixed;inset:0;width:100%;height:100vh;height:100dvh;overflow:hidden;background:#081121;color:#f8fafc}
#sv-standalone-root:fullscreen{width:100%;height:100%}
#sv-session-stage,#sv-adv-stage,#sv-ind-stage{position:absolute;inset:0;width:100%;height:100%;min-width:0;min-height:0;overflow:hidden}
#sv-session-stage iframe,#sv-adv-stage iframe,#sv-ind-stage iframe{min-height:0!important;display:block;width:100%;height:100%;border:0}
h1,h2,p{margin:0;overflow-wrap:anywhere}h1{font-size:1.1rem}
button,select{font:inherit;color:inherit;background:#1e293b;border:1px solid #64748b;border-radius:8px;padding:.55rem .7rem;max-width:100%;min-height:44px}
button:disabled{opacity:.45}button:focus-visible,select:focus-visible{outline:2px solid #818cf8;outline-offset:2px}
.controls{display:flex;flex-wrap:wrap;gap:8px}
#sv-standalone-menu-open{position:absolute;z-index:2;right:max(6px,env(safe-area-inset-right,0px));top:50%;transform:translateY(-50%);background:#0b172bea;font-size:.8rem}
#sv-standalone-menu{position:fixed;inset:0;margin:auto;width:min(540px,calc(100% - 24px));max-height:calc(100vh - 24px);max-height:calc(100dvh - 24px);padding:max(12px,env(safe-area-inset-top,0px)) max(12px,env(safe-area-inset-right,0px)) max(12px,env(safe-area-inset-bottom,0px)) max(12px,env(safe-area-inset-left,0px));overflow:auto;overscroll-behavior:contain;color:#f8fafc;background:#0f172a;border:1px solid #64748b;border-radius:16px}
#sv-session-defeat{position:fixed;inset:0;margin:auto;width:min(420px,calc(100% - 24px));max-height:calc(100dvh - 24px);overflow:auto;padding:24px;color:#f8fafc;background:#0f172a;border:1px solid #64748b;border-radius:16px;text-align:center}#sv-session-defeat[open]{display:grid;justify-items:center;gap:16px}#sv-session-defeat button{min-width:112px;background:#4f46e5}#sv-session-defeat::backdrop{background:#020617b3}
#sv-standalone-menu::backdrop{background:#020617a8}#sv-standalone-menu[open]{display:grid;gap:10px}
#sv-standalone-menu p{font-size:.875rem}#sv-session-confirm,#sv-session-review,#sv-adv-review{display:grid;gap:8px}[hidden]{display:none!important}
@media(orientation:landscape) and (max-height:500px){#sv-standalone-menu{width:min(720px,calc(100% - 24px));gap:6px}#sv-standalone-menu h1{font-size:1rem}}
`;
export function standalonePresentationMarkup(stageId:'sv-session-stage'|'sv-adv-stage'|'sv-ind-stage',trustedMenuMarkup:string){
  return '<main id="sv-standalone-root"><div id="'+stageId+'"></div><button id="sv-standalone-menu-open" type="button" aria-label="Game menu" aria-haspopup="dialog">Game menu</button><dialog id="sv-standalone-menu" aria-label="Game controls"><div class="controls"><button type="button" id="sv-standalone-resume">Resume Game</button><button type="button" id="sv-standalone-fullscreen">Device fullscreen</button></div><p id="sv-standalone-fullscreen-notice" role="status" hidden></p>'+trustedMenuMarkup+'</dialog></main>';
}
export function installStandalonePresentation(){
  const root=document.getElementById('sv-standalone-root');
  const menu=document.getElementById('sv-standalone-menu') as HTMLDialogElement|null;
  const opener=document.getElementById('sv-standalone-menu-open') as HTMLButtonElement|null;
  const resume=document.getElementById('sv-standalone-resume') as HTMLButtonElement|null;
  const fullscreen=document.getElementById('sv-standalone-fullscreen') as HTMLButtonElement|null;
  const notice=document.getElementById('sv-standalone-fullscreen-notice');
  function open(){if(menu&&!menu.open){if(typeof menu.showModal==='function')menu.showModal();else menu.setAttribute('open','');}}
  function close(){if(menu?.open){if(typeof menu.close==='function')menu.close();else menu.removeAttribute('open');}}
  if(opener)opener.onclick=open;
  if(resume)resume.onclick=close;
  if(root&&fullscreen){
    fullscreen.hidden=!document.fullscreenEnabled||typeof root.requestFullscreen!=='function';
    const sync=()=>{fullscreen.textContent=document.fullscreenElement===root?'Exit device fullscreen':'Device fullscreen';};
    document.addEventListener('fullscreenchange',sync);sync();
    fullscreen.onclick=async()=>{
      if(notice){notice.hidden=true;notice.textContent='';}
      close();
      try{
        if(document.fullscreenElement===root)await document.exitFullscreen();
        else if(document.fullscreenEnabled&&root.requestFullscreen)await root.requestFullscreen();
        else throw Error('Fullscreen unavailable');
      }catch{
        if(notice){notice.textContent='Device fullscreen unavailable. The game still uses the available screen.';notice.hidden=false;}
        open();
      }
    };
  }
  // One observer per launch covers dialog buttons, Escape, fullscreen failures
  // and the handoff from the session menu to the defeat confirmation.
  function bind(frame:HTMLIFrameElement,token:string,version:number,blocking?:HTMLDialogElement,onChange?:(paused:boolean)=>void) {
    let paused=false;
    function send(){
      frame.contentWindow?.postMessage({type:'STUDYVERSE_GAME_MENU',token,version,paused},'*');
    }
    function sync(){
      const next=Boolean(menu?.open || blocking?.open);
      if (next===paused) return;
      paused=next;
      send();
      onChange?.(paused);
    }
    function loaded(){if(paused)send();}
    const observer=new MutationObserver(sync);
    for (const dialog of [menu,blocking]) {
      if (dialog) observer.observe(dialog,{attributes:true,attributeFilter:['open']});
    }
    frame.addEventListener('load',loaded);
    sync();
    return ()=>{observer.disconnect();frame.removeEventListener('load',loaded);};
  }
  return {open,close,bind};
}
