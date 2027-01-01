import {answerKeyboardSource} from './answerKeyboard';
import { GUEST_MENU_SOURCE } from './universal/sandboxBootstrap';

/** Standard exported documents also run as imported sandbox guests. Scope
 * presentation to the top-level standalone document; never grant permissions
 * to the imported guest. Keep authored HTML layout and allow legacy scrolling. */
export const STANDARD_STANDALONE_CSS=`
html.sv-standalone,html.sv-standalone body{margin:0!important;padding:0!important;width:100%;min-height:100%;min-height:100dvh}
html.sv-standalone:not(.sv-html-entry) #game-root{width:100%;min-height:100vh;min-height:100dvh;overflow-wrap:anywhere;box-sizing:border-box}
html.sv-standalone #sv-standard-menu-open{position:fixed;right:max(6px,env(safe-area-inset-right,0px));top:50%;transform:translateY(-50%);z-index:2147483646;font:600 13px system-ui,sans-serif;color:#f8fafc;background:#0b172bea;border:1px solid #64748b;border-radius:10px;min-height:44px;padding:8px 12px;box-shadow:0 4px 12px #0005}
html.sv-standalone #sv-standard-menu{position:fixed;inset:0;margin:auto;width:min(480px,calc(100% - 24px));max-height:calc(100vh - 24px);max-height:calc(100dvh - 24px);overflow:auto;overscroll-behavior:contain;box-sizing:border-box;padding:max(12px,env(safe-area-inset-top,0px)) max(12px,env(safe-area-inset-right,0px)) max(12px,env(safe-area-inset-bottom,0px)) max(12px,env(safe-area-inset-left,0px));border:1px solid #64748b;border-radius:16px;background:#0f172a;color:#f8fafc;font:16px system-ui,sans-serif}
html.sv-standalone #sv-standard-menu[open]{display:flex;flex-direction:column;gap:10px}
html.sv-standalone #sv-standard-menu::backdrop{background:#020617a8}
html.sv-standalone #sv-standard-menu button{min-height:44px;font:inherit;color:#f8fafc;background:#1e293b;border:1px solid #64748b;border-radius:8px;padding:8px;max-width:100%}
html.sv-standalone #sv-standard-menu button:focus-visible,html.sv-standalone #sv-standard-menu-open:focus-visible{outline:2px solid #818cf8;outline-offset:2px}
html.sv-standalone #sv-standalone-banner{position:fixed;z-index:2147483645;left:max(12px,env(safe-area-inset-left,0px));right:max(12px,env(safe-area-inset-right,0px));bottom:max(12px,env(safe-area-inset-bottom,0px));margin:0;max-height:50dvh;overflow:auto;overflow-wrap:anywhere}
html.sv-standalone #sv-standalone-reset{min-height:44px}
`;
/** Inline script fragment for the existing v1 runtime. No source change,
 * module remount, token or messaging changes. */
export const standardStandaloneSetup=(managed:boolean)=>`
  ${managed ? GUEST_MENU_SOURCE : ''}
  var __standalonePresentation = window.parent === window && __token === '__STANDALONE__';
  if (__standalonePresentation) {
    ${answerKeyboardSource()}
    var __docRoot = document.documentElement;
    __docRoot.classList.add('sv-standalone');
    var __menuOpen = document.createElement('button');
    __menuOpen.id='sv-standard-menu-open';
    __menuOpen.type='button';__menuOpen.textContent='Game menu';
    __menuOpen.setAttribute('aria-haspopup','dialog');
    var __menu = document.createElement('dialog');
    __menu.id='sv-standard-menu';__menu.setAttribute('aria-label','Game controls');
    var __resume=document.createElement('button');
    __resume.type='button';__resume.textContent='Resume Game';
    var __fullscreen=document.createElement('button');
    __fullscreen.id='sv-standard-fullscreen';__fullscreen.type='button';
    var __notice=document.createElement('p');
    __notice.id='sv-standard-fullscreen-notice';__notice.setAttribute('role','status');__notice.hidden=true;
    var __help=document.createElement('p');
    __help.textContent='Offline sample game. No study history is saved. Rotate your device for portrait or landscape.';
    __menu.append(__resume,__fullscreen,__help,__notice);
    document.body.append(__menuOpen,__menu);
    function __openMenu(){
      if (__menu.open) return;
      if (typeof __menu.showModal==='function') __menu.showModal();
      else __menu.setAttribute('open','');
      ${managed ? '__menuPause.set(true);' : ''}
    }
    function __closeMenu(){
      if (!__menu.open) return;
      if (typeof __menu.close==='function') __menu.close();
      else __menu.removeAttribute('open');
      ${managed ? '__menuPause.set(false);' : ''}
    }
    ${managed ? `// Ignore a delayed Escape close after a reopen.
    __menu.addEventListener('close',function(){if(!__menu.open)__menuPause.set(false);});` : ''}
    __menuOpen.onclick=__openMenu;__resume.onclick=__closeMenu;
    function __syncFullscreen(){__fullscreen.textContent=document.fullscreenElement===__docRoot?'Exit device fullscreen':'Device fullscreen';}
    __fullscreen.hidden=!document.fullscreenEnabled||typeof __docRoot.requestFullscreen!=='function';
    __syncFullscreen();document.addEventListener('fullscreenchange',__syncFullscreen);
    __fullscreen.onclick=async function(){
      __notice.hidden=true;__closeMenu();
      try {
        if(document.fullscreenElement===__docRoot)await document.exitFullscreen();
        else if(document.fullscreenEnabled&&__docRoot.requestFullscreen)await __docRoot.requestFullscreen();
        else throw Error('Unavailable');
      } catch(_e) {
        __notice.textContent='Device fullscreen unavailable. The game still uses the available screen.';
        __notice.hidden=false;__openMenu();
      }
    };
  }
`;
