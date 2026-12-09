import { spawn } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import {mkdtemp,readFile,readdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {once} from 'node:events';

const origin = 'http://127.0.0.1:4174';
const page = origin + '/tests/browser/p05.html?quota=1';
const driver = 'http://127.0.0.1:9515';
const children = [];
let session;
const downloads=await mkdtemp(resolve(tmpdir(),'studyverse-p06-files-'));
const frameworks=['vanilla','react','canvas2d','web_components'];
const route=()=>'/session/'+encodeURIComponent(session);
function start(command, args) {
  const child = spawn(command, args, {stdio: ['ignore', 'inherit', 'inherit']});
  child.failure = null;
  child.on('error', error => { child.failure = error; });
  children.push(child);
  return child;
}
async function waitUntil(action, description, timeoutMs = 45000) {
  const end = Date.now() + timeoutMs;
  let lastError;
  while (Date.now() < end) {
    for (const child of children) {
      if (child.failure) throw child.failure;
      if (child.exitCode !== null || child.signalCode !== null) throw new Error('Verification process exited unexpectedly.');
    }
    try {
      const result = await action();
      if (result) return result;
    } catch (error) { lastError = error; }
    await delay(250);
  }
  throw new Error(description + ' timed out.' + (lastError ? ' ' + lastError.message : ''));
}
async function command(method, path, payload) {
  const response = await fetch(driver + path, {
    method,
    headers: {'Content-Type':'application/json'},
    ...(payload === undefined ? {} : {body:JSON.stringify(payload)}),
    // Browser process startup can take longer on a busy CI runner.
    signal:AbortSignal.timeout(method==='POST'&&path==='/session'?60000:20000),
  });
  const result = await response.json();
  if (!response.ok || result.value?.error) throw new Error(result.value?.message ?? 'WebDriver command failed: ' + path);
  return result.value;
}
async function execute(script,args=[]) {
  return command('POST',route()+'/execute/sync',{script,args});
}
const cdp=(cmd,params={})=>command('POST',route()+'/goog/cdp/execute',{cmd,params});
const check=(value,message)=>{if(!value)throw Error(message);};
const fileViewportPairs=[[390,844],[320,568],[430,932],[768,1024]];
const fileViewportSequence=fileViewportPairs.flatMap(([w,h])=>[[w,h],[h,w],[w,h]]);
const fileMatrix=new Map();
async function emulateFileViewport(width,height){
  await cdp('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:true,screenOrientation:{type:width<height?'portraitPrimary':'landscapePrimary',angle:width<height?0:90}});
  await waitUntil(()=>execute('return innerWidth===arguments[0]&&innerHeight===arguments[1];',[width,height]),'Standalone viewport '+width+'x'+height);
}
async function tapFileControl(label,id){
  const point=await waitUntil(()=>execute("const b=document.getElementById(arguments[0]);if(!b||b.disabled||!b.getClientRects().length)return null;b.scrollIntoView({block:'center'});const r=b.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2;return x>=0&&x<innerWidth&&y>=0&&y<innerHeight&&b.contains(document.elementFromPoint(x,y))?{x,y}:null;",[id]),label+' reachable '+id);
  await cdp('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[point]});await cdp('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
}
function fileCase(category,framework){
  const key=category+'-'+framework;
  check(!fileMatrix.has(key),'Duplicate standalone case '+key);
  const entry={category,framework,orientation:[],fallback:[],disabled:[]};
  fileMatrix.set(key,entry);return entry;
}
function filePresentation(category){
  return category==='session'?{root:'#sv-standalone-root',stage:'#sv-session-stage iframe',prefix:'sv-standalone-'}:{root:'html',stage:'#game-root > :first-child',prefix:'sv-standard-'};
}
async function verifyFileFallback(entry){
  const {root,stage,prefix}=filePresentation(entry.category),label=entry.category+' '+entry.framework;
  const open=async()=>{if(!await execute("return document.getElementById(arguments[0]).open;",[prefix+'menu']))await tapFileControl(label,prefix+'menu-open');};
  const resumeId=entry.category==='session'?'sv-standalone-resume':await execute("const b=document.querySelector('#sv-standard-menu button');if(!b)return null;b.id='sv-p07a-test-resume';return b.id;");
  check(resumeId,'Missing standalone resume control');
  check(await execute("const r=document.querySelector(arguments[0]),s=document.querySelector(arguments[1]);if(!r||!s||!document.fullscreenEnabled||document.fullscreenElement||typeof r.requestFullscreen!=='function')return false;window.__p07aFileFallback={r,s,descriptor:Object.getOwnPropertyDescriptor(r,'requestFullscreen'),original:r.requestFullscreen};return true;",[root,stage]),label+' normal fullscreen capability');
  try{
    for(const kind of ['missing-method','rejected-request']){
      await execute("const m=window.__p07aFileFallback;m.calls=0;Object.defineProperty(m.r,'requestFullscreen',{configurable:true,writable:true,value:arguments[0]==='missing-method'?undefined:()=>{m.calls++;return Promise.reject(Error('Synthetic fullscreen rejection'));}});",[kind]);
      await open();await tapFileControl(label,prefix+'fullscreen');
      const notice=await waitUntil(()=>execute("const m=window.__p07aFileFallback,n=document.getElementById(arguments[0]);return n&&!n.hidden&&n.getClientRects().length&&n.textContent.includes('Device fullscreen unavailable.')&&!document.fullscreenElement&&m.calls===arguments[1]?{text:n.textContent,calls:m.calls}:null;",[prefix+'fullscreen-notice',kind==='missing-method'?0:1]),label+' '+kind+' fallback notice',10000);
      await tapFileControl(label,resumeId);
      const state=await execute("const m=window.__p07aFileFallback,r=document.querySelector(arguments[0]),s=document.querySelector(arguments[1]),q=s?.getBoundingClientRect();return {sameRoot:r===m.r,sameStage:s===m.s,opaque:s?.tagName==='IFRAME'?s.getAttribute('sandbox')==='allow-scripts'&&s.contentDocument===null:null,fullscreen:!!document.fullscreenElement,width:q?.width??0,height:q?.height??0,menuClosed:!document.getElementById(arguments[2]).open};",[root,stage,prefix+'menu']);
      check(state.sameRoot&&state.sameStage&&state.opaque!==false&&!state.fullscreen&&state.width>0&&state.height>0&&state.menuClosed,label+' fallback lost stage');
      const sample={kind,notice,...state};entry.fallback.push(sample);console.log('P07A DISPOSABLE FILE FALLBACK '+JSON.stringify({category:entry.category,framework:entry.framework,...sample}));
    }
  }finally{
    check(await execute("const m=window.__p07aFileFallback;if(m.descriptor)Object.defineProperty(m.r,'requestFullscreen',m.descriptor);else delete m.r.requestFullscreen;const ok=m.r.requestFullscreen===m.original;delete window.__p07aFileFallback;return ok;"),label+' fullscreen method restoration');
    if(entry.category==='standard')await execute("document.getElementById('sv-p07a-test-resume')?.removeAttribute('id');");
  }
  await open();
}
async function verifyFileDisabledCapability(entry,path,ready){
  const {root,stage,prefix}=filePresentation(entry.category),label=entry.category+' '+entry.framework;
  // Only the synthetic top-level file document sees the capability override.
  // No origin, network, sandbox or browser security policy changes.
  const preload=await cdp('Page.addScriptToEvaluateOnNewDocument',{source:"if(window===window.top&&location.protocol==='file:')Object.defineProperty(document,'fullscreenEnabled',{configurable:true,get:()=>false});"});
  try{
    await command('POST',route()+'/url',{url:pathToFileURL(path).href});
  }finally{await cdp('Page.removeScriptToEvaluateOnNewDocument',{identifier:preload.identifier});}
  await waitUntil(ready,label+' native-disabled file ready');
  check(await execute("return document.fullscreenEnabled===false&&document.getElementById(arguments[0]).hidden;",[prefix+'fullscreen']),label+' fullscreen control should be hidden at launch');
  await execute("window.__p07aDisabledStage=document.querySelector(arguments[0]);",[stage]);
  await cdp('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:1});
  try{
    for(const [width,height] of [[390,844],[844,390]]){
      await emulateFileViewport(width,height);
      await tapFileControl(label,prefix+'menu-open');
      const sample=await execute("const s=document.querySelector(arguments[0]),q=s?.getBoundingClientRect(),b=document.getElementById(arguments[1]),m=document.getElementById(arguments[2]);return {width:innerWidth,height:innerHeight,sameStage:s===window.__p07aDisabledStage,opaque:s?.tagName==='IFRAME'?s.getAttribute('sandbox')==='allow-scripts'&&s.contentDocument===null:null,stageWidth:q?.width??0,stageHeight:q?.height??0,hidden:b.hidden&&!b.getClientRects().length,menuOpen:m.open,fullscreenEnabled:document.fullscreenEnabled,fullscreen:!!document.fullscreenElement};",[stage,prefix+'fullscreen',prefix+'menu']);
      check(sample.sameStage&&sample.opaque!==false&&sample.stageWidth>0&&sample.stageHeight>0&&sample.hidden&&sample.menuOpen&&sample.fullscreenEnabled===false&&!sample.fullscreen,label+' native-disabled fallback failed');
      const resumeId=entry.category==='session'?'sv-standalone-resume':await execute("const b=document.querySelector('#sv-standard-menu button');b.id='sv-p07a-test-resume';return b.id;");
      await tapFileControl(label,resumeId);
      if(entry.category==='standard')await execute("document.getElementById('sv-p07a-test-resume')?.removeAttribute('id');");
      check(await execute("return !document.getElementById(arguments[0]).open;",[prefix+'menu']),label+' native-disabled resume failed');
      entry.disabled.push(sample);console.log('P07A DISPOSABLE FILE DISABLED '+JSON.stringify({category:entry.category,framework:entry.framework,...sample}));
    }
  }finally{await cdp('Emulation.clearDeviceMetricsOverride');await cdp('Emulation.setTouchEmulationEnabled',{enabled:false});}
  // New normal document restores native capability and runs all existing gameplay.
  await command('POST',route()+'/url',{url:pathToFileURL(path).href});
  await waitUntil(ready,label+' normal file ready after disabled probe');
  check(await execute("return document.fullscreenEnabled===true&&!document.getElementById(arguments[0]).hidden;",[prefix+'fullscreen']),label+' native capability not restored');
}
try {
  // Never navigate to the deployed app or use a real browser/account profile.
  // Own the actual server process so it can be stopped before file:// tests.
  const vite=start(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port','4174','--strictPort']);
  await waitUntil(async () => {
    const response = await fetch(page, {signal:AbortSignal.timeout(2000)});
    return response.ok && (await response.text()).includes('Phase 5 browser verification');
  }, 'Local Vite verification page');
  start('chromedriver', ['--port=9515','--allowed-ips=127.0.0.1']);
  await waitUntil(async () => {
    const response = await fetch(driver + '/status', {signal:AbortSignal.timeout(2000)});
    return response.ok && (await response.json()).value?.ready;
  }, 'ChromeDriver readiness');
  const opened = await command('POST','/session',{capabilities:{alwaysMatch:{
    browserName:'chrome',
    'goog:chromeOptions':{
      // CI uses a disposable trusted fixture, with software WebGL. Do not
      // change Chrome sandbox/origin/network security settings or live app CSP.
      prefs:{'download.default_directory':downloads,'download.prompt_for_download':false,'download.directory_upgrade':true},
      args:['--headless','--window-size=1024,768','--use-angle=swiftshader','--enable-unsafe-swiftshader'],
    },
  }}});
  session = opened.sessionId;
  if (!session) throw new Error('ChromeDriver did not return a session ID.');
  console.log('Browser version:', opened.capabilities?.browserVersion);
  console.log('CI graphics path: software WebGL; no physical GPU benchmark.');
  await command('POST','/session/' + encodeURIComponent(session) + '/url',{url:page});
  await waitUntil(async () => execute("return Boolean(document.getElementById('run') && document.getElementById('report') && document.readyState === 'complete');"), 'Verification UI');
  await execute("document.getElementById('run').click(); return true;");
  async function quotaOverride(value){
    await command('POST','/session/'+encodeURIComponent(session)+'/goog/cdp/execute',{cmd:'Storage.overrideQuotaForOrigin',params:{origin,...(value===undefined?{}:{quotaSize:value})}});
  }
  // Require a finished report, not merely an enabled button at startup.
  const result = await waitUntil(async () => {
    const data = await execute("return {running:document.getElementById('run').disabled, report:document.getElementById('report').textContent, quota:document.documentElement.dataset.p05Quota};");
    if(data.quota==='limit'||data.quota==='reset'){
      await quotaOverride(data.quota==='limit'?1:undefined);
      const status=await command('POST','/session/'+encodeURIComponent(session)+'/goog/cdp/execute',{cmd:'Storage.getUsageAndQuota',params:{origin}});
      if(data.quota==='limit'&&(!status.overrideActive||status.quota!==1))throw Error('Chrome did not apply the expected quota override.');
      if(data.quota==='reset'&&status.overrideActive)throw Error('Chrome did not reset the quota override.');
      console.log('Controlled quota:',JSON.stringify({phase:data.quota,quota:status.quota,overrideActive:status.overrideActive}));
      await execute('document.documentElement.dataset.p05Quota='+JSON.stringify(data.quota+'-ack'));
    }
    return !data.running && data.report !== 'Not run.' && data.report.trim() ? data.report : false;
  }, 'Browser verification report', 240000);
  console.log(result);
  if (result.includes('FAIL:') ||
      !result.includes('PASS: real PNG encode/decode') ||
      !result.includes('PASS: actual SQL.js metadata and binary IndexedDB stores') ||
      !result.includes('PASS: live SQLite persistence classes') ||
      !result.includes('PASS: coordinated application asset records') ||
      !result.includes('PASS: version 2 multi-project library backup') ||
      !result.includes('PASS: additive IndexedDB version barrier') ||
      !result.includes('PASS: v2 binary IndexedDB migration') ||
      !result.includes('PASS: Manual texture stage remains committed') ||
      !result.includes('PASS: actual WebGL shader draw/pixel readback') ||
      !result.includes('PASS: actual shared game renderer previews a validated local PNG WebGL texture') ||
      !result.includes('PASS: actual IDE persistent PNG import') ||
      !result.includes('PASS: public Settings backup review') ||
      !result.includes('PASS: actual Practice player opens saved PNG WebGL assets') ||
      !result.includes('PASS: validated saved PNG installation via module library') ||
      !result.includes('PASS: actual library PNG runnable download payload') ||
      !result.includes('PASS: Delete Code confirmation/cancel') ||
      !result.includes('PASS: actual Three.js Starter action, source-only save and validated installation') ||
      !result.includes('PASS: Three.js saved source install, Practice, IDE Live Test, Download App, import, backup and Delete Code / Keep App') ||
      !result.includes('PASS: shared compiler Three.js textured WebGL 2 source and compiled runnable') ||
      !result.includes('PASS: actual Babylon.js Starter action, source-only save and validated installation') ||
      !result.includes('PASS: Babylon.js saved source install, Practice, IDE Live Test, Download App, import, backup and Delete Code / Keep App') ||
      !result.includes('PASS: shared compiler Babylon.js textured WebGL 2 source and compiled runnable') ||
      !result.includes('PASS: P06 persistent session sandbox') ||
      !result.includes('PASS: P06 Practice host confirmation') ||
      !result.includes('PASS: P06 shared authoring picker') ||
      !result.includes('PASS: P06 session-level setup compatibility') ||
      !result.includes('PASS: P06 React session candidate') ||
      !result.includes('PASS: P06 Canvas 2D session candidate') ||
      !result.includes('PASS: P06 Web Components session candidate') ||
      !result.includes('PASS: P06 standalone session candidate') ||
      !result.includes('PASS: P06 shared session library source export') ||
      !result.includes('PASS: P06 shared public IDE route') ||
      !result.includes('PASS: P06 saved compiled Practice') ||
      !result.includes('PASS: P06 compiled session selection') ||
      !result.includes('PASS: P06 four-framework atomic source conversion') ||
      !result.includes('PASS: P07 four-framework source and compiled Adventure runtime') ||
      !result.includes('P07 PERFORMANCE ') ||
      !result.includes('PASS: mixed decoded single-joint skin, inverse bind, LINEAR keyframes and GPU PNG texture') ||
      !result.includes('PASS: controlled mixed PNG/GLB quota failure preserves exact source and assets') ||
      !result.includes('PASS: controlled Chrome quota failure rejects real IndexedDB write') ||
      !result.includes('All development browser checks passed.')) {
    throw new Error('One or more required browser verification checks failed.');
  }
  // Actual downloads from the gated library in a disposable developer page.
  // Do not expose the verification workbench or activate the product category.
  await command('POST',route()+'/url',{url:origin+'/tests/browser/p06-downloads.html'});
  await waitUntil(()=>execute("return document.getElementById('fixture-ready')?.textContent==='Ready';"),'Session export fixture');
  await cdp('Browser.setDownloadBehavior',{behavior:'allow',downloadPath:downloads});
  // The shared workbench opens its library directly. Require all four actual
  // source cards and their export actions before initiating any downloads.
  await waitUntil(()=>execute("const cards=[...document.querySelectorAll('#stage article')];return arguments[0].every(name=>cards.some(card=>card.querySelector('h2')?.textContent.trim()===name&&[...card.querySelectorAll('button')].some(b=>b.textContent.trim()==='Download App'&&!b.disabled)));",[frameworks.map(f=>'P06-'+f)]),'Shared Session library source cards ready');
  const paths=[];
  for(const framework of frameworks){
    const name='P06-'+framework;
    await waitUntil(()=>execute("const card=[...document.querySelectorAll('article')].find(a=>a.querySelector('h2')?.textContent.trim()===arguments[0]);const b=card&&[...card.querySelectorAll('button')].find(b=>b.textContent.trim()==='Download App'&&!b.disabled);if(!b)return false;b.click();return true;",[name]),name+' Download App');
    // The real library lowercases names and replaces punctuation with hyphens.
    // Keep these expectations explicit, including the web_components case.
    const slug={vanilla:'p06-vanilla',react:'p06-react',canvas2d:'p06-canvas2d',web_components:'p06-web-components'}[framework];
    const path=resolve(downloads,slug+'.studyverse-app.html');
    try{
      await waitUntil(()=>execute("return [...document.querySelectorAll('#stage [role=status]')].some(n=>n.textContent.trim()===arguments[0]);",[name+' exported as a standalone sample session.']),name+' successful library export');
      await waitUntil(async()=>{
        const bytes=await readFile(path),html=bytes.toString('utf8');
        return bytes.byteLength<=10*1024*1024&&html.endsWith('</html>')&&html.includes('sv-session-config')&&html.includes('StudyVerseSessionStandalone');
      },name+' complete downloaded file');
    }catch(error){
      // Only this disposable download directory and synthetic fixture UI.
      console.error('Synthetic Session download diagnostics:',JSON.stringify({name,expected:slug+'.studyverse-app.html',files:await readdir(downloads),ui:await execute("return {alerts:[...document.querySelectorAll('#stage [role=alert]')].map(n=>n.textContent.trim()),status:[...document.querySelectorAll('#stage [role=status]')].map(n=>n.textContent.trim())};")}));
      throw error;
    }
    paths.push(path);
  }
  const standardPaths=[];
  for(const framework of frameworks){
    await waitUntil(()=>execute("const b=[...document.querySelectorAll('button')].find(b=>b.textContent.trim()===arguments[0]);if(!b)return false;b.click();return true;",['Download Standard '+framework]),'Standard '+framework+' export');
    const path=resolve(downloads,'P07A-standard-'+framework+'.studyverse-app.html');
    await waitUntil(async()=>{const bytes=await readFile(path);return bytes.byteLength<=10*1024*1024&&bytes.toString('utf8').endsWith('</html>')&&bytes.toString('utf8').includes('sv-standard-menu-open');},'Complete Standard '+framework+' file');
    standardPaths.push(path);
  }
  console.log('PASS: all four Standard compiled guests stayed opaque and omitted standalone presentation controls.');
  // Stop Vite itself and verify that the origin is unreachable. The existing
  // child-process guard still monitors ChromeDriver, not the stopped server.
  const ended=once(vite,'exit');
  vite.kill();await ended;children.splice(children.indexOf(vite),1);
  let reachable=false;
  try{await fetch(origin,{signal:AbortSignal.timeout(2000)});reachable=true;}catch{}
  check(!reachable,'Verification HTTP origin is still reachable.');
  await cdp('Network.enable');
  await cdp('Network.emulateNetworkConditions',{offline:true,latency:0,downloadThroughput:0,uploadThroughput:0});
  for(let i=0;i<frameworks.length;i++)await verifyOfflineSessionFile(frameworks[i],paths[i]);
  for(let i=0;i<frameworks.length;i++)await verifyOfflineStandardFile(frameworks[i],standardPaths[i]);
  const expected=['session','standard'].flatMap(c=>frameworks.map(f=>c+'-'+f)).sort();
  check(JSON.stringify([...fileMatrix.keys()].sort())===JSON.stringify(expected)&&[...fileMatrix.values()].every(e=>e.orientation.length===12&&e.fallback.length===2&&e.disabled.length===2&&new Set(e.orientation.map(s=>s.width+'x'+s.height)).size===8),'Incomplete disposable file matrix');
  console.log('PASS: eight Session/Standard standalone files, 96 orientation observations, 16 missing/rejected fullscreen trials, 16 native-disabled launch observations; native capability restored and existing grading/replay passed.');
} catch (error) {
  console.error('P05 browser verification failed:', error);
  process.exitCode = 1;
} finally {
  if (session) {
    try { await command('DELETE','/session/' + encodeURIComponent(session)); }
    catch (error) { console.error('Browser cleanup failed:', error); process.exitCode = 1; }
  }
  for (const child of children.reverse()) child.kill();
  await rm(downloads,{recursive:true,force:true,maxRetries:5,retryDelay:200});
}


async function verifyOfflineSessionFile(framework,path){
  const label='P06 '+framework;
  await command('POST',route()+'/url',{url:pathToFileURL(path).href});
  const outerText=(id,part)=>execute("return document.getElementById(arguments[0])?.textContent.includes(arguments[1])===true;",[id,part]);
  const ready=()=>execute("const mode=document.getElementById('sv-session-mode');return location.protocol==='file:'&&!navigator.onLine&&mode&&Array.from(mode.options).map(o=>o.value).sort().join(',')==='after_answering,review_at_end'&&document.getElementById('sv-session-next')?.disabled===false&&document.querySelector('iframe')?.getAttribute('sandbox')==='allow-scripts'&&document.querySelector('iframe').contentDocument===null;");
  const press=async id=>waitUntil(()=>execute("if(!document.getElementById('sv-standalone-menu').open)document.getElementById('sv-standalone-menu-open').click();const b=document.getElementById(arguments[0]);if(!b||b.disabled||!b.getClientRects().length)return false;b.click();return true;",[id]),label+' '+id);
  const progress=part=>waitUntil(()=>outerText('sv-session-progress',part),label+' '+part);
  async function guestButton(text){
    await execute("if(document.getElementById('sv-standalone-menu').open)document.getElementById('sv-standalone-resume').click();");
    const frame=await waitUntil(()=>execute("return document.querySelector('#sv-session-stage iframe');"),label+' isolated frame');
    await command('POST',route()+'/frame',{id:frame});
    try{
      await waitUntil(()=>execute("const root=document.querySelector('study-session-game')?.shadowRoot||document;const b=[...root.querySelectorAll('button')].find(b=>!b.disabled&&b.textContent.trim()===arguments[0]);if(!b)return false;b.click();return true;",[text]),label+' guest '+text);
    }finally{await command('POST',route()+'/frame',{id:null});}
  }
  async function complete(mode){
    await waitUntil(ready,label+' offline guest active');
    await progress('Item 1 of 2 · 0 answered');
    await execute("window.__p06Frame=document.querySelector('iframe');");
    await guestButton('Reveal Answer');await guestButton('Mark as Reviewed');await progress('1 answered');
    await press('sv-session-next');await progress('Item 2 of 2');
    check(await execute("return document.querySelector('iframe')===window.__p06Frame;"),label+' navigation remounted the guest');
    await guestButton('6');await progress('2 answered');
    if(mode==='review_at_end')check(await execute("return document.getElementById('sv-session-feedback').textContent==='';"),label+' deferred grading leaked');
    else await waitUntil(()=>outerText('sv-session-feedback','Incorrect.'),label+' immediate wrong grading');
    await press('sv-session-edit');
    await guestButton('8');
    if(mode==='after_answering')await waitUntil(()=>outerText('sv-session-feedback','Correct answer.'),label+' immediate replacement grading');
    else await waitUntil(()=>execute("return !document.getElementById('sv-session-edit').disabled&&document.getElementById('sv-session-feedback').textContent==='';"),label+' deferred replacement accepted');
    await press('sv-session-prev');await progress('Item 1 of 2 · 2 answered');
    await press('sv-session-next');await progress('Item 2 of 2 · 2 answered');
    await press('sv-session-finish');await press('sv-session-confirm-no');
    check(await execute("return document.querySelector('iframe')===window.__p06Frame;"),label+' cancelled finish remounted guest');
    await press('sv-session-finish');await press('sv-session-confirm-yes');
    await progress('Sample session complete');
    await waitUntil(()=>outerText('sv-session-review','Correct answer. · 100%'),label+' trusted final grading');
    await waitUntil(()=>execute("return !window.__p06Frame.isConnected&&!document.querySelector('iframe');"),label+' disposal');
  }
  const entry=fileCase('session',framework);
  await verifyFileDisabledCapability(entry,path,ready);
  await waitUntil(ready,label+' standalone viewport ready');
  await execute("window.__p07aStandaloneFrame=document.querySelector('iframe');");
  const tap=async id=>{
    const point=await waitUntil(()=>execute("const b=document.getElementById(arguments[0]);if(!b||b.disabled)return null;b.scrollIntoView({block:'center'});const r=b.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2;return b.contains(document.elementFromPoint(x,y))?{x,y}:null;",[id]),label+' reachable '+id);
    await cdp('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[point]});await cdp('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  };
  try{
    await cdp('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:1});
    for(const [width,height] of fileViewportSequence){
      await emulateFileViewport(width,height);
      const sample=await execute("const f=document.querySelector('iframe'),r=f.getBoundingClientRect(),b=document.getElementById('sv-standalone-menu-open'),q=b.getBoundingClientRect();return {width:innerWidth,height:innerHeight,stage:{x:r.x,y:r.y,width:r.width,height:r.height},sameFrame:f===window.__p07aStandaloneFrame,opaque:f.getAttribute('sandbox')==='allow-scripts'&&f.contentDocument===null,menuHit:b.contains(document.elementFromPoint(q.x+q.width/2,q.y+q.height/2))};");
      entry.orientation.push(sample);
      console.log('P07A SESSION FILE ORIENTATION '+JSON.stringify({framework,...sample}));
      check(sample.sameFrame&&sample.opaque&&sample.menuHit&&Math.abs(sample.stage.x)<=1&&Math.abs(sample.stage.y)<=1&&Math.abs(sample.stage.width-width)<=1&&Math.abs(sample.stage.height-height)<=1,label+' standalone viewport mismatch');
    }
    await emulateFileViewport(390,844);
    await tap('sv-standalone-menu-open');
    if(await execute('return document.fullscreenEnabled')){
      await verifyFileFallback(entry);
      await tap('sv-standalone-fullscreen');
      await waitUntil(()=>execute("return document.fullscreenElement===document.getElementById('sv-standalone-root')||!document.getElementById('sv-standalone-fullscreen-notice').hidden;"),label+' native fullscreen or fallback');
      const native=await execute("return document.fullscreenElement===document.getElementById('sv-standalone-root');");
      console.log('P07A SESSION FILE NATIVE '+JSON.stringify({framework,native}));
      if(native){await tap('sv-standalone-menu-open');await tap('sv-standalone-fullscreen');await waitUntil(()=>execute('return !document.fullscreenElement'),label+' native fullscreen exit');}
    }
    check(await execute("return document.querySelector('iframe')===window.__p07aStandaloneFrame;"),label+' fullscreen remounted guest');
    if(await execute("return document.getElementById('sv-standalone-menu').open;"))await tap('sv-standalone-resume');
  }finally{await cdp('Emulation.clearDeviceMetricsOverride');await cdp('Emulation.setTouchEmulationEnabled',{enabled:false});}
  await complete('review_at_end');
  await press('sv-session-again');await waitUntil(ready,label+' Play Again');
  check(await execute("return document.querySelector('iframe')!==window.__p06Frame;"),label+' replay reused old frame');
  await progress('Item 1 of 2 · 0 answered');
  // Restart the completed replay in immediate mode using the actual host
  // control; complete the replay first because mode is locked while active.
  await press('sv-session-finish');await press('sv-session-confirm-yes');await progress('Sample session complete');
  await waitUntil(()=>execute("const s=document.getElementById('sv-session-mode');if(!s||s.disabled)return false;s.value='after_answering';s.dispatchEvent(new Event('change',{bubbles:true}));return true;"),label+' select immediate mode');
  await complete('after_answering');
  console.log('PASS: '+label+' actual Download App file:// opens with server stopped and Chrome offline; isolated persistent navigation, flashcard and choice submissions, both grading modes, replacement, confirmation/cancel, disposal and Play Again.');
}

async function verifyOfflineStandardFile(framework,path){
  const label='P07A Standard '+framework;
  await command('POST',route()+'/url',{url:pathToFileURL(path).href});
  const ready=()=>execute("const root=document.getElementById('game-root'),node=root?.firstElementChild,canvas=root?.querySelector('canvas');return location.protocol==='file:'&&!navigator.onLine&&document.documentElement.classList.contains('sv-standalone')&&!!document.getElementById('sv-standard-menu-open')&&!!node&&(arguments[0]!=='canvas2d'||!!canvas&&canvas.width>0&&canvas.height>0);",[framework]);
  const entry=fileCase('standard',framework);
  await verifyFileDisabledCapability(entry,path,ready);
  await waitUntil(ready,label+' sample ready');
  await execute("window.__p07aStandardNode=document.getElementById('game-root').firstElementChild;");
  const tap=async id=>{
    const point=await waitUntil(()=>execute("const b=document.getElementById(arguments[0]);if(!b||b.disabled||!b.getClientRects().length)return null;b.scrollIntoView({block:'center'});const r=b.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2;return b.contains(document.elementFromPoint(x,y))?{x,y}:null;",[id]),label+' reachable '+id);
    await cdp('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[point]});await cdp('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  };
  try{
    await cdp('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:1});
    for(const [width,height] of fileViewportSequence){
      await emulateFileViewport(width,height);
      await waitUntil(()=>execute("const c=document.querySelector('#game-root canvas');return innerWidth===arguments[0]&&innerHeight===arguments[1]&&(arguments[2]!=='canvas2d'||!!c&&Math.abs(c.width-innerWidth)<=1&&Math.abs(c.height-innerHeight)<=1);",[width,height,framework]),label+' settled viewport/backing buffer');
      const sample=await execute("const root=document.getElementById('game-root'),r=root.getBoundingClientRect(),c=root.querySelector('canvas'),b=document.getElementById('sv-standard-menu-open'),q=b.getBoundingClientRect();return {width:innerWidth,height:innerHeight,root:{x:r.x,y:r.y,width:r.width,height:r.height},sameNode:root.firstElementChild===window.__p07aStandardNode,menuHit:b.contains(document.elementFromPoint(q.x+q.width/2,q.y+q.height/2)),canvas:c?{width:c.width,height:c.height,cssWidth:c.clientWidth,cssHeight:c.clientHeight}:null};");
      entry.orientation.push(sample);
      console.log('P07A STANDARD FRAMEWORK FILE '+JSON.stringify({framework,...sample}));
      check(sample.sameNode&&sample.menuHit&&Math.abs(sample.root.x)<=1&&Math.abs(sample.root.y)<=1&&Math.abs(sample.root.width-width)<=1&&sample.root.height>=height-1,label+' viewport or runtime identity mismatch');
    }
    await emulateFileViewport(390,844);
    await tap('sv-standard-menu-open');
    if(await execute('return document.fullscreenEnabled')){
      await verifyFileFallback(entry);
      await tap('sv-standard-fullscreen');
      await waitUntil(()=>execute("return document.fullscreenElement===document.documentElement||!document.getElementById('sv-standard-fullscreen-notice').hidden;"),label+' native or fallback');
      const native=await execute('return document.fullscreenElement===document.documentElement');
      console.log('P07A STANDARD FRAMEWORK NATIVE '+JSON.stringify({framework,native}));
      if(native){await tap('sv-standard-menu-open');await tap('sv-standard-fullscreen');await waitUntil(()=>execute('return !document.fullscreenElement'),label+' native exit');}
    }
    await execute("if(document.getElementById('sv-standard-menu').open)document.querySelector('#sv-standard-menu button').click();");
    check(await execute("return document.getElementById('game-root').firstElementChild===window.__p07aStandardNode;"),label+' fullscreen replaced game node');
    const submit=async()=>{
      if(framework==='canvas2d'){
        const point=await waitUntil(()=>execute("const c=document.querySelector('#game-root canvas'),r=c?.getBoundingClientRect();return r&&c.contains(document.elementFromPoint(r.x+48,r.y+70))?{x:r.x+48,y:r.y+70}:null;"),label+' reachable canvas choice');
        await cdp('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[point]});await cdp('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
      }else{
        await waitUntil(()=>execute("const root=document.getElementById('game-root'),shadow=root.firstElementChild?.shadowRoot,b=(shadow||root).querySelector('.sv-grid button');if(!b||b.disabled)return false;b.click();return true;"),label+' sample answer');
      }
      await waitUntil(()=>execute("return document.getElementById('sv-standalone-banner').classList.contains('visible')&&document.getElementById('sv-standalone-text').textContent.startsWith('Response submitted:');"),label+' sample submitted');
    };
    await submit();await tap('sv-standalone-reset');
    await waitUntil(()=>execute("const root=document.getElementById('game-root');return root.firstElementChild&&root.firstElementChild!==window.__p07aStandardNode&&!window.__p07aStandardNode.isConnected&&!document.getElementById('sv-standalone-banner').classList.contains('visible');"),label+' explicit Play Again remount');
    await submit();
    console.log('PASS: '+label+' production builder file opens offline, rotates, keeps game node, fullscreen, submits and explicitly replays.');
  }finally{await cdp('Emulation.clearDeviceMetricsOverride');await cdp('Emulation.setTouchEmulationEnabled',{enabled:false});}
}
