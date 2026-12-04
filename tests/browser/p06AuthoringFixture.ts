import {createElement} from 'react';
import {createRoot} from 'react-dom/client';
import {SessionAuthoringWorkspace} from '../../src/components/ide/SessionAuthoringWorkspace';
import {MemoryPersistenceBackend,OfflineSqliteDatabase} from '../../src/persistence/sqliteDatabase';
import {StudyRepository} from '../../src/persistence/repository';
export async function verifySessionAuthoringFixture(stage:HTMLElement){
  const db=await OfflineSqliteDatabase.open({backend:new MemoryPersistenceBackend()});const repo=new StudyRepository(db);
  const host=document.createElement('div');stage.append(host);const root=createRoot(host);
  async function wait<T>(get:()=>T|undefined|null|false,label:string):Promise<T>{const end=Date.now()+12000;while(Date.now()<end){const result=get();if(result)return result;await new Promise(r=>setTimeout(r,30));}throw Error(label);}
  const button=(label:string)=>[...host.querySelectorAll<HTMLButtonElement>('button')].find(b=>!b.disabled&&b.textContent?.trim().startsWith(label));
  const click=async(label:string)=>(await wait(()=>button(label),label+' missing')).click();
  try{
    root.render(createElement(SessionAuthoringWorkspace,{repo}));
    await wait(()=>host.textContent?.includes('renderSession(ctx)'),'Session framework contract missing');
    if(host.querySelector('button[aria-pressed="true"]')?.textContent?.includes('renderGame'))throw Error('Legacy framework contract displayed');
    await click('Next: Select Study Item Support');
    await click('Flashcard');
    await wait(()=>[...host.querySelectorAll('button[aria-pressed="true"]')].length===2,'Multi-type selection missing');
    await click('AI Prompt Guide');
    const prompt=await wait(()=>document.querySelector<HTMLTextAreaElement>('#ai-prompt-preview'),'Session guide missing');
    if(!prompt.value.includes('renderSession(ctx)')||!prompt.value.includes('Flashcard (flashcard)')||!prompt.value.includes('Multiple Choice (multiple_choice)')||!prompt.value.includes('Review at End'))throw Error('Wrong session AI contract');
    document.querySelector<HTMLButtonElement>('button[aria-label="Close AI Prompt Guide"]')!.click();
    await click('Next: Code & Live Test');
    const frame=await wait(()=>host.querySelector('iframe'),'Preview missing');
    await wait(()=>button('Next')&&host.textContent?.includes('Item 1 of 2'),'Preview not active');
    await click('Next');await wait(()=>host.textContent?.includes('Item 2 of 2'),'Navigation missing');
    if(host.querySelector('iframe')!==frame)throw Error('Preview remounted on navigation');
    await click('Finish Preview');await click('Confirm');await wait(()=>host.textContent?.includes('Preview complete'),'Preview completion missing');
    const select=await wait(()=>[...host.querySelectorAll<HTMLSelectElement>('select')].find(s=>[...s.options].some(o=>o.value==='after_answering')),'Check mode missing');
    select.value='after_answering';select.dispatchEvent(new Event('change',{bubbles:true}));
    await wait(()=>button('Next')&&host.textContent?.includes('Item 1 of 2'),'Immediate mode preview missing');
    if(Number(db.raw.exec('SELECT COUNT(*) FROM study_sessions')[0].values[0][0])!==0)throw Error('Preview recorded official history');
    await click('Save Session Module');await wait(()=>repo.listSessionSourceProjects().length===1&&button('Install Session Module'),'Saved project missing');
    const saved=repo.listSessionSourceProjects()[0];if(saved.supported_types.length!==2||saved.installed)throw Error('Incorrect saved draft');
    await click('Install Session Module');await wait(()=>repo.listSessionSourceProjects()[0]?.installed&&button('Uninstall Session Module'),'Installation missing');
    const name=await wait(()=>[...host.querySelectorAll<HTMLInputElement>('input')].find(i=>i.value===saved.name),'Game name missing');
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value')!.set!.call(name,'Unsaved name');name.dispatchEvent(new Event('input',{bubbles:true}));
    await wait(()=>host.textContent?.includes('Unsaved changes'),'Dirty metadata not detected');
    await click('New Session Game');await wait(()=>host.querySelector('dialog[open]'),'Dirty transition not guarded');await click('Cancel');await wait(()=>!host.querySelector('dialog[open]'),'Cancel failed');
    await click('New Session Game');await wait(()=>host.querySelector('dialog[open]'),'Discard confirmation missing');await click('Discard and Continue');
    await click(saved.name+' · Installed');await wait(()=>host.textContent?.includes('Study Item Support (2)')&&button('Uninstall Session Module'),'Reopen lost installed metadata');
    if(repo.listSessionSourceProjects()[0].name!==saved.name)throw Error('Discard changed stored project');
    await click('New Session Game');await click('React 19');
    await click('Next: Select Study Item Support');await click('Flashcard');
    await click('AI Prompt Guide');const reactPrompt=await wait(()=>document.querySelector<HTMLTextAreaElement>('#ai-prompt-preview'),'React guide missing');
    if(!reactPrompt.value.includes('SessionGame({ state, submit')||!reactPrompt.value.includes('submit(answer, state.revision)'))throw Error('React guide contract missing');
    document.querySelector<HTMLButtonElement>('button[aria-label="Close AI Prompt Guide"]')!.click();
    await click('Next: Code & Live Test');await wait(()=>button('Next')&&host.textContent?.includes('Item 1 of 2'),'React starter not active');
    const reactFrame=host.querySelector('iframe');await click('Next');await wait(()=>host.textContent?.includes('Item 2 of 2'),'React mixed item navigation missing');
    if(host.querySelector('iframe')!==reactFrame)throw Error('React preview remounted');
    await click('Save Session Module');await wait(()=>repo.listSessionSourceProjects().some(m=>m.framework==='react')&&button('Install Session Module'),'React save missing');
    await click('Install Session Module');await wait(()=>repo.listSessionSourceProjects().some(m=>m.framework==='react'&&m.installed),'React install missing');
  }finally{root.unmount();host.remove();db.close();}
}
