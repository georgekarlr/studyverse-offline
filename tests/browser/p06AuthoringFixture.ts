import {createElement} from 'react';
import {createRoot} from 'react-dom/client';
import {SessionAuthoringWorkspace} from '../../src/components/ide/SessionAuthoringWorkspace';
import {GameModulesIdeView,SessionGameModulesIdeView} from '../../src/components/views/GameModulesIdeView';
import {MemoryPersistenceBackend,OfflineSqliteDatabase} from '../../src/persistence/sqliteDatabase';
import {StudyRepository} from '../../src/persistence/repository';
import {LocalLibraryConflictError} from '../../src/persistence/sqliteDatabase';
import {createSessionStarter} from '../../src/engine/runtime/sessionAuthoring';
import {parseSessionRunnableApp} from '../../src/engine/runtime/sessionRunnableImport';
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
    await click('New Session Game');await click('HTML5 Canvas 2D');
    await click('Next: Select Study Item Support');await click('Flashcard');
    await click('AI Prompt Guide');const canvasPrompt=await wait(()=>document.querySelector<HTMLTextAreaElement>('#ai-prompt-preview'),'Canvas guide missing');
    if(!canvasPrompt.value.includes('ctx.onFrame')||!canvasPrompt.value.includes('ctx.getViewport')||!canvasPrompt.value.includes('ctx.submit(answer, state.revision)'))throw Error('Canvas guide contract missing');
    document.querySelector<HTMLButtonElement>('button[aria-label="Close AI Prompt Guide"]')!.click();
    await click('Next: Code & Live Test');await wait(()=>button('Next')&&host.textContent?.includes('Item 1 of 2'),'Canvas starter not active');
    const canvasFrame=host.querySelector('iframe');await click('Next');await wait(()=>host.textContent?.includes('Item 2 of 2'),'Canvas mixed item navigation missing');
    if(host.querySelector('iframe')!==canvasFrame)throw Error('Canvas preview remounted');
    await click('Save Session Module');await wait(()=>repo.listSessionSourceProjects().some(m=>m.framework==='canvas2d')&&button('Install Session Module'),'Canvas save missing');
    await click('Install Session Module');await wait(()=>repo.listSessionSourceProjects().some(m=>m.framework==='canvas2d'&&m.installed),'Canvas install missing');
    await click('New Session Game');await click('Web Components');
    await click('Next: Select Study Item Support');await click('Flashcard');
    await click('AI Prompt Guide');const elementPrompt=await wait(()=>document.querySelector<HTMLTextAreaElement>('#ai-prompt-preview'),'Web Components guide missing');
    if(!elementPrompt.value.includes('StudySessionElement extends HTMLElement')||!elementPrompt.value.includes('this.ctx.submit(answer, state.revision)')||!elementPrompt.value.includes('disconnectedCallback'))throw Error('Web Components guide contract missing');
    document.querySelector<HTMLButtonElement>('button[aria-label="Close AI Prompt Guide"]')!.click();
    await click('Next: Code & Live Test');await wait(()=>button('Next')&&host.textContent?.includes('Item 1 of 2'),'Web Components starter not active');
    const elementFrame=host.querySelector('iframe');await click('Next');await wait(()=>host.textContent?.includes('Item 2 of 2'),'Web Components mixed item navigation missing');
    if(host.querySelector('iframe')!==elementFrame)throw Error('Web Components preview remounted');
    await click('Save Session Module');await wait(()=>repo.listSessionSourceProjects().some(m=>m.framework==='web_components')&&button('Install Session Module'),'Web Components save missing');
    await click('Install Session Module');await wait(()=>repo.listSessionSourceProjects().some(m=>m.framework==='web_components'&&m.installed),'Web Components install missing');
  }finally{root.unmount();host.remove();db.close();}
}


export async function verifySessionDistributionFixture(stage:HTMLElement){
  const db=await OfflineSqliteDatabase.open({backend:new MemoryPersistenceBackend()}),repo=new StudyRepository(db);
  const host=document.createElement('div');stage.append(host);const root=createRoot(host);
  async function wait<T>(read:()=>T|undefined|null|false,label:string):Promise<T>{const end=Date.now()+12000;while(Date.now()<end){const value=read();if(value)return value;await new Promise(r=>setTimeout(r,30));}throw Error(label+' '+host.textContent?.slice(0,400));}
  const button=(label:string,scope:ParentNode=host)=>[...scope.querySelectorAll<HTMLButtonElement>('button')].find(b=>!b.disabled&&b.textContent?.trim()===label);
  const click=async(label:string,scope:ParentNode=host)=>(await wait(()=>button(label,scope),label+' missing')).click();
  const originalURL=URL.createObjectURL,originalClick=HTMLAnchorElement.prototype.click;
  let captured:Blob|null=null;
  URL.createObjectURL=function(blob:Blob|MediaSource){if(blob instanceof Blob&&blob.type.startsWith('text/html'))captured=blob;return originalURL.call(URL,blob);};
  HTMLAnchorElement.prototype.click=function(){if(!this.download.endsWith('.studyverse-app.html'))originalClick.call(this);};
  try{
    const types=['flashcard','multiple_choice'] as const,starter=createSessionStarter(types,'react');
    const saved=await repo.saveSessionSourceProject({name:'Distribution fixture',description:'Fixture',framework:'react',supported_types:[...types],installed:false,source_code:starter.files[0].content,files:starter.files,entry_file:starter.entryFile},null);
    root.render(createElement(SessionAuthoringWorkspace,{repo}));
    await click('Session Game Library');
    const card=()=>[...host.querySelectorAll('article')].find(a=>a.textContent?.includes(saved.name));
    await click('Download App',await wait(card,'Source card missing'));
    const blob=await wait(()=>captured,'Download did not produce HTML');
    const raw=await blob.text(),parsed=parseSessionRunnableApp(raw);
    if(parsed.manifest.name!==saved.name||parsed.manifest.framework!=='react'||parsed.manifest.supported_types.length!==2)throw Error('Source export metadata mismatch');
    await wait(()=>button('Back to Editor'),'Export still busy');
    const input=await wait(()=>host.querySelector<HTMLInputElement>('input[type=file]'),'Import picker missing');
    function importRaw(value:string){
      const dt=new DataTransfer();dt.items.add(new File([value],'arbitrary-name.html',{type:'text/html'}));
      input.files=dt.files;input.dispatchEvent(new Event('change',{bubbles:true}));
    }
    importRaw('<html>invalid</html>');await wait(()=>host.querySelector('[role=alert]'),'Malformed import not reported');
    if(repo.listSessionRunnableProjects().length)throw Error('Malformed import mutated storage');
    const poisoned=raw.replace('StudyVerseSessionStandalone.startStandaloneSession();','throw Error("UNTRUSTED_OUTER_FIXTURE");');
    if(poisoned===raw)throw Error('Outer fixture not poisoned');
    importRaw(poisoned);
    const imported=await wait(()=>repo.listSessionRunnableProjects()[0],'Compiled import missing');
    if(imported.installed||imported.id===saved.id||imported.name!==saved.name)throw Error('Import overwrote source or installed without consent');
    const compiledCard=()=>[...host.querySelectorAll('article')].find(a=>a.textContent?.includes('Compiled App (Runnable)'));
    const compiled=await wait(compiledCard,'Compiled card missing');
    if(button('Edit in IDE',compiled)||compiled.textContent?.includes('arbitrary-name.html'))throw Error('Compiled source editing or filename displayed');
    await click('Install into Study Session',compiled);
    await wait(()=>repo.getSavedSessionProject(imported.id)?.installed&&button('Uninstall Module',compiled),'Compiled install missing');
    captured=null;await click('Download App',compiled);
    const exported=await (await wait(()=>captured,'Compiled download missing')).text();
    if(exported.includes('UNTRUSTED_OUTER_FIXTURE')||parseSessionRunnableApp(exported).guestDocument!==parsed.guestDocument)throw Error('Re-export retained untrusted outer host or changed guest');
    await wait(()=>button('Uninstall Module',compiled),'Export still busy');
    await click('Uninstall Module',compiled);
    await wait(()=>repo.getSavedSessionProject(imported.id)?.installed===false&&button('Install into Study Session',compiled),'Compiled uninstall missing');
    if(repo.listSessionSourceProjects()[0].id!==saved.id||repo.listGameModules().some(m=>m.game_type==='study_session'))throw Error('Source or public gate changed');
    const sourceCard=()=>[...host.querySelectorAll('article')].find(a=>a.textContent?.includes(saved.name)&&!a.textContent?.includes('Compiled App (Runnable)'));
    await click('Edit in IDE',await wait(sourceCard,'Editable card missing'));
    const name=await wait(()=>[...host.querySelectorAll<HTMLInputElement>('input')].find(i=>i.value===saved.name),'Name missing');
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value')!.set!.call(name,'Unsaved change');name.dispatchEvent(new Event('input',{bubbles:true}));
    await wait(()=>host.textContent?.includes('Unsaved changes'),'Dirty source not detected');
    await click('Session Game Library');await click('Delete Code',await wait(sourceCard,'Source missing'));
    await wait(()=>host.textContent?.includes('Save or discard unsaved changes'),'Dirty code deletion not blocked');
    if(repo.getSavedSessionProject(saved.id)?.is_compiled_app)throw Error('Dirty project converted');
    await click('Back to Editor');await click('Save Session Module');
    await wait(()=>repo.getSavedSessionProject(saved.id)?.name==='Unsaved change'&&button('Session Game Library'),'Saved edit missing');
    await click('Session Game Library');
    const renamedCard=()=>[...host.querySelectorAll('article')].find(a=>a.textContent?.includes('Unsaved change'));
    await click('Install into Study Session',await wait(renamedCard,'Renamed card missing'));
    await wait(()=>repo.getSavedSessionProject(saved.id)?.installed&&button('Uninstall Module',renamedCard()!),'Source install missing');
    await click('Delete Code',renamedCard()!);const dialog=await wait(()=>host.querySelector('dialog[open]'),'Conversion confirmation missing');
    await click('Cancel',dialog);await wait(()=>!host.querySelector('dialog[open]'),'Cancel failed');
    if(repo.getSavedSessionProject(saved.id)?.is_compiled_app)throw Error('Cancel deleted source');
    const stale=repo.getProjectAssetSaveToken(saved.id)!;
    await click('Delete Code',renamedCard()!);
    const confirm=await wait(()=>host.querySelector('dialog[open]'),'Conversion dialog missing');
    await click('Delete Code & Keep App',confirm);
    await wait(()=>repo.getSavedSessionProject(saved.id)?.is_compiled_app&&host.textContent?.includes('Editable code deleted.'),'Conversion missing');
    const retained=repo.getSavedSessionProject(saved.id)!;
    if(!retained.installed||retained.name!=='Unsaved change'||retained.source_code!==''||retained.files!==undefined||retained.supported_types.length!==2)throw Error('Retained identity or metadata mismatch');
    if(button('Edit in IDE',renamedCard()!)||button('Delete Code',renamedCard()!))throw Error('Compiled card offers source actions');
    let rejected=false;try{await repo.retainSessionRunnableAndDeleteSource(stale);}catch(e){rejected=e instanceof LocalLibraryConflictError;}
    if(!rejected)throw Error('Stale source token was accepted');
    await click('Back to Editor');await wait(()=>host.textContent?.includes('New project'),'Converted editor draft was not cleared');
  }finally{URL.createObjectURL=originalURL;HTMLAnchorElement.prototype.click=originalClick;root.unmount();host.remove();db.close();}
}


export async function verifySharedSessionIdeRoute(stage:HTMLElement){
  const db=await OfflineSqliteDatabase.open({backend:new MemoryPersistenceBackend()}),repo=new StudyRepository(db);
  const host=document.createElement('div');stage.append(host);const root=createRoot(host);
  let guard:((proceed:()=>void)=>void)|null=null,configured=0,departed=0,refreshes=0;
  const props={integrationType:'study_session' as const,modules:[],sets:[],repo,onModulesChanged:()=>{refreshes++;},onOpenStudyConfigurator:()=>{configured++;},registerNavigationGuard:(next:((proceed:()=>void)=>void)|null)=>{guard=next;}};
  async function wait<T>(read:()=>T|undefined|null|false,label:string):Promise<T>{const end=Date.now()+12000;while(Date.now()<end){const value=read();if(value)return value;await new Promise(r=>setTimeout(r,30));}throw Error(label+' '+host.textContent?.slice(0,400));}
  const button=(label:string,scope:ParentNode=host)=>[...scope.querySelectorAll<HTMLButtonElement>('button')].find(b=>!b.disabled&&b.textContent?.trim().startsWith(label));
  const click=async(label:string,scope:ParentNode=host)=>(await wait(()=>button(label,scope),label+' missing')).click();
  const attemptDeparture=()=>{if(!guard)throw Error('Navigation guard missing');guard(()=>{departed++;});};
  try{
    await repo.ensureBuiltinGameModules();
    root.render(createElement(GameModulesIdeView,props));
    await wait(()=>host.textContent?.includes('Game Category Not Available'),'Public gate failed closed');
    if(button('New Session Game'))throw Error('Public route exposed session editor');
    root.render(createElement(SessionGameModulesIdeView,props));
    await wait(()=>host.querySelector('nav[aria-label=Breadcrumb]')&&button('Installed Modules'),'Shared header missing');
    if(button('Import from GitHub')||button('Configure Study Session'))throw Error('Unsupported actions exposed');
    await click('New Game Module');
    await wait(()=>host.querySelector('nav[aria-label="Game creation steps"]'),'Shared stepper missing');
    await click('Next: Select Study Item Support');
    await click('Flashcard');
    await wait(()=>host.querySelector('nav[aria-label="Game creation steps"]')?.textContent?.includes('Flashcard'),'Multi-type stepper summary missing');
    await click('Next: Code & Live Test');
    await wait(()=>host.querySelector('iframe')&&button('Next'),'Session preview not mounted');
    const explorer=await wait(()=>host.querySelector('[aria-label="Project Explorer"]'),'Shared File Explorer missing');
    const press=async(label:string)=>(await wait(()=>explorer.querySelector<HTMLButtonElement>('button[aria-label="'+label+'"]'),'Missing '+label)).click();
    const fill=(input:HTMLInputElement,value:string)=>{Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value')!.set!.call(input,value);input.dispatchEvent(new Event('input',{bubbles:true}));};
    await press('New File');fill(await wait(()=>host.querySelector<HTMLInputElement>('#ide-new-file-input'),'File input missing'),'src/helper.js');await press('Create File');
    await wait(()=>explorer.querySelector('button[aria-label="Duplicate src/helper.js"]'),'New file missing');
    await press('Duplicate src/helper.js');await wait(()=>explorer.querySelector('button[aria-label="Rename src/helper.copy.js"]'),'Duplicate missing');
    await press('Rename src/helper.copy.js');fill(await wait(()=>explorer.querySelector<HTMLInputElement>('input[aria-label="Rename src/helper.copy.js"]'),'Rename input missing'),'src/renamed.js');await press('Confirm rename');
    await wait(()=>explorer.querySelector('button[aria-label="Delete src/renamed.js"]'),'Rename missing');await press('Delete src/renamed.js');
    await wait(()=>!explorer.querySelector('button[aria-label="Delete src/renamed.js"]'),'Delete missing');
    const name=await wait(()=>[...host.querySelectorAll<HTMLInputElement>('input')].find(i=>i.value==='Custom Session Game'),'Game name missing');
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value')!.set!.call(name,'Shared route session');name.dispatchEvent(new Event('input',{bubbles:true}));
    await wait(()=>host.textContent?.includes('Unsaved changes'),'Dirty state missing');
    await click('Installed Modules');await click('Game Module IDE');
    await wait(()=>[...host.querySelectorAll<HTMLInputElement>('input')].some(i=>i.value==='Shared route session'),'Library switch lost draft');
    attemptDeparture();let dialog=await wait(()=>host.querySelector('dialog[open]'),'Route guard missing');
    await click('Cancel',dialog);await wait(()=>!host.querySelector('dialog[open]'),'Cancel failed');
    if(departed!==0)throw Error('Cancelled route departure ran');
    await click('Save Session Module');await wait(()=>repo.listSessionSourceProjects()[0]?.name==='Shared route session'&&button('Install Session Module'),'Shared route save missing');
    if(!repo.listSessionSourceProjects()[0].files?.some(f=>f.path==='src/helper.js'))throw Error('Explorer changes not saved');
    await click('Install Session Module');await wait(()=>repo.listSessionSourceProjects()[0]?.installed&&button('Uninstall Session Module'),'Shared route install missing');
    if(refreshes<2||configured!==0)throw Error('Host callback mismatch');
    attemptDeparture();if(Number(departed)!==1)throw Error('Clean route departure blocked');
    root.render(createElement(GameModulesIdeView,{...props,integrationType:'standard_study',modules:repo.listGameModules()}));
    await wait(()=>host.querySelector('h1')?.textContent==='Standard Study Games','Standard route did not return');
    if(host.textContent?.includes('Shared route session'))throw Error('Session draft leaked into Standard');
  }finally{root.unmount();host.remove();db.close();}
}
