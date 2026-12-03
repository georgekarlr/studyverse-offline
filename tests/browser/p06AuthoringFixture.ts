import {createElement} from 'react';
import {createRoot} from 'react-dom/client';
import {SessionAuthoringWorkspace} from '../../src/components/ide/SessionAuthoringWorkspace';
export async function verifySessionAuthoringFixture(stage:HTMLElement){
  const host=document.createElement('div');stage.append(host);const root=createRoot(host);
  async function wait<T>(get:()=>T|undefined|null|false,label:string):Promise<T>{const end=Date.now()+12000;while(Date.now()<end){const result=get();if(result)return result;await new Promise(r=>setTimeout(r,30));}throw Error(label);}
  const button=(label:string)=>[...host.querySelectorAll<HTMLButtonElement>('button')].find(b=>!b.disabled&&b.textContent?.trim().startsWith(label));
  const click=async(label:string)=>(await wait(()=>button(label),label+' missing')).click();
  try{
    root.render(createElement(SessionAuthoringWorkspace));
    await click('Flashcard');
    await wait(()=>[...host.querySelectorAll('button[aria-pressed="true"]')].length===2,'Multi-type selection missing');
    await click('Next: Code & Live Test');
    const frame=await wait(()=>host.querySelector('iframe'),'Preview missing');
    await wait(()=>button('Next')&&host.textContent?.includes('Item 1 of 2'),'Preview not active');
    await click('Next');await wait(()=>host.textContent?.includes('Item 2 of 2'),'Navigation missing');
    if(host.querySelector('iframe')!==frame)throw Error('Preview remounted on navigation');
    await click('Finish Preview');await click('Confirm');await wait(()=>host.textContent?.includes('Preview complete'),'Preview completion missing');
    const select=await wait(()=>[...host.querySelectorAll<HTMLSelectElement>('select')].find(s=>[...s.options].some(o=>o.value==='after_answering')),'Check mode missing');
    select.value='after_answering';select.dispatchEvent(new Event('change',{bubbles:true}));
    await wait(()=>button('Next')&&host.textContent?.includes('Item 1 of 2'),'Immediate mode preview missing');
  }finally{root.unmount();host.remove();}
}
