import assert from 'node:assert/strict';
import {test} from 'node:test';
import {answerKeyboardSource,editAnswer,withAnswerKeyboard} from '../answerKeyboard';
import {guestSource} from '../universal/guestSource';
import {acceptsAssetBytes,composeSandboxHtmlDocument,SANDBOX_DOCUMENT_PREFIX} from '../universal/sandboxBootstrap';

// Exercise the same isolated function that ships inside the guest. Node
// supplies EventTarget but does not have editable DOM fields or InputEvent.
class TestInputEvent extends Event {
  constructor(type:string,init:InputEventInit){
    super(type,init);
    Object.assign(this,{inputType:init.inputType,data:init.data});
  }
}
const edit:typeof editAnswer=new Function('InputEvent','return '+guestSource(editAnswer))(TestInputEvent);
function answer(value:string) {
  return Object.assign(new EventTarget(),{
    value,selectionStart:value.length,selectionEnd:value.length,maxLength:-1,disabled:false,readOnly:false,
    setSelectionRange(start:number,end:number){
      this.selectionStart=start;
      this.selectionEnd=end;
    },
    setRangeText(text:string,start:number,end:number,mode:string){
      assert.equal(mode,'end');
      this.value=this.value.slice(0,start)+text+this.value.slice(end);
      this.setSelectionRange(start+text.length,start+text.length);
    },
  }) as HTMLInputElement;
}

test('Game edits preserve selections, input event order and the field length limit',()=>{
  const field=answer('cat');
  field.maxLength=3;
  const events:unknown[]=[];
  for (const type of ['beforeinput','input']) field.addEventListener(type,e=>{
    const event=e as InputEvent;
    assert.ok(event.bubbles && event.composed);
    events.push([event.type,event.inputType,event.data,field.value]);
  });
  edit(field,'insertText','s');
  field.setSelectionRange(0,1);
  edit(field,'insertText','b');
  assert.equal(field.selectionStart,1);
  edit(field,'right');
  edit(field,'deleteContentBackward');
  assert.equal(field.value,'bt');
  assert.deepEqual(events,[
    ['beforeinput','insertText','b','cat'],['input','insertText','b','bat'],
    ['beforeinput','deleteContentBackward',null,'bat'],['input','deleteContentBackward',null,'bt'],
  ]);
});

test('Backspace and cursor keys respect graphemes, selected ranges and boundaries',()=>{
  const field=answer('e\u0301👩‍🔬x');
  edit(field,'left');
  edit(field,'deleteContentBackward');
  assert.equal(field.value,'e\u0301x');
  edit(field,'left');
  assert.equal(field.selectionStart,0);
  edit(field,'deleteContentBackward');
  edit(field,'right');
  assert.equal(field.selectionStart,2);
  field.setSelectionRange(0,2);
  edit(field,'deleteContentBackward');
  assert.equal(field.value,'x');
});

test('Read-only, disabled and canceled edits never change the answer',()=>{
  const field=answer('a');
  field.addEventListener('input',()=>assert.fail('Unexpected input'));
  field.readOnly=true;
  edit(field,'insertText','b');
  field.readOnly=false;
  field.disabled=true;
  edit(field,'deleteContentBackward');
  field.disabled=false;
  field.addEventListener('beforeinput',event=>event.preventDefault());
  edit(field,'insertText','x');
  assert.equal(field.value,'a');
});

test('Keyboard bootstrap keeps sandbox policy and asset markers and stays idle until touch focus',()=>{
  for (const assetBytes of [true,false]){
    const html=composeSandboxHtmlDocument({assetBytes,cssTags:[],scriptBody:'window.ready=true'});
    const guest=withAnswerKeyboard(html);
    assert.ok(guest.startsWith(SANDBOX_DOCUMENT_PREFIX));
    assert.equal(acceptsAssetBytes(guest),assetBytes);
    const script=guest.match(/<script>([\s\S]*?)<\/script>/)?.[1];
    assert.equal(script,answerKeyboardSource());
    assert.doesNotMatch(script,/requestFullscreen|exitFullscreen|postMessage|localStorage/);
    for (const touch of [false,true]){
      const listeners:string[]=[];
      const doc={addEventListener:(type:string)=>listeners.push(type)};
      new Function('document','window',script)(doc,{matchMedia:()=>({matches:touch})});
      assert.equal(listeners.includes('pointerdown'),touch);
      assert.equal(listeners.includes('focus'),touch);
      if (!touch) assert.deepEqual(listeners,[]);
    }
  }
});

test('Landscape focus fits the question without resizing an observed keyboard during delivery',()=>{
  const viewport=Object.assign(new EventTarget(),{
    innerWidth:760,innerHeight:360,matchMedia:()=>({matches:true}),clearTimeout,
  });
  class Element extends EventTarget {
    style={maxHeight:'95vh',maxWidth:'98vw',fontSize:''};
    value='';offsetHeight=360;split=false;
    matches(selector:string){return selector.startsWith('input');}
    closest(selector:string){return selector==='[role="dialog"]'?dialog:null;}
    getAttribute(){return null;}
    toggleAttribute(name:string,enabled:boolean){if(name==='data-split')this.split=enabled;}
    getBoundingClientRect(){return this.split?{top:0,left:365}:{top:460,left:0};}
    getClientRects(){return [this.getBoundingClientRect()];}
    attachShadow(){return new Element();}
    append(){} appendChild(){} replaceChildren(){} setAttribute(){} removeAttribute(){} scrollIntoView(){} remove(){}
  }
  const field=new Element(),dialog=new Element();
  const doc=Object.assign(new EventTarget(),{
    activeElement:field,body:new Element(),contains:()=>true,
    createElement:()=>new Element(),querySelectorAll:()=>[field],
  });
  class Observer {
    callback:()=>void;
    constructor(callback:()=>void){this.callback=callback;}
    observe(){} disconnect(){}
  }
  // Browsers report an error to the guest window if the callback itself
  // changes the observed box. The session host treats that as a fatal error.
  let feedback=false;
  class SizeObserver extends Observer {
    observe(target?:Element){
      const before=target?.split;
      this.callback();
      feedback ||= target?.split!==before;
    }
  }
  const run=new Function('document','window','HTMLElement','HTMLTextAreaElement','getComputedStyle',
    'MutationObserver','ResizeObserver','return '+answerKeyboardSource());
  const dispose=run(doc,viewport,Element,class {},()=>({fontSize:'16px',position:'fixed'}),Observer,SizeObserver);
  doc.dispatchEvent(Object.defineProperty(new Event('focus'),'target',{value:field}));
  assert.equal(feedback,false);
  assert.equal(dialog.style.maxWidth,'365px');
  viewport.innerWidth=360;viewport.innerHeight=720;
  viewport.dispatchEvent(new Event('resize'));
  assert.equal(dialog.style.maxWidth,'98vw');
  assert.equal(dialog.style.maxHeight,'460px');
  dispose();
  viewport.dispatchEvent(new Event('resize'));
  assert.equal(dialog.style.maxHeight,'95vh');
});
