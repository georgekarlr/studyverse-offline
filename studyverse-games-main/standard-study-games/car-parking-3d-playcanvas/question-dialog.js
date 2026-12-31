import {restoreGameFocus} from './keyboard-controls.js';
// Accessible, pause-on-open read-only Study Item overlay. Never receives an answer key.
export function createQuestionDialog({signal,trigger,backdrop,closeButton,resumeButton,questionNode,optionsNode,onOpen,onClose}) {
  const panel=document.getElementById('question-dialog-panel');
  const background=[...backdrop.parentElement.children].filter(node=>node!==backdrop);
  let opened=false;
  let restoreFocus=null;
  function setItem(item) {
    questionNode.textContent=item?.question||'No Study Item is loaded. Open a private Module Preview or try a sample drive.';
    const choices=(item?.options||[]).map((option,index)=>{
      const row=document.createElement('li');
      const number=document.createElement('span');
      number.className='option-number';
      number.textContent=String(index+1);
      const label=document.createElement('span');
      label.className='option-text';
      label.textContent=option.text;
      row.append(number,label);
      return row;
    });
    optionsNode.replaceChildren(...choices);
  }
  function open() {
    if(opened)return;
    restoreFocus=document.activeElement;
    opened=true;
    onOpen();
    backdrop.classList.remove('is-hidden');
    for(const node of background)node.inert=true;
    panel.querySelector('.modal-scroll').scrollTop=0;
    closeButton.focus({preventScroll:true});
  }
  function close() {
    if(!opened)return;
    opened=false;
    backdrop.classList.add('is-hidden');
    for(const node of background)node.inert=false;
    onClose();
    restoreGameFocus(restoreFocus,document.getElementById('lot-viewport')||trigger);
    restoreFocus=null;
  }
  function onKey(event) {
    if(!opened)return;
    if(event.key==='Escape'){event.preventDefault();event.stopPropagation();close();return;}
    if(event.key!=='Tab')return;
    const focusables=[...panel.querySelectorAll('button,select,summary')]
      .filter(node=>!node.disabled&&!node.closest('.is-hidden,[hidden]')&&node.getClientRects().length>0);
    if(!focusables.length){event.preventDefault();panel.focus();return;}
    const [first]=focusables;
    const last=focusables.at(-1);
    if(event.shiftKey && (document.activeElement===first||!panel.contains(document.activeElement))){event.preventDefault();last.focus();}
    else if(!event.shiftKey && (document.activeElement===last||!panel.contains(document.activeElement))){event.preventDefault();first.focus();}
  }
  trigger.addEventListener('click',open);
  closeButton.addEventListener('click',close);
  resumeButton.addEventListener('click',close);
  backdrop.addEventListener('pointerdown',(event)=>{if(event.target===backdrop)close();});
  document.addEventListener('keydown',onKey,{signal});
  setItem(null);
  return {setItem,open,close,isOpen:()=>opened};
}
