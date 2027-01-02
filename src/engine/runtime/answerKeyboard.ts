import {guestSource} from './universal/guestSource';

type Field = HTMLInputElement | HTMLTextAreaElement;
type Edit = 'insertText' | 'deleteContentBackward' | 'left' | 'right';

// Keep the actual answer field authoritative. setRangeText updates the native
// value without preempting React's change tracker or the game's input handlers.
export function editAnswer(field:Field, action:Edit, text='') {
  if (field.disabled || field.readOnly || field.selectionStart===null || field.selectionEnd===null) return;
  const value=field.value;
  let start=field.selectionStart;
  const end=field.selectionEnd;
  function adjacent(offset:number,forward:boolean) {
    const i=forward?offset:offset-1;
    if (i<0 || i>=value.length) return offset;
    if (typeof Intl.Segmenter==='function' && /[^\x00-\x7f]/.test(value)) {
      const part=new Intl.Segmenter(undefined,{granularity:'grapheme'}).segment(value).containing(i);
      if (part) return part.index+(forward?part.segment.length:0);
    }
    if (forward) return offset+(value.codePointAt(i)!>0xffff?2:1);
    return i>0 && value.codePointAt(i-1)!>0xffff?i-1:i;
  }
  if (action==='left'||action==='right') {
    const pos=start===end?adjacent(start,action==='right'):action==='left'?start:end;
    field.setSelectionRange(pos,pos);
    return;
  }
  if (action==='deleteContentBackward') {
    if (start===end) start=adjacent(start,false);
    if (start===end) return;
    text='';
  } else if (field.maxLength>=0 && value.length-end+start+text.length>field.maxLength) return;
  const init={bubbles:true,composed:true,inputType:action,data:text||null};
  if (!field.dispatchEvent(new InputEvent('beforeinput',{...init,cancelable:true}))) return;
  if (field.disabled || field.readOnly || field.value!==value) return;
  field.setRangeText(text,start,end,'end');
  field.dispatchEvent(new InputEvent('input',init));
}

// This function also runs inside opaque-origin guest documents. All UI,
// drafts and events stay with the field, including in offline exports.
export function installAnswerKeyboard(scope:Document|HTMLElement, edit:typeof editAnswer) {
  const noop=()=>{};
  if (!scope?.addEventListener || !window.matchMedia?.('(any-pointer: coarse)').matches) return noop;
  const controller=new AbortController();
  const capture={capture:true,signal:controller.signal};
  let current:Field|null=null;
  let close=noop;
  let keys:HTMLElement|null=null;
  let pending:{field:Field,mode:string|null}|null=null;
  const selector='input:not([type]),input[type="text"],textarea';
  function eligible(node:EventTarget|null):node is Field {
    return node instanceof HTMLElement && scope.contains(node) && node.matches(selector) &&
      !node.matches(':disabled,[readonly],[hidden]') && !node.closest('[inert],[hidden],[aria-hidden="true"]') &&
      (node===current || node===pending?.field || node.inputMode!=='none');
  }
  // Suppress the IME before a tap can focus a field. Keep the question
  // still until focus actually lands, including when tapping a label.
  function restoreMode(field:Field,mode:string|null) {
    if (mode===null) field.removeAttribute('inputmode');
    else field.setAttribute('inputmode',mode);
  }
  function disarm() {
    if (pending) restoreMode(pending.field,pending.mode);
    pending=null;
  }
  function arm(field:Field) {
    pending={field,mode:field.getAttribute('inputmode')};
    field.inputMode='none';
  }
  function start(field:Field) {
    if (field===current) return;
    close();
    const original=pending?.field===field?pending.mode:field.getAttribute('inputmode');
    if (pending?.field===field) pending=null;else disarm();
    field.inputMode='none';
    current=field;
    // Avoid focus zoom on small mobile answer fields without disabling
    // the player's ability to zoom the page.
    const priorSize=field.style.fontSize;
    const enlarge=parseFloat(getComputedStyle(field).fontSize)<16;
    if (enlarge) field.style.fontSize='16px';
    let native=false;
    const lifetime=new AbortController();
    const {signal}=lifetime;
    let changing=false,shift=false,symbols=false;
    let repeat=0,held=false;
    const stopRepeat=()=>{window.clearTimeout(repeat);repeat=0;};
    const observer=new MutationObserver(()=>{
      if (!field.isConnected || !eligible(field) || !field.getClientRects().length) close();
    });
    for(let n:HTMLElement|null=field;n;n=n.parentElement){
      observer.observe(n,{childList:true,attributes:true,attributeFilter:['disabled','readonly','hidden','inert','aria-hidden','open','style','class']});
    }
    const host=document.createElement('div');
    host.setAttribute('data-sv-answer-keys','');
    const shadow=host.attachShadow({mode:'open'});
    keys=host;
    // Only the modal may give up space. Changing the iframe or game root
    // would resize the PlayCanvas drawing buffer on every focus change.
    const dialog=field.closest<HTMLElement>('[role="dialog"]');
    const overlay=[dialog,dialog?.parentElement].find((el):el is HTMLElement=>
      !!el && el!==document.body && el!==document.documentElement && el!==document.fullscreenElement &&
      el.offsetHeight>=window.innerHeight*.85 && ['absolute','fixed'].includes(getComputedStyle(el).position));
    const priorHeight=overlay?.style.maxHeight||'', priorWidth=overlay?.style.maxWidth||'';
    function resetPanel(){
      if (overlay) {overlay.style.maxHeight=priorHeight;overlay.style.maxWidth=priorWidth;}
    }
    function fit(){
      if(!overlay || signal.aborted) return;
      // On short landscape screens leave the full height for scrolling
      // questions and their sticky actions.
      const split=!native && window.innerHeight<=500 && window.innerWidth>=560;
      host.toggleAttribute('data-split',split);
      if (native) {resetPanel();return;}
      const {top,left}=host.getBoundingClientRect();
      overlay.style.maxWidth=split?Math.floor(left)+'px':priorWidth;
      overlay.style.maxHeight=split||top<92?priorHeight:Math.floor(top)+'px';
      if (document.activeElement===field) field.scrollIntoView({block:'center',inline:'nearest'});
    }
    close=()=>{
      stopRepeat();observer.disconnect();lifetime.abort();
      resetPanel();
      host.remove();
      if (enlarge) field.style.fontSize=priorSize;
      restoreMode(field,original);
      current=null;keys=null;close=noop;
    };
    function done(){
      // Restoring the phone input mode on a focused field can wake the IME.
      changing=true;
      field.blur();
      if (!signal.aborted) close();
    }
    const area=field.closest('form,dialog,[role="dialog"]')||scope;
    function fields(){
      return Array.from(area.querySelectorAll(selector)).filter((n):n is Field=>eligible(n)&&!!n.getClientRects().length);
    }
    function next(){
      const list=fields(),i=list.indexOf(field);
      if (i<0 || !list[i+1]) return;
      const target=list[i+1];
      disarm();arm(target);
      target.focus({preventScroll:true});
      disarm();
    }
    function switchKeyboard(){
      changing=true;
      native=!native;
      field.blur();
      if (native) restoreMode(field,original);else field.inputMode='none';
      host.toggleAttribute('data-phone',native);
      phone.textContent=native?'Game keyboard':'Phone keyboard';
      field.focus({preventScroll:true});
      changing=false;
      if (document.activeElement!==field) close();
      else {fit();refresh();}
    }

    const style=document.createElement('style');
    style.textContent=`
    :host{all:initial;position:fixed!important;inset:auto 0 0!important;display:block;z-index:2147483647!important;
      box-sizing:border-box;width:100%;max-width:660px;max-height:100%;margin:auto!important;border:0!important;
      padding:5px max(5px,env(safe-area-inset-right,0px)) max(6px,env(safe-area-inset-bottom,0px)) max(5px,env(safe-area-inset-left,0px));
      overflow:auto;overscroll-behavior:contain;box-shadow:0 -5px 20px #030a1b44;background:#0c172a;color:#fff;
      font:500 16px/1.1 system-ui,sans-serif;color-scheme:dark;direction:ltr;
      --key:clamp(34px,7.1vh,48px);--gap:clamp(3px,1vw,6px)}
    *{box-sizing:border-box}
    .row{display:flex;gap:var(--gap);margin-top:var(--gap);align-items:center;justify-content:center}
    .bar{margin-top:0}
    .readout{display:flex;align-items:center;flex:1;min-width:0;overflow:hidden;white-space:pre;user-select:none;
      padding:0 6px;font-size:16px}
    .readout span{overflow:hidden;white-space:pre}
    .selected{background:#3161ac}
    .caret{flex:none;background:#7dd3fc;width:2px;height:1.2em}
    button{appearance:none;display:grid;place-items:center;font:inherit;border:1px solid #475b78;border-radius:7px;
      color:inherit;background:#253855;flex:1;min-width:0;height:var(--key);padding:0 2px;touch-action:manipulation;
      -webkit-tap-highlight-color:transparent;user-select:none;-webkit-user-select:none;cursor:pointer}
    button:focus-visible{outline:2px solid #fbbf24;outline-offset:-2px}
    button:active,button[aria-pressed=true],.done{background:#7dd3fc;border-color:#7dd3fc;color:#07162b}
    .bar button{flex:none;font-size:13px;font-weight:600;padding:0 9px;height:clamp(32px,6vh,42px)}
    .action{background:#16273f;font-size:14px;font-weight:600}
    .arrow{font-size:21px}
    .space{flex:3}
    .letters{padding:0 4%}
    :host([data-phone]){inset:max(6px,env(safe-area-inset-top,0px)) 6px auto auto!important;
      width:auto;padding:0;box-shadow:none;background:transparent}
    :host([data-phone]) :is(.readout,.board,.done,.next){display:none}
    :host([data-split]){inset:0 0 0 auto!important;width:clamp(305px,52vw,480px);height:100%;display:flex;
      flex-direction:column;justify-content:safe center;--key:clamp(32px,14vh,48px);--gap:3px}
    :host([data-split]) .bar button{font-size:12px;padding:0 6px}
    @media(max-height:450px){:host{--key:clamp(27px,10vh,38px);--gap:3px}.bar button{height:30px}}
    @media(max-width:355px){.bar button{font-size:12px;padding:0 5px}.action{font-size:13px}}
    `;
    shadow.append(style);
    function box(parent:Node,cls:string){
      const el=document.createElement('div');el.className=cls;parent.appendChild(el);return el;
    }
    function button(parent:HTMLElement,label:string,press:()=>void,cls='',name=label){
      const btn=document.createElement('button');
      btn.type='button';btn.textContent=label;btn.className=cls;
      if (name!==label) btn.setAttribute('aria-label',name);
      btn.addEventListener('click',press);
      parent.append(btn);
      return btn;
    }
    const panel=box(shadow,'panel');
    panel.setAttribute('role','group');panel.setAttribute('aria-label','Game answer keyboard');
    const bar=box(panel,'row bar');
    const readout=box(bar,'readout');
    readout.setAttribute('aria-hidden','true');
    function span(cls:string){
      const el=document.createElement('span');el.className=cls;readout.append(el);return el;
    }
    const left=span('left'),selected=span('selected'),caret=span('caret'),right=span('right');
    const phone=button(bar,'Phone keyboard',switchKeyboard,'phone');
    const list=fields();
    if (list.indexOf(field)<list.length-1) button(bar,'Next',next,'next','Next answer');
    button(bar,'Done',done,'done');
    const board=box(panel,'board');
    let shown='',from=-1,to=-1;
    function refresh(){
      if (native || signal.aborted) return;
      const value=field.value,a=field.selectionStart??value.length,b=field.selectionEnd??a;
      // Input and selectionchange can report the same edit. Avoid a
      // second layout measurement on slower phones.
      if (a===from && b===to && shown===value) return;
      shown=value;from=a;to=b;
      left.textContent=value.slice(Math.max(0,a-80),a);
      selected.textContent=value.slice(a,Math.min(b,a+80));
      right.textContent=value.slice(b,b+80);
      left.scrollLeft=left.scrollWidth;
    }
    function change(action:Edit,text=''){
      if (native || signal.aborted) return;
      edit(field,action,text);refresh();
    }
    function type(char:string){
      change('insertText',char);
      if (shift&&!symbols) {shift=false;layout();}
    }
    function layout(){
      board.replaceChildren();
      const rows=symbols
        ? ['1234567890','-+*/=()@#',"'\"!?%&:_"]
        : ['qwertyuiop','asdfghjkl','zxcvbnm'];
      for(const [i,chars] of rows.entries()){
        const row=box(board,i===1?'row letters':'row');
        if(i===2&&!symbols){
          const modifier=button(row,'⇧',()=>{shift=!shift;layout();},'action arrow','Shift');
          modifier.setAttribute('aria-pressed',String(shift));
        }
        for (const c of chars) {
          const key=shift?c.toUpperCase():c;
          button(row,key,()=>type(key));
        }
        if (i===2) {
          const back=button(row,'⌫',()=>{if(!held)change('deleteContentBackward');held=false;},'action arrow','Backspace');
          back.addEventListener('pointerdown',event=>{
            if (event.button!==0) return;
            held=false;stopRepeat();
            const erase=()=>{
              held=true;change('deleteContentBackward');
              if(!signal.aborted)repeat=window.setTimeout(erase,80);
            };
            repeat=window.setTimeout(erase,430);
          });
        }
      }
      const bottom=box(board,'row');
      button(bottom,symbols?'ABC':'123',()=>{symbols=!symbols;shift=false;layout();},'action',symbols?'Letters':'Numbers and symbols');
      button(bottom,'←',()=>change('left'),'action arrow','Move left');
      button(bottom,',',()=>type(','));
      button(bottom,'Space',()=>type(' '),'space');
      button(bottom,'.',()=>type('.'));
      button(bottom,'→',()=>change('right'),'action arrow','Move right');
      if(field instanceof HTMLTextAreaElement) button(bottom,'↵',()=>change('insertText','\n'),'action arrow','New line');
    }
    layout();
    // Tapping keys must not blur the field, submit a form or trigger gameplay.
    host.addEventListener('pointerdown',e=>{e.preventDefault();e.stopPropagation();});
    host.addEventListener('mousedown',e=>e.preventDefault());
    host.addEventListener('click',e=>e.stopPropagation());
    window.addEventListener('pointerup',stopRepeat,{capture:true,signal});
    window.addEventListener('pointercancel',stopRepeat,{capture:true,signal});
    window.addEventListener('blur',stopRepeat,{signal});
    // Blur happens between touch release and the button's click. Restoring
    // the panel immediately would move Submit out from under the tap.
    field.addEventListener('blur',()=>{
      if (!changing) window.setTimeout(()=>{
        if (!signal.aborted && document.activeElement!==field) close();
      },0);
    },{signal});
    field.addEventListener('input',refresh,{signal});
    field.addEventListener('select',refresh,{signal});
    document.addEventListener('selectionchange',refresh,{signal});
    document.addEventListener('visibilitychange',()=>{if(document.hidden)done();},{signal});
    document.addEventListener('keydown',e=>{
      if(e.key==='Escape'&&!e.isComposing&&!native){e.preventDefault();e.stopImmediatePropagation();done();}
    },{capture:true,signal});
    const parent=field.closest('dialog[open]')||document.fullscreenElement||document.body;
    parent.append(host);
    // A manual popover stays above transformed game panels without resizing
    // the iframe or creating a second fullscreen surface.
    if(typeof host.showPopover==='function'){
      host.popover='manual';
      host.showPopover();
    }
    // The keyboard's size depends on the viewport and the selected mode.
    // Fit on open, mode switch and rotation. Observing the keyboard itself
    // would resize it during delivery when landscape switches to split mode.
    fit();
    window.addEventListener('resize',fit,{signal});
    refresh();
  }
  scope.addEventListener('pointerdown',e=>{
    if (e.target===keys || !(e.target instanceof Element)) return;
    disarm();
    const node=e.target;
    if (node===current || node instanceof HTMLCanvasElement) return;
    const field=node.matches(selector)?node:node.closest('label')?.control;
    if (field && field!==current && eligible(field)) arm(field);
  },capture);
  scope.addEventListener('focus',e=>{
    if (eligible(e.target)) start(e.target);
  },capture);
  scope.addEventListener('pointercancel',disarm,capture);
  scope.addEventListener('click',()=>{
    // Let a label's default action focus its control before releasing it.
    const tap=pending;
    if (tap) window.setTimeout(()=>{if (pending===tap) disarm();},0);
  },{signal:controller.signal});
  return ()=>{controller.abort();disarm();close();};
}

export function answerKeyboardSource() {
  return guestSource(installAnswerKeyboard)+'(document,'+guestSource(editAnswer)+');';
}

/** The runtime owns the generated prologue. Keep the CSP and fixed metadata
 * markers first, including on previously installed, sealed study games. */
export function withAnswerKeyboard(html:string) {
  const charset=/<meta charset="utf-8"\s*\/?>/i.exec(html.slice(0,4096));
  if (!charset) return html;
  const offset=charset.index+charset[0].length;
  // This code is itself embedded in an inline standalone host script.
  // A literal closing tag in its source would terminate the outer script.
  const script=['<script>',answerKeyboardSource(),'</','script>'].join('');
  return html.slice(0,offset)+script+html.slice(offset);
}
