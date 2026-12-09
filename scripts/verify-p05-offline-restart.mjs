// CI-only production build with loopback synthetic auth. No real account,
// secrets, deployed origin, or production authentication bypass is used.
import {createServer} from 'node:http';
import {spawn} from 'node:child_process';
import {mkdtemp,mkdir,readFile,rm,writeFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {tmpdir} from 'node:os';
import {resolve,extname,sep} from 'node:path';
import {createHash} from 'node:crypto';
import {setTimeout as delay} from 'node:timers/promises';
const origin='http://127.0.0.1:4175',driver='http://127.0.0.1:9516';
const releaseCandidate=process.argv.includes('--session-release-candidate');
const adventureCandidate=process.argv.includes('--adventure-release-candidate');
const independentEnabled=process.argv.includes('--independent-enabled');
if(adventureCandidate&&!releaseCandidate)throw Error('Adventure candidate requires the enabled Session baseline.');
if(independentEnabled&&!adventureCandidate)throw Error('Independent-enabled verification requires the enabled Session and Adventure baseline.');
const gamePerformance=process.argv.includes('--p07a-game-performance-only');
const performanceOnly=gamePerformance||process.argv.includes('--p07a-performance-only');
if(gamePerformance&&(!releaseCandidate||!adventureCandidate))throw Error('Game performance requires enabled public Session and Adventure.');
if(performanceOnly&&(process.env.CI!=='true'||process.env.STUDYVERSE_P06_RESTART_FIXTURE!=='1'||process.env.VITE_SUPABASE_URL!==origin||process.env.VITE_STUDYVERSE_API_URL!==origin||process.env.VITE_SUPABASE_PUBLISHABLE_KEY!=='p05-disposable-public-fixture-key'||!process.env.P07A_PERFORMANCE_DIST||!process.env.P07A_PERFORMANCE_OUTPUT||!/^[0-9a-f]{40}$/.test(process.env.P07A_PERFORMANCE_REVISION??'')))throw Error('Matched performance requires explicit loopback CI and exact revision.');
const dist=resolve(performanceOnly?process.env.P07A_PERFORMANCE_DIST:'dist'),profile=await mkdtemp(resolve(tmpdir(),'studyverse-p05-restart-'));
const signedOutProfile=await mkdtemp(resolve(tmpdir(),'studyverse-p06-signed-out-'));
const publicMixedProfile=await mkdtemp(resolve(tmpdir(),'studyverse-p06-public-mixed-'));
const downloads=resolve(profile,'p05-downloads');
await mkdir(downloads);
const user={id:'00000000-0000-4000-8000-000000000005',aud:'authenticated',role:'authenticated',email:'p05@example.invalid',app_metadata:{provider:'email',providers:['email']},user_metadata:{},created_at:'2026-01-01T00:00:00Z'};
const now=Math.floor(Date.now()/1000),exp=now+3600;
const b64=v=>Buffer.from(JSON.stringify(v)).toString('base64url');
const token=b64({alg:'HS256',typ:'JWT'})+'.'+b64({sub:user.id,aud:'authenticated',role:'authenticated',iat:now,exp})+'.'+Buffer.from('fixture-only').toString('base64url');
const types={'.html':'text/html','.js':'application/javascript','.mjs':'application/javascript','.css':'text/css','.wasm':'application/wasm','.json':'application/json','.webmanifest':'application/manifest+json','.png':'image/png','.svg':'image/svg+xml','.woff2':'font/woff2','.woff':'font/woff','.ico':'image/x-icon','.jpg':'image/jpeg','.webp':'image/webp','.ttf':'font/ttf'};
const check=(condition,message)=>{if(!condition)throw Error(message);};
let authCalls=0,billingCalls=0,session=null,chromeDriver,mobileViewport=null;
const index=await readFile(resolve(dist,'index.html'),'utf8');
const jsPaths=[...index.matchAll(/(?:src|href)=["']\/?(assets\/[^"']+\.js)["']/g)].map(m=>m[1]);
check(jsPaths.length,'Missing built app entry.');
const fixtureHtml=await readFile(resolve(dist,'tests/browser/p06-restart.html'),'utf8');
const fixturePaths=[...fixtureHtml.matchAll(/(?:src|href)=["']\/?(assets\/[^"']+\.js)["']/g)].map(m=>m[1]);
check(fixturePaths.length,'Missing built session restart fixture entry.');
// The multi-entry build can move account configuration into a modulepreload
// chunk. Verify the reachable entry/chunks of both HTML pages, not arbitrary
// files on disk, and require BOTH synthetic markers for each entry.
for(const paths of [jsPaths,fixturePaths]){
  const entry=(await Promise.all([...new Set(paths)].map(p=>readFile(resolve(dist,p),'utf8')))).join('\n');
  check(entry.includes('p05-disposable-public-fixture-key')&&entry.includes(origin),'Build with the explicit loopback fixture environment first.');
}
const server=createServer(async(req,res)=>{
  try{
    const url=new URL(req.url,origin);
    const json=(value,status=200)=>{res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(value));};
    if(url.pathname==='/auth/v1/token'&&req.method==='POST'){
      let body='';for await(const chunk of req){body+=chunk;if(body.length>4096)throw Error('Fixture body too large.');}
      const data=JSON.parse(body);
      if(data.email!==user.email||data.password!=='fixture-only-password')return json({message:'Invalid fixture login'},400);
      authCalls++;return json({access_token:token,token_type:'bearer',expires_in:3600,expires_at:exp,refresh_token:'fixture-refresh',user});
    }
    if(url.pathname==='/v1/me'||url.pathname==='/v1/billing/status'||url.pathname==='/auth/v1/user'){
      if(req.headers.authorization!=='Bearer '+token)return json({message:'Fixture authorization required'},401);
      if(url.pathname==='/auth/v1/user')return json(user);
      if(url.pathname==='/v1/me')return json({profile:{id:user.id,handle:'p05-fixture',display_name:'P05 fixture',account_status:'active'}});
      billingCalls++;return json({active:true,subscription:null,effective_expires_at:new Date(Date.now()+86400000).toISOString()});
    }
    if(req.method!=='GET')return json({message:'Unsupported fixture request'},404);
    if(/^\/(?:api|auth|v1)(?:\/|$)/.test(url.pathname))return json({message:'Unknown fixture route'},404);
    const path=resolve(dist,'.'+decodeURIComponent(url.pathname==='/'?'/index.html':url.pathname));
    if(!path.startsWith(dist+sep))return json({message:'Invalid path'},400);
    const data=await readFile(path);
    res.writeHead(200,{'Content-Type':types[extname(path)]||'application/octet-stream','Cache-Control':'no-store'});res.end(data);
  }catch{res.writeHead(404,{'Content-Type':'text/plain'});res.end('Missing fixture asset');}
});
async function wait(action,label,ms=45000){
  const end=Date.now()+ms;let last;
  while(Date.now()<end){try{const result=await action();if(result)return result;}catch(e){last=e;}await delay(200);}
  throw Error(label+' timed out'+(last?': '+last.message:'.'));
}
async function command(method,path,payload){
  const response=await fetch(driver+path,{method,headers:{'Content-Type':'application/json'},...(payload===undefined?{}:{body:JSON.stringify(payload)}),signal:AbortSignal.timeout(path==='/session'?60000:25000)});
  const data=await response.json();if(!response.ok||data.value?.error)throw Error(data.value?.message||path);return data.value;
}
const route=()=>'/session/'+encodeURIComponent(session);
const execute=(script,args=[])=>command('POST',route()+'/execute/sync',{script,args});
const asyncExecute=(script,args=[])=>command('POST',route()+'/execute/async',{script,args});
const cdp=(cmd,params={})=>command('POST',route()+'/goog/cdp/execute',{cmd,params});
async function open(browserProfile=profile){
  const value=await command('POST','/session',{capabilities:{alwaysMatch:{browserName:'chrome',unhandledPromptBehavior:'ignore','goog:chromeOptions':{prefs:{'download.default_directory':downloads,'download.prompt_for_download':false,'download.directory_upgrade':true},args:['--headless','--window-size=1440,1000','--user-data-dir='+browserProfile,'--use-angle=swiftshader','--enable-unsafe-swiftshader']}}}});
  session=value.sessionId;check(session,'Browser session unavailable.');
}
async function close(){if(session){await command('DELETE',route());session=null;}}
const navigate=()=>command('POST',route()+'/url',{url:origin+'/'});
const contains=(value)=>execute('return document.body?.innerText.includes(arguments[0])',[value]);
const visible=(value)=>wait(()=>contains(value),value);
async function click(label,scope=null){
  if(mobileViewport){
    // Scroll the real control into view, then send trusted touch events.
    // Hit-testing detects clipped/covered controls instead of calling click().
    const point=await wait(()=>execute("const root=arguments[1]?document.querySelector(arguments[1]):document;if(!root)return null;const candidates=[...root.querySelectorAll('button')].filter(b=>!b.disabled&&b.getClientRects().length);const b=candidates.find(b=>b.getAttribute('aria-label')===arguments[0])||candidates.find(b=>b.textContent.trim().startsWith(arguments[0]));if(!b)return null;b.scrollIntoView({block:'center',inline:'nearest'});const r=b.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2,hit=document.elementFromPoint(x,y);return r.width>0&&r.height>0&&r.left>=-1&&r.right<=innerWidth+1&&y>=0&&y<innerHeight&&hit&&b.contains(hit)?{x,y}:null;",[label,scope]),'Reachable mobile control: '+label);
    await cdp('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[point]});
    await cdp('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    return;
  }
  await wait(()=>execute("const root=arguments[1]?document.querySelector(arguments[1]):document;if(!root)return null;const candidates=[...root.querySelectorAll('button')].filter(b=>!b.disabled&&b.getClientRects().length);const b=candidates.find(b=>b.getAttribute('aria-label')===arguments[0])||candidates.find(b=>b.textContent.trim().startsWith(arguments[0]));if(!b)return false;b.click();return true;",[label,scope]),label);
}
async function emulateMobile(width,height){
  await cdp('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:true,screenOrientation:{type:width<height?'portraitPrimary':'landscapePrimary',angle:width<height?0:90}});
  await cdp('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:1});
  mobileViewport={width,height};
  await wait(()=>execute("return innerWidth===arguments[0]&&innerHeight===arguments[1]&&navigator.maxTouchPoints>0;",[width,height]),'Emulated touch viewport');
}
async function restoreDesktop(){
  await cdp('Emulation.clearDeviceMetricsOverride');
  await cdp('Emulation.setTouchEmulationEnabled',{enabled:false});
  mobileViewport=null;
}
async function runMatchedRoutePerformance(){
  // Both builds use the same one-set synthetic library, fresh Chrome profile,
  // cached shell and offline restart. No study completion or real account.
  await close();
  await new Promise(resolve=>{server.close(resolve);server.closeAllConnections();});
  await open();await cdp('Network.enable');await cdp('Network.emulateNetworkConditions',{offline:true,latency:0,downloadThroughput:0,uploadThroughput:0});
  const start=performance.now();
  await navigate();await visible('Local Offline Workspace');await visible('Untitled Study Set');
  const offlineReadyMs=performance.now()-start;
  check(await execute('return !navigator.onLine&&!!navigator.serviceWorker.controller'),'Matched run not offline/worker-controlled');
  check(await cacheReady(),'Matched run missing precache');
  const environment=await execute("return {userAgent:navigator.userAgent,hardwareConcurrency:navigator.hardwareConcurrency,deviceMemory:navigator.deviceMemory??null};");
  const rows=[];
  try{
    for(const [surface,label,heading] of [['dashboard','Dashboard','Recent Study Sets'],['library','Library','Study Sets Library']]){
      await restoreDesktop();await click(label);await visible(heading);
      await emulateMobile(390,844);
      await wait(()=>execute("const h=document.querySelector('h1');if(!h)return false;window.__p07aPerfHeading=h;return true;"),surface+' matched heading');
      for(let i=0;i<=5;i++){
        for(const [width,height] of [[844,390],[390,844]]){
          const before=await execute('return performance.now();'),wallStart=performance.now();
          await emulateMobile(width,height);
          const emulationEnded=performance.now();
          const data=await asyncExecute("const done=arguments[arguments.length-1],requested=performance.now();requestAnimationFrame(()=>{const first=performance.now();requestAnimationFrame(()=>{const h=document.querySelector('h1'),at=performance.now();done({at,firstFrameWaitMs:first-requested,secondFrameWaitMs:at-first,width:innerWidth,height:innerHeight,scrollWidth:document.documentElement.scrollWidth,sameHeading:h===window.__p07aPerfHeading,headingVisible:!!h?.getClientRects().length});});});");
          const wallEnd=performance.now(),wallMs=wallEnd-wallStart;
          const phases={emulationWallMs:emulationEnded-wallStart,settleWallMs:wallEnd-emulationEnded,firstFrameWaitMs:data.firstFrameWaitMs,secondFrameWaitMs:data.secondFrameWaitMs};
          check(Object.values(phases).every(v=>Number.isFinite(v)&&v>=0),surface+' invalid route phase timing');
          check(data.width===width&&data.height===height&&data.sameHeading&&data.headingVisible&&Number.isFinite(data.at-before)&&data.at>=before&&Number.isFinite(wallMs),surface+' invalid matched sample');
          // Keep overflow as a measured outcome for both revisions, not a
          // prerequisite that excludes the old responsive implementation.
          if(i>0)rows.push({surface,iteration:i,width,height,browserMs:data.at-before,wallMs,phases,scrollWidth:data.scrollWidth,overflowPx:Math.max(0,data.scrollWidth-width)});
        }
      }
    }
  }finally{await restoreDesktop();await execute('delete window.__p07aPerfHeading;');}
  check(rows.length===20,'Incomplete matched performance workload');
  const report={scope:'Matched synthetic warm-cache offline route rotation; browser elapsed includes driver commands and two animation frames, not GPU or physical-device performance',revision:process.env.P07A_PERFORMANCE_REVISION,environment,offlineReadyMs,routePhaseVersion:1,rows};
  await writeFile(process.env.P07A_PERFORMANCE_OUTPUT,JSON.stringify(report,null,2)+'\n');
  console.log('P07A MATCHED PERFORMANCE '+JSON.stringify(report));
}
async function runMatchedGamePerformance(){
  const seeded=await seedSessionProjects(),worlds=await seedAdventureProjects();
  const sessionMod=seeded.modules.find(m=>m.framework==='vanilla'&&!m.compiled),adventureMod=worlds.find(m=>m.framework==='vanilla'&&!m.compiled);
  check(sessionMod&&adventureMod,'Matched source fixtures missing');
  check(typeof seeded.workloadItemDigest==='string'&&/^[a-f0-9]{64}$/.test(seeded.workloadItemDigest),'Matched workload content digest missing');
  await close();
  await new Promise(resolve=>{server.close(resolve);server.closeAllConnections();});
  await open();await cdp('Network.enable');await cdp('Network.emulateNetworkConditions',{offline:true,latency:0,downloadThroughput:0,uploadThroughput:0});
  const start=performance.now();await navigate();await visible('Local Offline Workspace');await visible('Untitled Study Set');
  const offlineReadyMs=performance.now()-start;
  check(await execute('return !navigator.onLine&&!!navigator.serviceWorker.controller'),'Game comparison not offline/worker-controlled');
  check(await cacheReady(),'Game comparison missing precache');
  const environment=await execute("return {userAgent:navigator.userAgent,hardwareConcurrency:navigator.hardwareConcurrency,deviceMemory:navigator.deviceMemory??null};");
  const rows=[],launches=[];
  const matchedSessionReady=async()=>{
    const frame=await wait(()=>execute("return document.querySelector('iframe');"),'Matched Session guest');
    await command('POST',route()+'/frame',{id:frame});
    try{await wait(()=>contains('P06 actual library flashcard'),'Matched Session flashcard');}
    finally{await command('POST',route()+'/frame',{id:null});}
  };
  const measure=async(surface,selector)=>{
    await wait(()=>execute("const f=document.querySelector(arguments[0]);if(!f)return false;window.__p07aPerfFrame=f;return f.getAttribute('sandbox')==='allow-scripts'&&f.contentDocument===null;",[selector]),surface+' matched opaque frame');
    await emulateMobile(390,844);
    for(let i=0;i<=5;i++){
      for(const [width,height] of [[844,390],[390,844]]){
        const before=await execute('return performance.now();'),wallStart=performance.now();
        await emulateMobile(width,height);
        const data=await asyncExecute("const selector=arguments[0],done=arguments[arguments.length-1];requestAnimationFrame(()=>requestAnimationFrame(()=>{const f=document.querySelector(selector),r=f?.getBoundingClientRect();done({at:performance.now(),width:innerWidth,height:innerHeight,scrollWidth:document.documentElement.scrollWidth,sameFrame:!!f&&f===window.__p07aPerfFrame,opaque:f?.getAttribute('sandbox')==='allow-scripts'&&f.contentDocument===null,frame:r?{x:r.x,y:r.y,width:r.width,height:r.height}:null});}));",[selector]);
        const wallMs=performance.now()-wallStart;
        check(data.width===width&&data.height===height&&data.sameFrame&&data.opaque&&data.frame?.width>0&&data.frame?.height>0&&Number.isFinite(data.at-before)&&data.at>=before&&Number.isFinite(wallMs),surface+' invalid game rotation sample');
        const f=data.frame,area=Math.max(0,Math.min(width,f.x+f.width)-Math.max(0,f.x))*Math.max(0,Math.min(height,f.y+f.height)-Math.max(0,f.y));
        if(i>0)rows.push({surface,iteration:i,width,height,browserMs:data.at-before,wallMs,scrollWidth:data.scrollWidth,overflowPx:Math.max(0,data.scrollWidth-width),frame:f,visibleFrameFraction:area/(f.width*f.height),viewportCoverage:area/(width*height),sameFrame:data.sameFrame,opaque:data.opaque});
      }
    }
    await restoreDesktop();await execute('delete window.__p07aPerfFrame;');
  };
  try{
    // Launch via the same public desktop setup in both revisions, then rotate
    // the already active iframe. Only the common two-item set is selected.
    await openPublicSessionLibrary();await cardInstalled(sessionMod);await click('Configure Study Session');
    await selectCanonicalStudySet('practice-setup-title');
    await wait(()=>execute("const s=document.querySelector('select[aria-label=\"Session game\"]');const o=s&&[...s.options].find(o=>o.value===arguments[0]&&!o.disabled);if(!o)return false;s.value=o.value;s.dispatchEvent(new Event('change',{bubbles:true}));return true;",[sessionMod.id]),'Matched Session option');
    await wait(()=>execute("const r=document.querySelector('input[type=radio][value=after_answering]');if(!r)return false;r.click();return r.checked;"),'Matched Session checking mode');
    let started=performance.now();await click('Start Study Session');await visible('Item 1 of 2');await matchedSessionReady();
    launches.push({surface:'session-vanilla-source',readyMs:performance.now()-started});
    await measure('session-vanilla-source','iframe');
    await matchedSessionReady();
    if(await execute("return !!document.querySelector('button[aria-label=\"Session game menu\"]');"))await sessionGameAction('Exit Session');else await click('Exit Session');
    await click('Discard and Exit');await visible('Study Sets Library');
    await openSessionFixture();
    check(JSON.stringify(await sessionSnapshot())===JSON.stringify(seeded),'Matched Session rotation wrote study history or changed project data');
    // Capture launch-to-ready separately from rotation; includes public library
    // navigation/configuration in Adventure, so do not compare across categories.
    started=performance.now();await openAdventure(adventureMod,'after_answering');await adventureGuest(null,2);
    launches.push({surface:'adventure-vanilla-source',readyMs:performance.now()-started});
    await measure('adventure-vanilla-source','[aria-label="Adventure world stage"] iframe');
    await adventureGuest(null,2);
    if(await execute("return !!document.querySelector('button[aria-label=\"Adventure game menu\"]');"))await adventureGameAction('Exit');else await click('Exit');
    await click('Exit Without Saving');await cardInstalled(adventureMod);
    await openSessionFixture();
    check(JSON.stringify(await sessionSnapshot())===JSON.stringify(seeded)&&JSON.stringify(await adventureSnapshot())===JSON.stringify(worlds),'Matched game rotation altered durable state');
  }finally{await restoreDesktop();}
  check(rows.length===20&&launches.length===2,'Incomplete matched game workload');
  const report={scope:'Matched synthetic offline Vanilla source Session and Adventure rotations; separate fresh profiles; common selected two-item set; no official study/save writes; driver-inclusive two-frame settling, not GPU performance',revision:process.env.P07A_PERFORMANCE_REVISION,environment,offlineReadyMs,workload:'game',itemDigest:seeded.workloadItemDigest,launches,rows};
  await writeFile(process.env.P07A_PERFORMANCE_OUTPUT,JSON.stringify(report,null,2)+'\n');
  console.log('P07A MATCHED GAME PERFORMANCE '+JSON.stringify(report));
}
async function assertMobileLayout(label){
  if(!mobileViewport)return;
  const size=await execute("return {width:document.documentElement.clientWidth,scrollWidth:document.documentElement.scrollWidth,bodyWidth:document.body.scrollWidth,innerWidth};");
  check(size.width===mobileViewport.width&&size.scrollWidth<=size.width+1&&size.bodyWidth<=size.width+1,label+' horizontal page overflow: '+JSON.stringify(size));
}
// P07A baseline only: measure actual public stages during live orientation
// roundtrips. No app changes, no real accounts, no private storage dumps.
const orientationBaselineDir=resolve(process.env.RUNNER_TEMP||tmpdir(),'studyverse-p07a-orientation-baseline');
const p07aLiveFrameworks=['vanilla','canvas2d','react','web_components'];
const p07aLiveMatrix=new Map();
const p07aIdeMatrix=new Map();
const p07aAdventureFileMatrix=new Map();
const p07aFullscreenFallbacks=new Map();
const p07aDisabledCapability=new Map();
const p07aDisabledIdeMatrix=new Map();
const p07aKeyboardMatrix=new Map();
const p07aAccessibilityMatrix=new Map();
const p07aAppearanceSamples=[];
const p07aZoomMatrix=new Map();
const p07aTextResizeMatrix=new Map();
async function captureTextResize(key){
  check(adventureCandidate&&mobileViewport&&!p07aTextResizeMatrix.has(key),'Invalid text resize case '+key);
  const originalViewport={...mobileViewport},samples=[];
  const original=await wait(()=>execute("const root=document.documentElement,h=document.querySelector('h1');if(!h)return null;window.__p07aTextHeading=h;return {value:root.style.getPropertyValue('font-size'),priority:root.style.getPropertyPriority('font-size'),rootPx:parseFloat(getComputedStyle(root).fontSize)};"),key+' text size baseline');
  const restore=()=>execute("const s=document.documentElement.style;if(arguments[0])s.setProperty('font-size',arguments[0],arguments[1]);else s.removeProperty('font-size');",[original.value,original.priority]);
  const measure=async(phase,width,height,factor,baselineHeadingPx)=>{
    await execute('window.scrollTo(0,0);');
    await asyncExecute("const done=arguments[arguments.length-1];requestAnimationFrame(()=>requestAnimationFrame(()=>done(true)));");
    const data=await execute("const h=document.querySelector('h1'),b=document.querySelector('button[aria-label=\\\"Open navigation\\\"]'),root=document.documentElement;if(!h||!b)return null;const range=document.createRange();range.selectNodeContents(h);const lines=[...range.getClientRects()].filter(r=>r.width>0&&r.height>0).map(r=>({left:r.left,right:r.right,width:r.width,height:r.height}));const q=b.getBoundingClientRect(),x=q.x+q.width/2,y=q.y+q.height/2;return {viewport:{width:innerWidth,height:innerHeight},rootPx:parseFloat(getComputedStyle(root).fontSize),headingPx:parseFloat(getComputedStyle(h).fontSize),sameHeading:h===window.__p07aTextHeading,headingLines:lines,controlHit:x>=0&&x<innerWidth&&y>=0&&y<innerHeight&&b.contains(document.elementFromPoint(x,y)),scrollWidth:root.scrollWidth,bodyWidth:document.body.scrollWidth};");
    const sample={phase,factor,...data};console.log('P07A TEXT RESIZE '+JSON.stringify({key,...sample}));
    check(data&&data.viewport.width===width&&data.viewport.height===height&&data.sameHeading&&data.headingLines.length>0&&data.controlHit&&data.scrollWidth<=width+1&&data.bodyWidth<=width+1&&data.headingLines.every(r=>r.left>=-1&&r.right<=width+1)&&Math.abs(data.rootPx-original.rootPx*factor)<.1,key+' text resize geometry or accessibility: '+JSON.stringify(sample));
    if(baselineHeadingPx!=null)check(Math.abs(data.headingPx-baselineHeadingPx*factor)<.1,key+' heading size did not scale/restore');
    samples.push(sample);return data.headingPx;
  };
  try{
    for(const [width,height] of [[390,844],[844,390]]){
      await emulateMobile(width,height);
      await restore();
      const baseline=await measure('normal',width,height,1,null);
      // Emulate larger user text by changing the root font size. This also
      // scales rem-based spacing, so it is not native browser text-only zoom.
      await execute("document.documentElement.style.setProperty('font-size',arguments[0]+'px','important');",[original.rootPx*2]);
      await measure('text-200',width,height,2,baseline);
      await restore();
      await measure('reset',width,height,1,baseline);
    }
    p07aTextResizeMatrix.set(key,{key,samples});
  }finally{
    await restore();
    await emulateMobile(originalViewport.width,originalViewport.height);
    await execute("delete window.__p07aTextHeading;window.scrollTo(0,0);");
  }
}
async function captureZoomAndReflow(key,selector,controlSelector){
  check(adventureCandidate&&mobileViewport&&!p07aZoomMatrix.has(key),'Invalid zoom case '+key);
  const original={...mobileViewport},samples=[];
  await wait(()=>execute("const e=document.querySelector(arguments[0]);if(!e)return false;window.__p07aZoomMarker=e;return true;",[selector]),key+' zoom marker');
  const measure=async(phase,scale,requireHit)=>{
    await asyncExecute("const done=arguments[arguments.length-1];requestAnimationFrame(()=>requestAnimationFrame(()=>done(true)));");
    const data=await wait(()=>execute("const vv=visualViewport,e=document.querySelector(arguments[0]),b=document.querySelector(arguments[1]);if(!vv||!e||!b||Math.abs(vv.scale-arguments[2])>.02)return null;const r=e.getBoundingClientRect(),q=b.getBoundingClientRect(),x=q.x+q.width/2,y=q.y+q.height/2;return {viewport:{width:innerWidth,height:innerHeight,visualWidth:vv.width,visualHeight:vv.height,scale:vv.scale},sameMarker:e===window.__p07aZoomMarker,markerVisible:r.width>0&&r.height>0,controlVisible:q.width>0&&q.height>0,controlHit:x>=0&&x<innerWidth&&y>=0&&y<innerHeight&&b.contains(document.elementFromPoint(x,y)),scrollWidth:document.documentElement.scrollWidth,bodyWidth:document.body.scrollWidth};",[selector,controlSelector,scale]),key+' '+phase+' settled magnification');
    check(data.sameMarker&&data.markerVisible&&data.controlVisible&&data.scrollWidth<=data.viewport.width+1&&data.bodyWidth<=data.viewport.width+1,key+' lost content or reflow '+JSON.stringify(data));
    check(Math.abs(data.viewport.visualWidth*scale-data.viewport.width)<=3,key+' unexpected visual viewport');
    if(requireHit)check(data.controlHit,key+' restored or reflowed control not reachable');
    const sample={phase,...data};samples.push(sample);console.log('P07A ZOOM REFLOW '+JSON.stringify({key,...sample}));
  };
  try{
    await emulateMobile(390,844);
    await execute('window.scrollTo(0,0);');
    await cdp('Emulation.setPageScaleFactor',{pageScaleFactor:1});
    await measure('normal',1,true);
    await cdp('Emulation.setPageScaleFactor',{pageScaleFactor:2});
    await measure('pinch-200',2,false);
    await cdp('Emulation.setPageScaleFactor',{pageScaleFactor:1});
    await measure('pinch-reset',1,true);
    // 320 CSS px models a narrow reflow viewport, not actual desktop zoom.
    await emulateMobile(320,640);
    await execute('window.scrollTo(0,0);');
    await measure('narrow-reflow',1,true);
    p07aZoomMatrix.set(key,{key,samples});
  }finally{
    await cdp('Emulation.setPageScaleFactor',{pageScaleFactor:1});
    await emulateMobile(original.width,original.height);
    await execute("delete window.__p07aZoomMarker;window.scrollTo(0,0);");
  }
}
async function readAppearancePreference(){
  return execute("const buttons=[...document.querySelectorAll('main button[aria-pressed]')],theme=buttons.find(b=>/^(dark|light)$/.test(b.textContent.trim())&&b.getAttribute('aria-pressed')==='true'),motion=[...document.querySelectorAll('main label')].find(l=>l.textContent.includes('Reduced Motion'))?.querySelector('input[type=checkbox]');return theme&&motion?{theme:theme.textContent.trim(),reduced:motion.checked}:null;");
}
async function activateAppearanceControl(kind,theme){
  // Normalize the viewport and scroll before activation. A theme toggle
  // follows the shortest landscape measurement and a media preference change.
  // Avoid using a touch point sampled before scroll/layout has settled.
  await emulateMobile(390,844);
  await cdp('Emulation.setPageScaleFactor',{pageScaleFactor:1});
  const target=await wait(()=>execute("const kind=arguments[0],theme=arguments[1];const b=kind==='theme'?[...document.querySelectorAll('main button[aria-pressed]')].find(e=>e.textContent.trim()===theme):[...document.querySelectorAll('main label')].find(l=>l.textContent.includes('Reduced Motion'))?.querySelector('input[type=checkbox]');if(!b||b.disabled)return null;b.scrollIntoView({block:'center',inline:'nearest',behavior:'instant'});return b;",[kind,theme]),'Appearance activation target '+kind);
  await asyncExecute("const done=arguments[arguments.length-1];requestAnimationFrame(()=>requestAnimationFrame(()=>done(true)));");
  const ready=await execute("const b=arguments[0],r=b.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2;return b.isConnected&&!b.disabled&&Math.abs(visualViewport.scale-1)<.02&&x>=0&&x<innerWidth&&y>=0&&y<innerHeight&&b.contains(document.elementFromPoint(x,y));",[target]);
  check(ready,'Appearance activation target not reachable: '+kind);
  // WebDriver performs a real browser element click, rather than DOM click().
  // Record the actual trusted click on this exact selected control.
  await execute("const b=arguments[0];window.__p07aAppearanceClick=null;b.addEventListener('click',e=>{window.__p07aAppearanceClick={trusted:e.isTrusted,tag:b.tagName};},{once:true});",[target]);
  await command('POST',route()+'/element/'+encodeURIComponent(target['element-6066-11e4-a52e-4f735466cecf'])+'/click',{});
  const activation=await execute("const result=window.__p07aAppearanceClick;delete window.__p07aAppearanceClick;return result;");
  console.log('P07A APPEARANCE ACTIVATION '+JSON.stringify({kind,theme:kind==='theme'?theme:null,activation}));
  check(activation?.trusted,'Appearance control did not receive trusted activation: '+kind);
}
async function setAppearancePreference(theme,reduced){
  const readApplied=async()=>{
    const p=await readAppearancePreference();
    const classes=await execute("return {dark:document.documentElement.classList.contains('dark'),reduced:document.documentElement.classList.contains('reduce-motion'),scale:visualViewport.scale};");
    return {preference:p,classes};
  };
  const expect=async(expectedTheme,expectedReduced)=>{
    try{
      await wait(async()=>{const {preference:p,classes:c}=await readApplied();return p?.theme===expectedTheme&&p.reduced===expectedReduced&&c.dark===(expectedTheme==='dark')&&c.reduced===expectedReduced;},'Apply actual appearance '+expectedTheme+'/'+expectedReduced,15000);
    }catch(error){
      console.log('P07A APPEARANCE APPLY FAILURE '+JSON.stringify({expectedTheme,expectedReduced,actual:await readApplied()}));
      throw error;
    }
  };
  const current=await wait(readAppearancePreference,'Appearance preference controls');
  if(current.theme!==theme){await activateAppearanceControl('theme',theme);await expect(theme,current.reduced);}
  const afterTheme=await wait(readAppearancePreference,'Appearance preference after theme');
  if(afterTheme.reduced!==reduced)await activateAppearanceControl('motion');
  await expect(theme,reduced);
}
async function captureAppearancePreferences(){
  check(adventureCandidate&&mobileViewport,'Appearance requires synthetic mobile settings');
  const originalViewport={...mobileViewport};
  const original=await wait(readAppearancePreference,'Original appearance preferences');
  const measure=async(theme,reduced,osReduced,width,height)=>{
    await emulateMobile(width,height);
    await assertMobileLayout('Appearance '+theme+' '+width+'x'+height);
    const sample=await execute("const root=document.documentElement,b=[...document.querySelectorAll('main button[aria-pressed]')].find(e=>e.textContent.trim()===arguments[0]),m=[...document.querySelectorAll('main label')].find(l=>l.textContent.includes('Reduced Motion'))?.querySelector('input[type=checkbox]');if(!b||!m)return null;const seconds=v=>Math.max(...v.split(',').map(s=>s.trim().endsWith('ms')?parseFloat(s)/1000:parseFloat(s)));const controls=[b,m].map(e=>{e.scrollIntoView({block:'center',inline:'nearest'});const r=e.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2;return {width:r.width,height:r.height,hit:x>=0&&x<innerWidth&&y>=0&&y<innerHeight&&e.contains(document.elementFromPoint(x,y))};});const c=getComputedStyle(root),s=getComputedStyle(b);return {viewport:{width:innerWidth,height:innerHeight},theme:arguments[0],reduced:arguments[1],osReduced:arguments[2],darkClass:root.classList.contains('dark'),reduceClass:root.classList.contains('reduce-motion'),mediaReduced:matchMedia('(prefers-reduced-motion: reduce)').matches,canvas:c.getPropertyValue('--holo-canvas').trim(),themePressed:b.getAttribute('aria-pressed')==='true',motionChecked:m.checked,transitionSeconds:seconds(s.transitionDuration),animationSeconds:seconds(s.animationDuration),controls,scrollWidth:root.scrollWidth};",[theme,reduced,osReduced]);
    check(sample&&sample.viewport.width===width&&sample.viewport.height===height&&sample.darkClass===(theme==='dark')&&sample.reduceClass===reduced&&sample.mediaReduced===osReduced&&sample.canvas===(theme==='dark'?'#070c1a':'#f2f6fc')&&sample.themePressed&&sample.motionChecked===reduced&&sample.controls.every(c=>c.hit)&&sample.scrollWidth<=width+1,'Appearance mismatch: '+JSON.stringify(sample));
    if(reduced||osReduced)check(sample.transitionSeconds<=0.001&&sample.animationSeconds<=0.001,'Reduced motion transition not suppressed: '+JSON.stringify(sample));
    else check(sample.transitionSeconds>0.001,'Expected normal theme control transition');
    p07aAppearanceSamples.push(sample);console.log('P07A APPEARANCE '+JSON.stringify(sample));
  };
  try{
    // Two actual themes, normal/user/OS reduction, portrait and short landscape.
    for(const theme of ['light','dark']){
      for(const [reduced,osReduced] of [[false,false],[true,false],[false,true]]){
        await cdp('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:osReduced?'reduce':'no-preference'}]});
        await setAppearancePreference(theme,reduced);
        for(const [width,height] of [[390,844],[568,320]])await measure(theme,reduced,osReduced,width,height);
      }
    }
  }finally{
    await cdp('Emulation.setEmulatedMedia',{features:[]});
    await emulateMobile(originalViewport.width,originalViewport.height);
    await setAppearancePreference(original.theme,original.reduced);
  }
  check(JSON.stringify(await readAppearancePreference())===JSON.stringify(original),'Appearance preferences not restored');
  console.log('PASS: appearance preferences restored after 12 actual Settings control observations.');
}
// Inspect browser-computed accessibility semantics, not just DOM attributes.
// Only selected synthetic fixture elements are queried; never dump the tree.
async function readAccessibilityNode(expression){
  const result=await cdp('Runtime.evaluate',{expression,returnByValue:false});
  const id=result.result?.objectId;
  check(!result.exceptionDetails&&id,'Accessibility target not found');
  try{
    const response=await cdp('Accessibility.getPartialAXTree',{objectId:id,fetchRelatives:false});
    const node=response.nodes?.[0];
    check(node&&!node.ignored,'Accessibility target is ignored or missing');
    return {role:node.role?.value??null,name:node.name?.value??'',description:node.description?.value??'',modal:node.properties?.find(p=>p.name==='modal')?.value?.value??null,disabled:node.properties?.find(p=>p.name==='disabled')?.value?.value??false};
  }finally{await cdp('Runtime.releaseObject',{objectId:id});}
}
async function captureDialogAccessibility({key,selector,closeLabel,confirmation=false}){
  check(adventureCandidate&&mobileViewport,'Accessibility probe requires synthetic mobile fixture');
  const expectedName=confirmation?(key==='backup-review'?'Replace local library?':'Finish study session?'):({'navigation-drawer':'Navigation','session-menu':'Session game controls','adventure-menu':'Adventure game controls'})[key];
  const expectedConfirm=key==='backup-review'?'Restore library':'Finish & Review';
  const rootExpr='document.querySelector('+JSON.stringify(selector)+')';
  const buttonExpr=label=>'Array.from('+rootExpr+'.querySelectorAll("button")).find(b=>(b.getAttribute("aria-label")||b.textContent.trim())==='+JSON.stringify(label)+'&&!b.disabled&&b.getClientRects().length)';
  const dialog=await readAccessibilityNode(rootExpr);
  check(dialog.role==='dialog'&&dialog.name===expectedName&&dialog.modal===true,key+' computed modal role/name: '+JSON.stringify(dialog));
  const close=await readAccessibilityNode(buttonExpr(closeLabel));
  check(close.role==='button'&&close.name===closeLabel&&!close.disabled,key+' computed close control: '+JSON.stringify(close));
  let confirm=null,descriptionMatches=null;
  if(confirmation){
    const description=await execute("return document.querySelector(arguments[0])?.querySelector('.app-confirm-description')?.textContent.trim().replace(/\\s+/g,' ');",[selector]);
    descriptionMatches=!!description&&dialog.description.replace(/\s+/g,' ').trim()===description;
    check(descriptionMatches,key+' computed accessible description missing or different');
    confirm=await readAccessibilityNode(buttonExpr(expectedConfirm));
    check(confirm.role==='button'&&confirm.name===expectedConfirm&&!confirm.disabled,key+' computed confirm control: '+JSON.stringify(confirm));
  }
  // Store only bounded semantics, not the underlying backup contents.
  const sample={width:mobileViewport.width,height:mobileViewport.height,dialog:{role:dialog.role,name:dialog.name,modal:dialog.modal},close:{role:close.role,name:close.name,disabled:close.disabled},confirm:confirm?{role:confirm.role,name:confirm.name,disabled:confirm.disabled}:null,descriptionMatches};
  const samples=p07aAccessibilityMatrix.get(key)??[];
  samples.push(sample);p07aAccessibilityMatrix.set(key,samples);
  console.log('P07A ACCESSIBILITY DIALOG '+JSON.stringify({key,...sample}));
}
async function keyboardKey(key,shift=false){
  const codes={Tab:9,Enter:13,Escape:27,PageDown:34,Home:36};
  check(Object.hasOwn(codes,key),'Unexpected keyboard probe key');
  const args={key,code:key,windowsVirtualKeyCode:codes[key],nativeVirtualKeyCode:codes[key],modifiers:shift?8:0};
  // Enter activates native buttons through the character/keypress path.
  // rawKeyDown without text dispatches trusted keydown/up but no activation.
  // Navigation keys retain rawKeyDown so no spurious characters are inserted.
  await cdp('Input.dispatchKeyEvent',key==='Enter'?{type:'keyDown',...args,text:'\r',unmodifiedText:'\r'}:{type:'rawKeyDown',...args});
  await cdp('Input.dispatchKeyEvent',{type:'keyUp',...args});
}
async function focusKeyboardButton(label,scope){
  await wait(()=>execute("const r=arguments[1]?document.querySelector(arguments[1]):document,b=[...r?.querySelectorAll('button')||[]].find(e=>!e.disabled&&e.getClientRects().length&&(e.getAttribute('aria-label')||e.textContent.trim())===arguments[0]);if(!b)return false;b.focus();return document.activeElement===b;",[label,scope??null]),'Keyboard starting focus: '+label);
}
async function keyboardFocusIn(selector){
  return execute("const r=document.querySelector(arguments[0]),e=document.activeElement;if(!r?.open||!e)return null;const box=e.getBoundingClientRect();return {inside:r.contains(e),label:e.getAttribute('aria-label')||e.textContent.trim().slice(0,80),tag:e.tagName,focusVisible:e.matches(':focus-visible'),visible:box.width>0&&box.height>0&&box.bottom>0&&box.top<innerHeight&&box.right>0&&box.left<innerWidth};",[selector]);
}
async function verifyKeyboardModal({key,selector,opener,closeLabel,stage}){
  check(adventureCandidate&&mobileViewport&&!p07aKeyboardMatrix.has(key),'Invalid keyboard modal case '+key);
  const original={...mobileViewport};
  const samples=[];
  if(stage)await execute("window.__p07aKeyboardStage=document.querySelector(arguments[0]);",[stage]);
  try{
    for(const [width,height] of [[390,844],[844,390]]){
      await emulateMobile(width,height);
      await focusKeyboardButton(opener);
      await keyboardKey('Enter');
      await wait(()=>execute("return !!document.querySelector(arguments[0])?.open;",[selector]),key+' keyboard opened');
      const initial=await keyboardFocusIn(selector);
      check(initial?.inside&&initial.visible,key+' initial focus outside visible dialog');
      await captureDialogAccessibility({key,selector,closeLabel});
      const traversal=[];
      // Native modal focus may briefly move to browser chrome at the end of
      // the tab order. Test adjacent forward and reverse traversal, not an
      // artificial requirement to trap browser chrome.
      await keyboardKey('Tab');
      const forward=await keyboardFocusIn(selector);traversal.push(forward);
      await keyboardKey('Tab',true);
      const backward=await keyboardFocusIn(selector);traversal.push(backward);
      check(traversal.every(s=>s?.inside&&s.visible),key+' adjacent keyboard focus escaped or clipped');
      await keyboardKey('Escape');
      await wait(()=>execute("return !document.querySelector(arguments[0])?.open;",[selector]),key+' Escape closed');
      const escapeRestored=await execute("const e=document.activeElement;return (e?.getAttribute('aria-label')||e?.textContent.trim())===arguments[0];",[opener]);
      check(escapeRestored,key+' Escape did not restore opener focus');
      // Keep the rapid reopen path: no artificial delay or refocusing the
      // opener after Escape. Record actual trusted click and dialog state if it
      // fails, and ensure a queued close cannot dismiss the reopened dialog.
      await execute("const b=document.activeElement;window.__p07aReopenClick=null;b.addEventListener('click',e=>{window.__p07aReopenClick={trusted:e.isTrusted,label:b.getAttribute('aria-label')||b.textContent.trim()};},{once:true});");
      await keyboardKey('Enter');
      try{
        await wait(()=>execute("return !!document.querySelector(arguments[0])?.open;",[selector]),key+' keyboard reopened',10000);
        await asyncExecute("const done=arguments[arguments.length-1];requestAnimationFrame(()=>requestAnimationFrame(()=>done(true)));");
        check(await execute("return !!document.querySelector(arguments[0])?.open;",[selector]),key+' queued close dismissed reopened dialog');
        check(await execute("return window.__p07aReopenClick?.trusted===true;",[]),key+' reopen did not receive trusted click');
      }catch(error){
        const diagnostic=await execute("const d=document.querySelector(arguments[0]),b=[...document.querySelectorAll('button')].find(e=>e.getAttribute('aria-label')===arguments[1]);return {open:!!d?.open,expanded:b?.getAttribute('aria-expanded')??null,focus:document.activeElement?.getAttribute('aria-label')||document.activeElement?.tagName,activation:window.__p07aReopenClick,scale:visualViewport.scale};",[selector,opener]);
        console.log('P07A KEYBOARD REOPEN FAILURE '+JSON.stringify({key,width,height,...diagnostic}));throw error;
      }finally{await execute("delete window.__p07aReopenClick;");}
      // Seed the specific safe close control and activate it by real key.
      await focusKeyboardButton(closeLabel,selector);
      await keyboardKey('Enter');
      await wait(()=>execute("return !document.querySelector(arguments[0])?.open;",[selector]),key+' keyboard close action');
      const closeRestored=await execute("const e=document.activeElement;return (e?.getAttribute('aria-label')||e?.textContent.trim())===arguments[0];",[opener]);
      const sameStage=stage?await execute("return document.querySelector(arguments[0])===window.__p07aKeyboardStage;",[stage]):null;
      check(closeRestored&&sameStage!==false,key+' close focus or stage lost');
      const sample={width,height,initial,traversal,escapeRestored,closeRestored,sameStage,reopenTrusted:true,reopenRetained:true};
      samples.push(sample);console.log('P07A KEYBOARD MODAL '+JSON.stringify({key,...sample}));
    }
  }finally{
    await execute("delete window.__p07aKeyboardStage;");
    await emulateMobile(original.width,original.height);
  }
  p07aKeyboardMatrix.set(key,{key,samples});
}
async function verifyKeyboardConfirmation(key,selector,cancelLabel,stage){
  check(adventureCandidate&&mobileViewport&&!p07aKeyboardMatrix.has(key),'Invalid keyboard confirmation '+key);
  const initial=await keyboardFocusIn(selector);
  check(initial?.inside&&initial.visible&&initial.label===cancelLabel,key+' safe initial focus missing');
  await captureDialogAccessibility({key,selector,closeLabel:cancelLabel,confirmation:true});
  await keyboardKey('Tab',true);
  const description=await keyboardFocusIn(selector);
  check(description?.inside&&description.visible&&description.tag==='P',key+' description not keyboard reachable');
  await keyboardKey('Tab');
  const cancel=await keyboardFocusIn(selector);
  check(cancel?.inside&&cancel.label===cancelLabel,key+' reverse traversal did not reach Cancel');
  const sameStage=stage?await execute("const f=document.querySelector(arguments[0]);window.__p07aKeyboardConfirmationFrame=f;return !!f;",[stage]):null;
  await keyboardKey('Escape');
  await wait(()=>execute("return !document.querySelector(arguments[0])?.open;",[selector]),key+' Escape cancelled confirmation');
  const stageRetained=stage?await execute("const ok=document.querySelector(arguments[0])===window.__p07aKeyboardConfirmationFrame;delete window.__p07aKeyboardConfirmationFrame;return ok;",[stage]):null;
  check(sameStage!==false&&stageRetained!==false,key+' cancellation replaced stage');
  const sample={width:mobileViewport.width,height:mobileViewport.height,initial,description,cancel,escapeClosed:true,stageRetained};
  p07aKeyboardMatrix.set(key,{key,samples:[sample]});
  console.log('P07A KEYBOARD CONFIRMATION '+JSON.stringify({key,...sample}));
}
async function verifyDisabledIdeExpansion({key,selector,expand,dock,expandedSelector,nativeLabel,toolbarSelector}){
  check(adventureCandidate&&!p07aDisabledIdeMatrix.has(key),'Invalid native-disabled IDE case '+key);
  const original=mobileViewport?{...mobileViewport}:null;
  const samples=[];
  await wait(()=>execute("const p=document.querySelector(arguments[0]),f=p?.querySelector('iframe');if(!f)return false;window.__p07aDisabledIde={p,f};return true;",[selector]),key+' initial preview marker');
  try{
    await withDisabledLiveCapability(async()=>{
      await emulateMobile(844,390);
      await click(expand,selector);
      for(const [width,height] of [[844,390],[390,844],[844,390]]){
        await emulateMobile(width,height);
        await asyncExecute("const done=arguments[arguments.length-1];requestAnimationFrame(()=>requestAnimationFrame(()=>done(true)));");
        const sample=await wait(()=>execute("const p=document.querySelector(arguments[0]),f=p?.querySelector('iframe'),s=p?.querySelector('.persistent-preview-stage'),t=p?.querySelector(arguments[2]);if(!p?.matches(arguments[1])||!f||!s||!t)return null;const box=e=>{const r=e.getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height,right:r.right,bottom:r.bottom};};const controls=[...t.querySelectorAll('button')].filter(b=>!b.disabled&&b.getClientRects().length).map(b=>{const r=b.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2;return {label:b.getAttribute('aria-label')||b.textContent.trim(),hit:b.contains(document.elementFromPoint(x,y))};});return {viewport:{width:innerWidth,height:innerHeight},panel:box(p),stage:box(s),frame:box(f),sameRoot:p===window.__p07aDisabledIde.p,sameFrame:f===window.__p07aDisabledIde.f,opaque:f.getAttribute('sandbox')==='allow-scripts'&&f.contentDocument===null,fullscreenEnabled:document.fullscreenEnabled,nativeHidden:![...p.querySelectorAll('button')].some(b=>b.getAttribute('aria-label')===arguments[3]&&b.getClientRects().length),fullscreen:!!document.fullscreenElement,controls};",[selector,expandedSelector,toolbarSelector,nativeLabel]),key+' expanded fallback');
        check(sample.sameRoot&&sample.sameFrame&&sample.opaque&&sample.fullscreenEnabled===false&&sample.nativeHidden&&!sample.fullscreen&&Math.abs(sample.panel.x)<=2&&Math.abs(sample.panel.y)<=2&&Math.abs(sample.panel.width-width)<=2&&Math.abs(sample.panel.height-height)<=2&&sample.frame.width>0&&sample.frame.height>0&&sample.stage.right<=width+2&&sample.stage.bottom<=height+2&&sample.controls.length>0&&sample.controls.every(b=>b.hit),key+' native-disabled preview geometry or controls: '+JSON.stringify(sample));
        samples.push(sample);console.log('P07A IDE NATIVE DISABLED '+JSON.stringify({key,...sample}));
      }
      await click(dock,selector);
      await wait(()=>execute("const p=document.querySelector(arguments[0]);return p===window.__p07aDisabledIde.p&&p.querySelector('iframe')===window.__p07aDisabledIde.f&&!p.matches(arguments[1])&&!document.documentElement.classList.contains('immersive-game-active');",[selector,expandedSelector]),key+' dock after disabled expansion');
    });
    // A second expansion must expose the native control once the original
    // capability is restored. The normal orientation probe then exercises it.
    await click(expand,selector);
    await wait(()=>execute("const p=document.querySelector(arguments[0]);return document.fullscreenEnabled===true&&p?.matches(arguments[1])&&p.querySelector('iframe')===window.__p07aDisabledIde.f&&[...p.querySelectorAll('button')].some(b=>b.getAttribute('aria-label')===arguments[2]&&b.getClientRects().length);",[selector,expandedSelector,nativeLabel]),key+' restored native control');
    await click(dock,selector);
    await wait(()=>execute("const p=document.querySelector(arguments[0]);return p===window.__p07aDisabledIde.p&&p.querySelector('iframe')===window.__p07aDisabledIde.f&&!p.matches(arguments[1]);",[selector,expandedSelector]),key+' restored dock');
    p07aDisabledIdeMatrix.set(key,{key,samples,restoredNative:true,dockedSameFrame:true});
  }finally{
    await execute("delete window.__p07aDisabledIde;");
    if(original)await emulateMobile(original.width,original.height);else await restoreDesktop();
  }
}
// The capability is overridden only on a disposable top-level document.
// Live launch uses its current document; a standalone file uses a one-shot
// pre-start script removed immediately after navigation. Neither changes policy.
async function verifyDisabledPresentation({key,root,stage,openMenu,resume,menu,fullscreenSelector,fullRoot=false}){
  check(adventureCandidate&&!p07aDisabledCapability.has(key),'Invalid native-disabled case '+key);
  const original=mobileViewport?{...mobileViewport}:null;
  const samples=[];
  await wait(()=>execute("const r=document.querySelector(arguments[0]),s=document.querySelector(arguments[1]);if(!r||!s||document.fullscreenEnabled!==false||document.fullscreenElement)return false;window.__p07aDisabled={r,s};return true;",[root,stage]),key+' native-disabled stage ready');
  try{
    for(const [width,height] of [[390,844],[844,390]]){
      await emulateMobile(width,height);
      await openMenu();
      const sample=await execute("const r=document.querySelector(arguments[0]),s=document.querySelector(arguments[1]),m=document.querySelector(arguments[2]),q=r?.getBoundingClientRect(),g=s?.getBoundingClientRect(),buttons=m?[...m.querySelectorAll('button')]:[],native=arguments[3]?document.querySelector(arguments[3]):buttons.find(b=>/^(Exit )?Device fullscreen$/i.test(b.textContent.trim()));return {viewport:{width:innerWidth,height:innerHeight},root:{x:q?.x,y:q?.y,width:q?.width,height:q?.height},stage:{width:g?.width,height:g?.height},sameRoot:r===window.__p07aDisabled.r,sameStage:s===window.__p07aDisabled.s,opaque:s?.tagName==='IFRAME'?s.getAttribute('sandbox')==='allow-scripts'&&s.contentDocument===null:null,menuOpen:!!m?.open,nativeHidden:!native||!native.getClientRects().length,fullscreenEnabled:document.fullscreenEnabled,fullscreen:!!document.fullscreenElement,scrollWidth:document.documentElement.scrollWidth};",[root,stage,menu,fullscreenSelector??null]);
      check(sample.sameRoot&&sample.sameStage&&sample.opaque!==false&&sample.menuOpen&&sample.nativeHidden&&sample.fullscreenEnabled===false&&!sample.fullscreen&&sample.stage.width>0&&sample.stage.height>0&&sample.scrollWidth<=width+1,key+' native-disabled presentation lost');
      if(fullRoot)check(Math.abs(sample.root.x)<=1&&Math.abs(sample.root.y)<=1&&Math.abs(sample.root.width-width)<=1&&Math.abs(sample.root.height-height)<=1,key+' native-disabled root clipped');
      await resume();
      check(await execute("return !document.querySelector(arguments[0])?.open&&document.querySelector(arguments[1])===window.__p07aDisabled.s;",[menu,stage]),key+' resume lost stage');
      samples.push(sample);console.log('P07A NATIVE DISABLED '+JSON.stringify({key,...sample}));
    }
  }finally{
    await execute("delete window.__p07aDisabled;");
    if(original)await emulateMobile(original.width,original.height);else await restoreDesktop();
  }
  p07aDisabledCapability.set(key,{key,samples});
}
async function withDisabledLiveCapability(action){
  check(await execute("if(document.fullscreenEnabled!==true||document.fullscreenElement)return false;window.__p07aCapabilityDescriptor=Object.getOwnPropertyDescriptor(document,'fullscreenEnabled');Object.defineProperty(document,'fullscreenEnabled',{configurable:true,get:()=>false});return document.fullscreenEnabled===false;"),'Normal live fullscreen capability required');
  try{await action();}
  finally{
    check(await execute("const d=window.__p07aCapabilityDescriptor;if(d)Object.defineProperty(document,'fullscreenEnabled',d);else delete document.fullscreenEnabled;delete window.__p07aCapabilityDescriptor;return document.fullscreenEnabled===true;"),'Live fullscreen capability restoration failed');
  }
}
async function verifyDisabledFileCapability(path,ready,options){
  const preload=await cdp('Page.addScriptToEvaluateOnNewDocument',{source:"if(window===window.top&&location.protocol==='file:')Object.defineProperty(document,'fullscreenEnabled',{configurable:true,get:()=>false});"});
  try{await command('POST',route()+'/url',{url:pathToFileURL(path).href});}
  finally{await cdp('Page.removeScriptToEvaluateOnNewDocument',{identifier:preload.identifier});}
  await ready();
  await verifyDisabledPresentation(options);
  await command('POST',route()+'/url',{url:pathToFileURL(path).href});await ready();
  check(await execute("const b=document.querySelector(arguments[0]);return document.fullscreenEnabled===true&&b&&!b.hidden;",[options.fullscreenSelector]),options.key+' normal file capability not restored');
}
// Only the disposable browser's trusted root is temporarily overridden.
// Restore its original own descriptor (or inherited method) even on failure.
async function verifyFullscreenFallback({key,root,stage,request,openMenu,resume,fullRoot=false}){
  check(adventureCandidate&&mobileViewport&&!p07aFullscreenFallbacks.has(key),'Invalid fullscreen fallback case '+key);
  check(await execute("const r=document.querySelector(arguments[0]),s=document.querySelector(arguments[1]);if(!r||!s||document.fullscreenElement||!document.fullscreenEnabled||typeof r.requestFullscreen!=='function')return false;window.__p07aFallback={root:r,stage:s,descriptor:Object.getOwnPropertyDescriptor(r,'requestFullscreen'),original:r.requestFullscreen};return true;",[root,stage]),'Fullscreen fallback requires the normal supported synthetic browser: '+key);
  const trials=[];
  try{
    for(const kind of ['missing-method','rejected-request']){
      await execute("const m=window.__p07aFallback;m.calls=0;Object.defineProperty(m.root,'requestFullscreen',{configurable:true,writable:true,value:arguments[0]==='missing-method'?undefined:()=>{m.calls++;return Promise.reject(Error('Synthetic fullscreen rejection'));}});",[kind]);
      if(openMenu)await openMenu();
      await request();
      if(openMenu)await openMenu();
      const notice=await wait(()=>execute("const m=window.__p07aFallback;const n=[...m.root.querySelectorAll('[role=status]')].find(e=>e.getClientRects().length&&!e.hidden&&e.textContent.includes('Device fullscreen unavailable.'));return n&&!document.fullscreenElement&&(arguments[0]==='missing-method'||m.calls===1)?{text:n.textContent.trim(),calls:m.calls}:null;",[kind]),'Fullscreen fallback notice '+key+' '+kind,10000);
      if(resume)await resume();
      await asyncExecute("const done=arguments[arguments.length-1];requestAnimationFrame(()=>requestAnimationFrame(()=>done(true)));");
      const sample=await execute("const m=window.__p07aFallback,r=document.querySelector(arguments[0]),s=document.querySelector(arguments[1]);if(!r||!s)return null;const q=r.getBoundingClientRect(),g=s.getBoundingClientRect();return {sameRoot:r===m.root,sameStage:s===m.stage,opaque:s.tagName==='IFRAME'?s.getAttribute('sandbox')==='allow-scripts'&&s.contentDocument===null:null,fullscreen:!!document.fullscreenElement,root:{x:q.x,y:q.y,width:q.width,height:q.height},stage:{width:g.width,height:g.height},viewport:{width:innerWidth,height:innerHeight},scrollWidth:document.documentElement.scrollWidth};",[root,stage]);
      check(sample?.sameRoot&&sample.sameStage&&sample.opaque!==false&&!sample.fullscreen&&sample.stage.width>0&&sample.stage.height>0&&sample.scrollWidth<=sample.viewport.width+1,'Fullscreen fallback lost presentation '+key+' '+kind);
      if(fullRoot)check(Math.abs(sample.root.x)<=1&&Math.abs(sample.root.y)<=1&&Math.abs(sample.root.width-sample.viewport.width)<=1&&Math.abs(sample.root.height-sample.viewport.height)<=1,'CSS fallback root clipped '+key+' '+kind);
      const trial={kind,notice,...sample};trials.push(trial);
      console.log('P07A FULLSCREEN FALLBACK '+JSON.stringify({key,...trial}));
    }
  }finally{
    check(await execute("const m=window.__p07aFallback;if(!m)return false;if(m.descriptor)Object.defineProperty(m.root,'requestFullscreen',m.descriptor);else delete m.root.requestFullscreen;const ok=m.root.requestFullscreen===m.original;delete window.__p07aFallback;return ok;"),'Failed to restore native fullscreen method '+key);
  }
  p07aFullscreenFallbacks.set(key,{key,trials});
  if(openMenu)await openMenu();
}
function assertFrameworkCoverage(matrix,categories,formats,sampleCount,label){
  const expected=categories.flatMap(category=>p07aLiveFrameworks.flatMap(framework=>formats.map(format=>category+'-'+framework+'-'+format))).sort();
  check(JSON.stringify([...matrix.keys()].sort())===JSON.stringify(expected),label+' missing or unexpected framework cases');
  check([...matrix.values()].every(row=>row.samples.length===sampleCount),label+' incomplete samples');
}
async function captureOrientationBaseline(category,mod,selector,frameKey){
  if(!adventureCandidate)return;
  check(mobileViewport&&p07aLiveFrameworks.includes(mod.framework),'Missing live game viewport or unsupported framework');
  const initial={...mobileViewport};
  const format=mod.compiled?'compiled':'source';
  const prefix=category+'-'+mod.framework+'-'+format;
  check(!p07aLiveMatrix.has(prefix),'Duplicate live viewport case '+prefix);
  await mkdir(orientationBaselineDir,{recursive:true});
  const samples=[];
  async function capture(phase){
    // Wait for two rendered frames after viewport/layout change. The same
    // trusted host and opaque guest must remain mounted; don't access guest DOM.
    await asyncExecute("const done=arguments[arguments.length-1];requestAnimationFrame(()=>requestAnimationFrame(()=>done(true)));");
    const data=await execute(`
      const frame=document.querySelector(arguments[0]);if(!frame)return null;
      const rect=e=>{const r=e.getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height,right:r.right,bottom:r.bottom};};
      const stage=rect(frame),width=innerWidth,height=innerHeight;
      const visibleWidth=Math.max(0,Math.min(width,stage.right)-Math.max(0,stage.x));
      const visibleHeight=Math.max(0,Math.min(height,stage.bottom)-Math.max(0,stage.y));
      const vv=window.visualViewport;
      const controls=[...document.querySelectorAll('button')].filter(b=>b.getClientRects().length&&!b.disabled).map(b=>{
        const bounds=rect(b),x=bounds.x+bounds.width/2,y=bounds.y+bounds.height/2;
        return {label:(b.getAttribute('aria-label')||b.textContent.trim()).slice(0,100),bounds,centerHit:x>=0&&x<width&&y>=0&&y<height&&b.contains(document.elementFromPoint(x,y))};
      });
      return {viewport:{width,height,visualWidth:vv?.width??null,visualHeight:vv?.height??null,scale:vv?.scale??null,orientation:screen.orientation?.type??null},scroll:{x:scrollX,y:scrollY,width:document.documentElement.scrollWidth,height:document.documentElement.scrollHeight},stage,visibleWidth,visibleHeight,visibleFraction:stage.width*stage.height>0?visibleWidth*visibleHeight/(stage.width*stage.height):0,sameFrame:frame===window[arguments[1]],opaque:frame.getAttribute('sandbox')==='allow-scripts'&&frame.contentDocument===null,fullscreenEnabled:document.fullscreenEnabled,controls};
    `,[selector,frameKey]);
    check(data?.sameFrame&&data.opaque,'P07A rotation replaced or de-isolated '+prefix+' '+phase);
    check(data.viewport.width===mobileViewport.width&&data.viewport.height===mobileViewport.height,'P07A unexpected viewport '+prefix+' '+phase);
    const sample={phase,...data};samples.push(sample);
    console.log('P07A ORIENTATION BASELINE '+JSON.stringify({category,framework:mod.framework,format,...sample}));
    if(category==='session'||category==='adventure')check(data.visibleFraction>=.995&&Math.abs(data.stage.x)<=1&&Math.abs(data.stage.y)<=1&&Math.abs(data.stage.width-data.viewport.width)<=1&&Math.abs(data.stage.height-data.viewport.height)<=1,category+' stage is not full viewport: '+JSON.stringify(data.stage));
    const menuLabel=category==='session'?'Session game menu':'Adventure game menu';
    check(data.scroll.width<=data.viewport.width+1,prefix+' horizontal overflow '+phase);
    check(data.controls.some(c=>c.label===menuLabel&&c.centerHit),prefix+' inaccessible trusted game menu '+phase);
    const png=await command('GET',route()+'/screenshot');
    await writeFile(resolve(orientationBaselineDir,prefix+'-'+phase+'.png'),Buffer.from(png,'base64'));
  }
  try{
    await capture('initial');
    await emulateMobile(initial.height,initial.width);
    await capture('rotated');
    await emulateMobile(initial.width,initial.height);
    await capture('returned');
    // Extend the live existing frame to each remaining representative phone
    // and tablet pair. No launch/reload, no submission or checkpoint here.
    for(const [width,height] of [[320,568],[430,932],[768,1024]]){
      const tag=width+'x'+height;
      await emulateMobile(width,height);await capture(tag+'-initial');
      await emulateMobile(height,width);await capture(tag+'-rotated');
      await emulateMobile(width,height);await capture(tag+'-returned');
    }
    await emulateMobile(initial.width,initial.height);
    const sizes=[...new Set(samples.map(s=>s.viewport.width+'x'+s.viewport.height))].sort();
    const expectedSizes=['320x568','568x320','390x844','844x390','430x932','932x430','768x1024','1024x768'].sort();
    check(samples.length===12&&JSON.stringify(sizes)===JSON.stringify(expectedSizes),prefix+' incomplete viewport matrix');
    await writeFile(resolve(orientationBaselineDir,prefix+'.json'),JSON.stringify({scope:'synthetic offline Chrome, CSS viewport emulation; not physical-device or native fullscreen acceptance',category,framework:mod.framework,format,samples},null,2)+'\n');
    p07aLiveMatrix.set(prefix,{category,framework:mod.framework,format,sampleCount:samples.length,sizes});
  }finally{
    if(mobileViewport?.width!==initial.width||mobileViewport?.height!==initial.height)await emulateMobile(initial.width,initial.height);
  }
}
// Public platform baseline: use the same loopback/offline account, never
// persist additional attempts. Record top-of-page layout and DOM continuity.
async function capturePlatformOrientation(prefix,selector,expectedState,requiredActions=[]){
  const initial={...mobileViewport};
  const samples=[];
  await mkdir(orientationBaselineDir,{recursive:true});
  await wait(()=>execute("const e=document.querySelector(arguments[0]);if(!e||!e.getClientRects().length)return false;window.__p07aRouteMarker=e;return true;",[selector]),prefix+' route marker');
  async function capture(phase){
    await execute('window.scrollTo(0,0);');
    await asyncExecute("const done=arguments[arguments.length-1];requestAnimationFrame(()=>requestAnimationFrame(()=>done(true)));");
    const data=await execute(`
      const marker=document.querySelector(arguments[0]);if(!marker)return null;
      const rect=e=>{const r=e.getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height,right:r.right,bottom:r.bottom};};
      const width=innerWidth,height=innerHeight,vv=window.visualViewport;
      const controls=[...document.querySelectorAll('button,input,select,textarea')].filter(e=>!e.disabled&&e.getClientRects().length).slice(0,100).map(e=>{
        const bounds=rect(e),x=bounds.x+bounds.width/2,y=bounds.y+bounds.height/2;
        const label=e.getAttribute('aria-label')||e.textContent.trim()||e.getAttribute('name')||e.tagName;
        const target=x>=0&&x<width&&y>=0&&y<height?document.elementFromPoint(x,y):null;
        return {label:label.slice(0,100),bounds,centerHit:Boolean(target&&e.contains(target)),hitTarget:target?(target.closest('[data-testid]')?.getAttribute('data-testid')||target.getAttribute('aria-label')||target.tagName):null};
      });
      const active=document.activeElement;
      return {viewport:{width,height,visualWidth:vv?.width??null,visualHeight:vv?.height??null,orientation:screen.orientation?.type??null},scroll:{x:scrollX,y:scrollY,width:document.documentElement.scrollWidth,height:document.documentElement.scrollHeight},marker:rect(marker),sameMarker:marker===window.__p07aRouteMarker,focus:active?.getAttribute('aria-label')||active?.tagName||null,controls};
    `,[selector]);
    // Preserve evidence before assertions so a failed hit-test is diagnosable.
    console.log('P07A PLATFORM BASELINE '+JSON.stringify({surface:prefix,phase,...data}));
    const png=await command('GET',route()+'/screenshot');
    await writeFile(resolve(orientationBaselineDir,prefix+'-'+phase+'.png'),Buffer.from(png,'base64'));
    check(data?.sameMarker,prefix+' route marker replaced during '+phase);
    check(data.viewport.width===mobileViewport.width&&data.viewport.height===mobileViewport.height,prefix+' viewport mismatch');
    if(expectedState)check(await expectedState(),prefix+' lost selected UI state during '+phase);
    check(data.scroll.width<=data.viewport.width+1,prefix+' horizontal page overflow');
    if(prefix==='navigation-drawer'&&data.viewport.width===844&&data.viewport.height===390){
      for(const label of ['Close navigation','Create Study Set','Dashboard','Library','Games','Standard Study Games','Study Session Games','Study Adventure / RPG','Manual','Settings']){
        check(data.controls.some(c=>c.label===label&&c.centerHit),label+' not visible/hittable in 844x390 drawer');
      }
    }
    if(prefix.startsWith('standard-flashcard-')||prefix.startsWith('standard-choice-')){
      check(await execute("return Boolean(document.querySelector('.standard-study-header .offline-indicator-inline')?.getClientRects().length)&&!document.querySelector('.offline-indicator-floating')?.getClientRects().length;"),prefix+' offline status should be inline, not obstructing controls');
    }
    if((data.viewport.width===844&&data.viewport.height===390)||(data.viewport.width===390&&data.viewport.height===844&&prefix.endsWith('one_at_a_time'))){
      const required=prefix==='standard-flashcard-one_at_a_time'?['End Session','Reveal Answer','Mark as Reviewed','Next']:prefix==='standard-choice-one_at_a_time'?['End Session','Previous','Finish & Review']:prefix==='standard-flashcard-paper_mode'||prefix==='standard-choice-paper_mode'?['End Session','Finish & Review']:[];
      for(const label of required)check(data.controls.some(c=>c.label===label&&c.centerHit),prefix+' missing visible landscape action '+label);
    }
    for(const label of requiredActions)check(data.controls.some(c=>c.label===label&&c.centerHit),prefix+' inaccessible action '+label);
    if(prefix.startsWith('seven-')&&data.viewport.width===844&&data.viewport.height===390){
      check(data.controls.some(c=>c.label==='End Session'&&c.centerHit),prefix+' missing End Session');
      const navigation=await execute("return [...document.querySelectorAll('nav[aria-label=\\\"Study navigation\\\"] button:not(:disabled)')].map(b=>b.textContent.trim());");
      for(const label of navigation)check(data.controls.some(c=>c.label===label&&c.centerHit),prefix+' inaccessible navigation '+label);
    }
    if(prefix.startsWith('standard-setup-')){
      for(const label of ['Close study configurator','Cancel','Start Study Session'])check(data.controls.some(c=>c.label===label&&c.centerHit),prefix+' inaccessible action '+label);
    }
    const sample={phase,...data};samples.push(sample);

  }
  try{
    await capture('initial');
    await emulateMobile(initial.height,initial.width);await capture('rotated');
    await emulateMobile(initial.width,initial.height);await capture('returned');
    await writeFile(resolve(orientationBaselineDir,prefix+'.json'),JSON.stringify({scope:'synthetic offline Chrome; initial top-of-page visibility, not proof all off-screen controls are unreachable',surface:prefix,samples},null,2)+'\n');
  }finally{
    if(mobileViewport.width!==initial.width||mobileViewport.height!==initial.height)await emulateMobile(initial.width,initial.height);
  }
}
async function publicMobileRoute(label,heading){
  await click('Open navigation');
  await wait(()=>execute("return Boolean(document.querySelector('dialog[open] nav[aria-label=\\\"Primary navigation\\\"]'));"),'Mobile route drawer');
  if(label==='Standard Study Games'){
    const collapsed=await execute("return document.querySelector('dialog[open] button[aria-label=Games]')?.getAttribute('aria-expanded')==='false';");
    if(collapsed)await click('Games');
  }
  await click(label);
  await wait(()=>execute("return !document.querySelector('dialog[open]');"),'Mobile route drawer closed');
  await visible(heading);
}
// Review an actual v3 export after the canonical worlds and history exist.
// Never confirm replacement: this is presentation and no-write acceptance.
async function verifyBackupReviewOrientation(){
  await navigate();await visible('Local Offline Workspace');
  await emulateMobile(390,844);
  try{
    await publicMobileRoute('Settings','Settings');
    await cdp('Browser.setDownloadBehavior',{behavior:'allow',downloadPath:downloads});
    const stamp=await execute("return new Date().toISOString().slice(0,10);");
    const path=resolve(downloads,'studyverse-offline-backup-'+stamp+'.json');
    await rm(path,{force:true});
    await click('Export Full Library Backup','main');
    await visible('Full library backup exported successfully.');
    const backup=await wait(async()=>JSON.parse(await readFile(path,'utf8')),'Actual offline library backup download');
    check(backup.backup_version===3&&Array.isArray(backup.game_saves)&&backup.game_saves.length===8&&Array.isArray(backup.activity_receipts)&&backup.activity_receipts.length===8,'Expected eight canonical saves and receipts in v3 export.');
    const input=await command('POST',route()+'/element',{using:'css selector',value:'input[aria-label="Restore from Backup JSON"]'});
    await command('POST',route()+'/element/'+encodeURIComponent(input['element-6066-11e4-a52e-4f735466cecf'])+'/value',{text:path});
    const dialog='dialog.app-confirm-dialog[open]';
    const summary=await wait(()=>execute("const e=document.querySelector(arguments[0]);return e?.textContent.includes('Replace local library?')&&e.textContent.includes('version 3 backup')&&e.textContent.includes('8 world save(s)')&&e.textContent.includes('8 reward receipt(s)')?e.textContent:null;",[dialog]),'Validated v3 restore review');
    const reviewUnchanged=()=>execute("const e=document.querySelector(arguments[0]);return e?.textContent===arguments[1]&&document.querySelector('input[aria-label=\\\"Restore from Backup JSON\\\"]')?.disabled===true;",[dialog,summary]);
    for(const [width,height] of [[320,568],[390,844],[430,932],[768,1024]]){
      await emulateMobile(width,height);
      await capturePlatformOrientation('backup-review-'+width+'x'+height,dialog,reviewUnchanged,['Cancel','Restore library']);
    }
    // A long review must remain readable without scrolling its actions away.
    // Focus and scroll the description itself, then verify the trusted actions
    // still have real hit targets. Never activate the destructive action.
    await emulateMobile(568,320);
    await asyncExecute("const done=arguments[arguments.length-1];requestAnimationFrame(()=>requestAnimationFrame(()=>done(true)));");
    const reviewScroll=await execute(`
      const root=document.querySelector(arguments[0]),body=root?.querySelector('.app-confirm-description');
      if(!root||!body)return null;
      const previous=document.activeElement,original=body.scrollTop;
      body.focus({preventScroll:true});const focused=document.activeElement===body;
      const maxScroll=body.scrollHeight-body.clientHeight;
      body.scrollTop=body.scrollHeight;const scrolled=body.scrollTop;
      const actions=[...root.querySelectorAll('button')].map(b=>{
        const r=b.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2;
        return {label:b.textContent.trim(),centerHit:x>=0&&x<innerWidth&&y>=0&&y<innerHeight&&b.contains(document.elementFromPoint(x,y))};
      });
      body.scrollTop=original;previous?.focus({preventScroll:true});
      return {focused,maxScroll,scrolled,bodyHeight:body.clientHeight,actions};
    `,[dialog]);
    console.log('P07A BACKUP REVIEW SCROLL '+JSON.stringify(reviewScroll));
    check(reviewScroll?.focused&&reviewScroll.bodyHeight>0&&reviewScroll.maxScroll>0&&reviewScroll.scrolled>0,'Long backup review must have a keyboard-focusable independently scrollable description');
    for(const label of ['Cancel','Restore library'])check(reviewScroll.actions.some(a=>a.label===label&&a.centerHit),'Backup review action hidden after description scroll: '+label);
    check(await reviewUnchanged(),'Backup review changed during description scroll');
    // Use actual keyboard traversal and Escape at the shortest landscape.
    // Never activate the destructive restore action.
    await focusKeyboardButton('Cancel',dialog);
    await verifyKeyboardConfirmation('backup-review',dialog,'Cancel');
    await wait(()=>execute("return !document.querySelector(arguments[0])&&!document.querySelector('input[aria-label=\\\"Restore from Backup JSON\\\"]')?.disabled;",[dialog]),'Backup review cancelled and controls unlocked');
    console.log('PASS: P07A actual offline v3 backup review retained eight world saves and eight receipts across four viewport pairs; cancelled without restore.');
  }finally{await restoreDesktop();}
}
async function baselineStandardStudy(layout){
  const card={name:'P06 restart library questions'};
  await publicMobileRoute('Library','Study Sets Library');
  await cardAction(card,'Study');
  await wait(()=>execute("return Boolean(document.getElementById('practice-setup-title'));"),'Standard study setup');
  await wait(()=>execute("const r=document.querySelector('input[name=study-layout-mode][value='+arguments[0]+']');if(!r)return false;r.click();return r.checked;",[layout]),'Study Standard layout');
  // Deferred mode preserves a draft without writing an official study session.
  await wait(()=>execute("const r=document.querySelector('input[name=answer-checking-mode][value=review_at_end]');if(!r)return false;r.click();return r.checked;"),'Study Standard review mode');
  const setupState=()=>execute("return document.querySelector('input[name=study-layout-mode][value='+arguments[0]+']')?.checked&&document.querySelector('input[name=answer-checking-mode][value=review_at_end]')?.checked;",[layout]);
  await capturePlatformOrientation('standard-setup-'+layout,'#practice-setup-title',setupState);
  await click('Start Study Session');
  await visible('Focus Study');
  await visible('P06 actual library flashcard');
  await click('Reveal Answer');
  const revealed=()=>execute("return [...document.querySelectorAll('button[aria-pressed=true]')].some(b=>b.textContent.includes('Back (Answer)'));");
  await wait(revealed,'Revealed Standard flashcard');
  await capturePlatformOrientation('standard-flashcard-'+layout,'header',revealed);
  if(layout==='one_at_a_time'){
    await emulateMobile(844,390);await click('Next');
    await emulateMobile(390,844);
  }
  await visible('P06 actual library question: 4 + 5?');
  await wait(()=>execute("const e=document.querySelector('input[name^=mc-choice-][value=b]');if(!e)return false;e.click();return e.checked;"),'Select unsubmitted Standard choice');
  const selected=()=>execute("return Boolean(document.querySelector('input[name^=mc-choice-][value=b]:checked'));");
  await capturePlatformOrientation('standard-choice-'+layout,'header',selected);
  await click('End Session');await visible('Study Sets Library');
}
async function setOrientationInput(selector,value){
  await wait(()=>execute("const e=document.querySelector(arguments[0]);if(!e)return false;const proto=e instanceof HTMLTextAreaElement?HTMLTextAreaElement.prototype:HTMLInputElement.prototype;Object.getOwnPropertyDescriptor(proto,'value').set.call(e,arguments[1]);e.dispatchEvent(new Event('input',{bubbles:true}));return e.value===arguments[1];",[selector,value]),'Set synthetic orientation field');
}
async function captureAdditionalPlatformSurfaces(){
  const title='P06 restart library questions',search='input[aria-label="Search study sets"]';
  await publicMobileRoute('Library','Study Sets Library');
  await setOrientationInput(search,'P06 restart library');
  for(const [width,height] of [[320,568],[430,932],[768,1024]]){
    await emulateMobile(width,height);
    await capturePlatformOrientation('library-search-'+width+'x'+height,search,()=>execute("return document.querySelector(arguments[0])?.value==='P06 restart library';",[search]));
  }
  await emulateMobile(390,844);
  await setOrientationInput(search,'');
  // Cancel destructive confirmations; never write reset/delete operations.
  await click('Delete "'+title+'"');
  await wait(()=>execute("return document.querySelector('dialog.app-confirm-dialog[open]')?.textContent.includes('Delete Study Set?');"),'Delete confirmation');
  await capturePlatformOrientation('library-delete-confirm','dialog.app-confirm-dialog[open]',()=>execute("return document.querySelector('dialog.app-confirm-dialog[open]')?.textContent.includes('Delete Study Set?');"),['Cancel','Delete Study Set']);
  await click('Cancel','dialog.app-confirm-dialog[open]');
  await wait(()=>execute("return !document.querySelector('dialog.app-confirm-dialog[open]');"),'Delete cancelled');
  await cardAction({name:title},'Edit');
  await wait(()=>execute("return document.querySelector('#set-title')?.value===arguments[0];",[title]),'Existing synthetic editor');
  // Preserve the real canonical item digest: select text and retain focus/value
  // rather than editing the seeded title (editor autosaves).
  await execute("const e=document.getElementById('set-title');e.focus();e.setSelectionRange(0,3);");
  await capturePlatformOrientation('study-set-editor','#set-title',()=>execute("const e=document.getElementById('set-title');return e?.value===arguments[0]&&e.selectionStart===0&&e.selectionEnd===3;",[title]));
  await click('Library','main');
  await visible('Study Sets Library');
  await click('Import JSON','main');
  const json='{"items":[]}';
  await setOrientationInput('#import-title','Orientation sample');
  await setOrientationInput('#import-json-text',json);
  await execute("const e=document.getElementById('import-dup');e.value='skip';e.dispatchEvent(new Event('change',{bubbles:true}));");
  const importState=()=>execute("return document.getElementById('import-title')?.value==='Orientation sample'&&document.getElementById('import-json-text')?.value===arguments[0]&&document.getElementById('import-dup')?.value==='skip';",[json]);
  for(const [width,height] of [[320,568],[390,844],[430,932],[768,1024]]){
    await emulateMobile(width,height);
    await capturePlatformOrientation('study-import-'+width+'x'+height,'[aria-labelledby="import-set-title"] .app-import-panel',importState,['Close import modal','Cancel','Import Study Set']);
  }
  // Clear the unsaved draft, then close, without importing anything.
  await setOrientationInput('#import-title','');await setOrientationInput('#import-json-text','');
  await execute("const e=document.getElementById('import-dup');e.value='keep_both';e.dispatchEvent(new Event('change',{bubbles:true}));");
  await click('Cancel','[aria-labelledby="import-set-title"]');
  await emulateMobile(390,844);
  await publicMobileRoute('Settings','Settings');
  await click('Reset Progress','main');
  await wait(()=>execute("return document.querySelector('dialog.app-confirm-dialog[open]')?.textContent.includes('Reset All Learning Progress?');"),'Reset confirmation');
  await capturePlatformOrientation('settings-reset-confirm','dialog.app-confirm-dialog[open]',()=>execute("return document.querySelector('dialog.app-confirm-dialog[open]')?.textContent.includes('Reset All Learning Progress?');"),['Cancel','Reset Progress']);
  await click('Cancel','dialog.app-confirm-dialog[open]');
  await click('Account and membership');
  await visible('StudyVerse Membership');
  await capturePlatformOrientation('offline-membership','h1.font-display',()=>execute("return [...document.querySelectorAll('h1')].some(h=>h.getClientRects().length&&h.textContent.includes('StudyVerse Membership'));"));
  await click('Back to workspace');
  await visible('Settings');
}
// Real built AppShell, separate synthetic seven-item study set. Early probes
// abandon; later isolated completions run only after canonical history checks.
async function verifySevenItemOrientation(layout,mode,complete=false,expire=false){
  check(!expire||complete,'Expiry requires completion');
  const title='P07A seven item orientation matrix';
  await publicMobileRoute('Library','Study Sets Library');
  await cardAction({name:title},'Study');
  await wait(()=>execute("return !!document.getElementById('practice-setup-title');"),'Seven-item setup');
  for(const [name,value] of [['study-layout-mode',layout],['answer-checking-mode',mode]]){
    await wait(()=>execute("const r=document.querySelector('input[name='+arguments[0]+'][value='+arguments[1]+']');if(!r)return false;r.click();return r.checked;",[name,value]),'Seven-item '+name);
  }
  if(layout==='paper_mode')await wait(()=>execute("const s=document.querySelector('select[aria-label=\"Items per page\"]');if(!s)return false;s.value='10';s.dispatchEvent(new Event('change',{bubbles:true}));return s.value==='10';"),'Seven items on one paper page');
  const durationMinutes=expire?1:5;
  if(complete){
    await click('Timed');
    if(expire){
      await click('2m');
      await setOrientationInput('input[aria-label="Test duration minutes"]','1');
    }else await click('5m');
    await wait(()=>execute("return document.querySelector('input[aria-label=\"Test duration minutes\"]')?.value===arguments[0]&&document.body.innerText.includes(arguments[0]+' min limit');",[String(durationMinutes)]),'Selected real timer duration');
  }else await click('Untimed');
  await click('Start Study Session');
  await visible('Focus Study');
  const readTimer=()=>execute("const e=document.querySelector('[aria-label=\"Time remaining\"]');if(!e)return null;const m=e.textContent.trim().match(/^(\\d+):(\\d{2})$/);return m?{seconds:Number(m[1])*60+Number(m[2]),at:performance.now(),same:e===window.__p07aTimedMarker}:null;");
  let timerStart;
  if(complete){
    await wait(()=>execute("const e=document.querySelector('[aria-label=\"Time remaining\"]');if(!e)return false;window.__p07aTimedMarker=e;return true;"),'Timed Standard marker');
    timerStart=await readTimer();check(timerStart?.seconds>=durationMinutes*60-5&&timerStart.seconds<=durationMinutes*60,'Unexpected initial countdown');
  }
  const cases=[
    {type:'flashcard',act:async scope=>{await click('Reveal Answer',scope);await click('Mark as Reviewed',scope);}},
    {type:'multiple_choice',act:async scope=>{await wait(()=>execute("const r=document.querySelector(arguments[0]+' input[type=radio][value=b]');if(!r)return false;r.click();return r.checked;",[scope]),'Choice draft');if(mode==='after_answering')await click('Submit Answer',scope);}},
    {type:'multiple_select',act:async scope=>{await wait(()=>execute("const a=[...document.querySelectorAll(arguments[0]+' input[type=checkbox]')];if(a.length!==4)return false;for(const i of (arguments[1]?[0]:[0,2]))if(!a[i].checked)a[i].click();return a[0].checked&&a[2].checked===!arguments[1];",[scope,complete]),'Multiple select draft');if(mode==='after_answering'&&!expire)await click('Submit Selection',scope);}},
    {type:'fill_blank',act:async scope=>{await setOrientationInput(scope+' input[aria-label="Blank 1"]','carbon dioxide');if(mode==='after_answering')await click('Submit Answer',scope);}},
    {type:'matching',act:async scope=>{await click('1.Heart',scope);await click('Pumps blood',scope);await click('2.Lungs',scope);await click('Exchanges oxygen and carbon dioxide',scope);if(mode==='after_answering')await click('Submit Matches',scope);}},
    {type:'ordering',act:async scope=>{for(const [index,label] of ['Mercury','Venus','Earth'].entries()){for(let attempt=0;attempt<3;attempt++){const at=await execute("return [...document.querySelectorAll(arguments[0]+' ol li')].findIndex(e=>e.querySelector('span > span:last-child')?.textContent.trim()===arguments[1]);",[scope,label]);check(at>=index,'Ordering item missing or already fixed order changed');if(at===index)break;await click('Move '+label+' up',scope);}}if(mode==='after_answering')await click('Submit Order',scope);}},
    {type:'short_answer',act:async scope=>{await setOrientationInput(scope+' input[placeholder="Enter your answer"]',complete?'Cebu':'Manila');if(mode==='after_answering')await click('Submit Answer',scope);}}
  ];
  const cardSignature=scope=>execute("const e=document.querySelector(arguments[0]);if(!e)return null;return JSON.stringify({text:e.textContent,fields:[...e.querySelectorAll('input,textarea,select')].map(x=>({value:x.value,checked:x.checked,disabled:x.disabled})),buttons:[...e.querySelectorAll('button')].map(b=>({label:b.getAttribute('aria-label')||b.textContent,disabled:b.disabled,pressed:b.getAttribute('aria-pressed')}))});",[scope]);
  const answeredCases=expire?3:cases.length;
  const samplePrefix=expire?'expiry-seven-':complete?'timed-seven-':'seven-';
  for(let i=0;i<answeredCases;i++){
    const {type,act}=cases[i];
    const scope=layout==='paper_mode'?'.standard-study-paper article.standard-study-card:nth-of-type('+(i+1)+')':'.standard-study-content > .standard-study-card';
    await wait(()=>execute("return !!document.querySelector(arguments[0]+' .study-item-content');",[scope]),type+' card');
    await act(scope);
    await asyncExecute("const done=arguments[arguments.length-1];requestAnimationFrame(()=>requestAnimationFrame(()=>done(true)));");
    const before=await cardSignature(scope);
    check(before,type+' missing card state');
    if(!complete||i===0)await capturePlatformOrientation(samplePrefix+layout+'-'+mode+'-'+type,scope,async()=>await cardSignature(scope)===before);
    if(complete&&i===0){
      await emulateMobile(844,390);
      const landscape=await wait(async()=>{const t=await readTimer();return t?.seconds<timerStart.seconds?t:null;},'Countdown ticks after live rotation',10000);
      check(landscape.same&&landscape.seconds>0&&timerStart.seconds-landscape.seconds<=Math.ceil((landscape.at-timerStart.at)/1000)+2,'Countdown reset or jumped during rotation');
      await emulateMobile(390,844);
      const returned=await wait(async()=>{const t=await readTimer();return t?.seconds<landscape.seconds?t:null;},'Countdown ticks after portrait return',10000);
      check(returned.same&&returned.seconds>0&&landscape.seconds-returned.seconds<=Math.ceil((returned.at-landscape.at)/1000)+2,'Countdown reset or jumped on portrait return');
      console.log((expire?'P07A EXPIRY TIMER ':'P07A STANDARD TIMER ')+JSON.stringify({layout,mode,initial:timerStart,landscape,returned}));
    }
    if(layout==='one_at_a_time'&&i<answeredCases-1){await emulateMobile(844,390);await click('Next','nav[aria-label="Study navigation"]');await emulateMobile(390,844);}
  }
  if(!complete){
    await click('End Session');await visible('Study Sets Library');
    console.log('PASS: P07A seven Standard item types '+layout+' '+mode+' rotation and answer state; abandoned without recording.');
    return;
  }
  // Manual completion or actual one-minute expiry from landscape, never
  // accelerate the browser clock or invoke a production callback from CI.
  await emulateMobile(844,390);
  const beforeFinish=await readTimer();
  check(beforeFinish?.same&&beforeFinish.seconds>0&&beforeFinish.seconds<=timerStart.seconds,'Timer missing or reset before completion');
  let expiryEvidence=null;
  if(expire){
    const scope=layout==='paper_mode'?'.standard-study-paper article.standard-study-card:nth-of-type(3)':'.standard-study-content > .standard-study-card';
    const draft=await cardSignature(scope);
    check(draft,'Missing partial answer before expiry');
    const last=await wait(async()=>{const t=await readTimer();return t?.seconds>0&&t.seconds<=3?t:null;},'Real countdown approaches expiry',70000);
    check(last.same&&last.seconds<=beforeFinish.seconds&&await cardSignature(scope)===draft,'Countdown or partial answer changed before expiry');
    await wait(()=>contains('Time Expired · Session Complete'),'Automatic timer completion',10000);
    const endedAt=await execute('return performance.now();');
    const elapsedSeconds=(endedAt-timerStart.at)/1000;
    check(elapsedSeconds>=timerStart.seconds-2&&elapsedSeconds<=timerStart.seconds+12,'Unexpected real timeout elapsed seconds: '+elapsedSeconds);
    expiryEvidence={last,elapsedSeconds};
  }else{
    await click(mode==='review_at_end'?'Finish & Review':'View Results','nav[aria-label="Study navigation"]');
    await visible('Session Complete');
  }
  const resultState=()=>execute(`
    const hero=[...document.querySelectorAll('.holo-hero')].find(e=>e.querySelector('h1')?.textContent.includes('P07A seven item orientation matrix'));
    if(!hero)return null;
    const summary=[...hero.querySelectorAll('div')].filter(e=>['Items Completed','Graded Accuracy','Needs Review'].includes(e.textContent.trim())).map(e=>[e.textContent.trim(),e.nextElementSibling?.textContent.trim()]);
    const breakdown=[...hero.querySelectorAll('h2')].find(e=>e.textContent.trim()==='Item Breakdown')?.nextElementSibling;
    return {summary,rows:breakdown?[...breakdown.children].map(e=>e.lastElementChild?.textContent.trim()):[],timedOut:hero.textContent.includes('Time Expired'),timerPresent:!!document.querySelector('[aria-label="Time remaining"]')};
  `);
  const result=await wait(async()=>{const r=await resultState();return r?.rows.length===7?r:null;},'Seven-item final result');
  const expectedSummary=[['Items Completed','7'],['Graded Accuracy',expire?'25%':'75%'],['Needs Review',expire?'5':'2']];
  const expectedRows=expire?['Reviewed','100%','50%','0%','0%','0%','0%']:['Reviewed','100%','50%','100%','100%','100%','0%'];
  check(JSON.stringify(result.summary)===JSON.stringify(expectedSummary)&&JSON.stringify(result.rows)===JSON.stringify(expectedRows)&&result.timedOut===expire&&!result.timerPresent,'Unexpected final seven-item results: '+JSON.stringify(result));
  await capturePlatformOrientation(samplePrefix+'results-'+layout+'-'+mode,'.holo-hero h1',async()=>JSON.stringify(await resultState())===JSON.stringify(result));
  if(expire){
    await delay(1200);
    check(JSON.stringify(await resultState())===JSON.stringify(result),'Expired result changed on subsequent timer tick');
  }
  console.log((expire?'P07A STANDARD EXPIRY ':'P07A STANDARD FINAL ')+JSON.stringify({layout,mode,beforeFinish,result,...(expiryEvidence?{expiryEvidence}:{})}));
  await click('Back to Library','.holo-hero');await visible('Study Sets Library');
  await emulateMobile(390,844);
}
async function capturePublicPlatformBaseline(){
  if(!adventureCandidate)return;
  await navigate();await visible('Local Offline Workspace');
  await emulateMobile(390,844);
  try{
    // This workspace already contains seeded study sets. The empty-library
    // welcome hero is no longer rendered; use the populated Dashboard marker.
    await publicMobileRoute('Dashboard','Recent Study Sets');
    await capturePlatformOrientation('dashboard','h1');
    await captureZoomAndReflow('dashboard','h1','button[aria-label="Open navigation"]');
    await captureTextResize('dashboard');
    await verifyKeyboardModal({key:'navigation-drawer',selector:'dialog.app-shell-drawer',opener:'Open navigation',closeLabel:'Close navigation'});
    await click('Open navigation');
    await capturePlatformOrientation('navigation-drawer','dialog[open] nav[aria-label="Primary navigation"]',()=>execute("return Boolean(document.querySelector('dialog[open]'));"));
    await click('Close navigation');
    await wait(()=>execute("return !document.querySelector('dialog[open]');"),'Rotated navigation drawer closed');
    // A wide but shallow window must still use the drawer rather than desktop sidebar.
    await emulateMobile(1366,390);await click('Open navigation');
    await wait(()=>execute("return Boolean(document.querySelector('dialog[open] nav'));"),'Short wide drawer opened');
    await click('Close navigation');await wait(()=>execute("return !document.querySelector('dialog[open]');"),'Short wide drawer closed');
    await emulateMobile(390,844);
    await publicMobileRoute('Library','Study Sets Library');
    await capturePlatformOrientation('library','h1');
    await captureZoomAndReflow('library','h1','button[aria-label="Open navigation"]');
    await captureTextResize('library');
    await publicMobileRoute('Manual','StudyVerse Offline User Manual');
    await capturePlatformOrientation('manual','h1');
    await publicMobileRoute('Settings','Settings');
    await capturePlatformOrientation('settings','h1');
    await captureAppearancePreferences();
    await captureZoomAndReflow('settings','h1','button[aria-label="Open navigation"]');
    await captureTextResize('settings');
    await publicMobileRoute('Standard Study Games','Standard Study Games');
    await capturePlatformOrientation('standard-game-library','h1');
    await baselineStandardStudy('one_at_a_time');
    await baselineStandardStudy('paper_mode');
    await captureAdditionalPlatformSurfaces();
    for(const layout of ['one_at_a_time','paper_mode'])for(const mode of ['review_at_end','after_answering'])await verifySevenItemOrientation(layout,mode);
  }finally{await restoreDesktop();}
}
async function fill(type,value){
  const el=await wait(()=>command('POST',route()+'/element',{using:'css selector',value:'input[type='+type+']'}),type);
  await command('POST',route()+'/element/'+encodeURIComponent(el['element-6066-11e4-a52e-4f735466cecf'])+'/value',{text:value});
}
async function cacheReady(){
  return asyncExecute("const done=arguments[arguments.length-1],w=navigator.serviceWorker.controller;if(!w){done(false);return;}const c=new MessageChannel();const t=setTimeout(()=>done(false),3000);c.port1.onmessage=e=>{clearTimeout(t);done(e.data?.ready===true);};w.postMessage({type:'STUDYVERSE_OFFLINE_STATUS'},[c.port2]);");
}
// Use the real built application's editor and persisted account workspace.
// WebDriver frame switching is test inspection only; no guest/host bridge is added.
const projects=[
  {name:'P05 restart Three',label:'Three.js',marker:'StudyVerseThreeModule',color:'#149460'},
  {name:'P05 restart Babylon',label:'Babylon.js',marker:'StudyVerseBabylonModule',color:'#3050b0'},
];
async function cardAction(project,label){
  await wait(()=>execute("const card=[...document.querySelectorAll('article')].find(a=>[...a.querySelectorAll('h2')].some(h=>h.textContent.trim()===arguments[0]));const b=card&&[...card.querySelectorAll('button')].find(b=>!b.disabled&&b.textContent.trim().startsWith(arguments[1]));if(!b)return false;b.click();return true;",[project.name,label]),project.name+' '+label);
}
async function cardInstalled(project){
  await wait(()=>execute("return [...document.querySelectorAll('article')].some(a=>[...a.querySelectorAll('h2')].some(h=>h.textContent.trim()===arguments[0])&&[...a.querySelectorAll('button')].some(b=>b.textContent.trim()==='Uninstall Module'));",[project.name]),project.name+' installed');
}
async function addTexture(project){
  // The upload is generated locally in the disposable browser, not from a user file.
  const result=await asyncExecute("const done=arguments[arguments.length-1],color=arguments[0];(async()=>{const input=document.querySelector('input[aria-label=\"Choose PNG texture\"]');if(!input||input.disabled)throw Error('PNG selector unavailable');const canvas=document.createElement('canvas');canvas.width=canvas.height=2;const context=canvas.getContext('2d');context.fillStyle=color;context.fillRect(0,0,2,2);const blob=await new Promise((res,rej)=>canvas.toBlob(b=>b?res(b):rej(Error('PNG encode failed')),'image/png'));const bytes=new Uint8Array(await blob.arrayBuffer());const transfer=new DataTransfer();transfer.items.add(new File([blob],'fixture.png',{type:'image/png'}));input.files=transfer.files;input.dispatchEvent(new Event('change',{bubbles:true}));done({base64:btoa(String.fromCharCode(...bytes))});})().catch(e=>done({error:String(e)}));",[project.color]);
  check(result?.base64,'Texture import setup failed: '+JSON.stringify(result));
  project.textureBase64=result.base64;
  await visible('Local PNG textures (1/4)');
}
async function inspectStage(project){
  const frame=await wait(()=>execute("return [...document.querySelectorAll('iframe')].find(f=>f.srcdoc.includes(arguments[0])&&f.getClientRects().length)||null;",[project.marker]),project.name+' engine stage');
  await command('POST',route()+'/frame',{id:frame});
  try{
    const state=await wait(()=>execute("const canvas=document.querySelector('canvas');if(!canvas||!canvas.width||!canvas.height||!window.StudyVerseAssets)return null;const gl=canvas.getContext('webgl2');if(!gl||gl.isContextLost()||!document.querySelector('button'))return null;return {texture:window.StudyVerseAssets.getImageUrl('assets/texture.png'),width:canvas.width,height:canvas.height,controls:document.querySelectorAll('button').length};"),project.name+' canvas, texture and study controls');
    check(state.texture==='data:image/png;base64,'+project.textureBase64&&state.width>0&&state.height>0&&state.controls>0,project.name+' recovered wrong PNG or stage state');
  }finally{await command('POST',route()+'/frame',{id:null});}
}
async function saveStarter(project){
  console.log('Creating saved restart fixture: '+project.label);
  // The empty-state Create Game in IDE card disappears after the first save.
  // The toolbar action is available for both empty and populated libraries.
  await click('New Game Module');
  await click('Next: Select Study Item Support');
  await click('Next: Code & Live Test');
  await click('Use '+project.label+' Starter');
  await wait(()=>execute("const input=document.querySelector('#ide-mod-name');if(!input)return false;Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,arguments[0]);input.dispatchEvent(new Event('input',{bubbles:true}));return true;",[project.name]),'module name');
  await addTexture(project);
  await inspectStage(project);
  await click('Save Module');
  await wait(()=>execute("return [...document.querySelectorAll('[role=\"status\"]')].some(s=>s.textContent.includes(arguments[0])&&s.textContent.includes('saved'));",[project.name]),project.name+' durable save');
  await click('Installed Modules');
  await cardAction(project,'Install into');
  await cardInstalled(project);
  console.log('Prepared installed restart fixture: '+project.label);
}
async function downloadStandalone(project){
  await cdp('Browser.setDownloadBehavior',{behavior:'allow',downloadPath:downloads});
  const slug=project.name.toLowerCase().replace(/[^a-z0-9]+/g,'-').slice(0,40);
  const path=resolve(downloads,slug+'.studyverse-app.html');
  await cardAction(project,'Download App');
  const bytes=await wait(async()=>{
    const file=await readFile(path);
    const html=file.toString('utf8');
    return html.endsWith('</html>')&&html.includes(project.marker)&&html.includes(project.textureBase64)?file:null;
  },project.name+' downloaded HTML file');
  check(bytes.byteLength<=2*1024*1024,'Runnable HTML exceeds document limit.');
  return path;
}
async function verifyStandalone(project,path){
  await command('POST',route()+'/url',{url:pathToFileURL(path).href});
  const getStage=()=>execute("const root=document.getElementById('game-root'),canvas=root?.querySelector('canvas'),button=root?.querySelector('.sv-grid button'),banner=document.getElementById('sv-standalone-banner'),text=document.getElementById('sv-standalone-text');if(banner?.classList.contains('visible')&&text?.textContent.startsWith('Error:'))throw Error(text.textContent);const gl=canvas?.getContext('webgl2');if(!canvas||!canvas.width||!canvas.height||!gl||gl.isContextLost()||!button||!window.StudyVerseAssets)return null;return {texture:window.StudyVerseAssets.getImageUrl('assets/texture.png'),buttonCount:root.querySelectorAll('.sv-grid button').length,offline:!navigator.onLine,file:location.protocol==='file:'};");
  if(adventureCandidate)await verifyDisabledFileCapability(path,()=>wait(getStage,project.name+' native-disabled WebGL stage'),{key:'standard-file-'+project.label,root:'html',stage:'#game-root canvas',menu:'#sv-standard-menu',fullscreenSelector:'#sv-standard-fullscreen',openMenu:()=>click('Game menu'),resume:()=>click('Resume Game','#sv-standard-menu')});
  const state=await wait(getStage,project.name+' standalone game stage');
  check(state.file&&state.offline&&state.buttonCount>0&&state.texture==='data:image/png;base64,'+project.textureBase64,'Standalone file recovery mismatch.');
  if(adventureCandidate){
    await execute("window.__p07aStandardCanvas=document.querySelector('#game-root canvas');");
    try{
      for(const [width,height] of [[390,844],[844,390],[390,844]]){
        await emulateMobile(width,height);
        await asyncExecute("const done=arguments[arguments.length-1];requestAnimationFrame(()=>requestAnimationFrame(()=>done(true)));");
        const sample=await execute("const c=document.querySelector('#game-root canvas'),r=document.getElementById('game-root').getBoundingClientRect(),b=document.getElementById('sv-standard-menu-open'),q=b.getBoundingClientRect();return {width:innerWidth,height:innerHeight,root:{x:r.x,y:r.y,width:r.width,height:r.height},sameCanvas:c===window.__p07aStandardCanvas,canvasWidth:c.width,canvasHeight:c.height,menuHit:b.contains(document.elementFromPoint(q.x+q.width/2,q.y+q.height/2))};");
        console.log('P07A STANDARD FILE ORIENTATION '+JSON.stringify({engine:project.label,...sample}));
        check(sample.sameCanvas&&sample.canvasWidth>0&&sample.canvasHeight>0&&sample.menuHit&&Math.abs(sample.root.x)<=1&&Math.abs(sample.root.y)<=1&&Math.abs(sample.root.width-width)<=1&&sample.root.height>=height-1,'Standard standalone viewport mismatch');
        await wait(getStage,project.name+' rotated WebGL and texture');
      }
      await click('Game menu');
      if(await execute('return document.fullscreenEnabled')){
        await verifyFullscreenFallback({key:'standard-file-'+project.label,root:'html',stage:'#game-root canvas',request:()=>click('Device fullscreen','#sv-standard-menu'),openMenu:async()=>{if(!await execute("return document.getElementById('sv-standard-menu').open;"))await click('Game menu');},resume:()=>click('Resume Game','#sv-standard-menu')});
        await click('Device fullscreen');
        await wait(()=>execute("return document.fullscreenElement===document.documentElement||!document.getElementById('sv-standard-fullscreen-notice').hidden;"),'Standard standalone native or fallback');
        const native=await execute('return document.fullscreenElement===document.documentElement');
        console.log('P07A STANDARD FILE NATIVE '+JSON.stringify({engine:project.label,native}));
        if(native){await click('Game menu');await click('Exit device fullscreen');await wait(()=>execute('return !document.fullscreenElement'),'Standard standalone native exit');}
      }
      if(await execute("return document.getElementById('sv-standard-menu').open;"))await click('Resume Game');
      check(await execute("return document.querySelector('#game-root canvas')===window.__p07aStandardCanvas;"),'Standard fullscreen remounted canvas');
      await wait(getStage,project.name+' fullscreen WebGL and texture');
    }finally{await restoreDesktop();}
  }
  const submit=async()=>{
    await wait(()=>execute("const b=document.querySelector('#game-root .sv-grid button');if(!b||b.disabled)return false;b.click();return true;"),'standalone answer');
    await wait(()=>execute("return document.getElementById('sv-standalone-banner')?.classList.contains('visible')&&document.getElementById('sv-standalone-text')?.textContent.startsWith('Response submitted:');"),'standalone submission');
  };
  await submit();
  await execute("window.__p05PreviousCanvas=document.querySelector('#game-root canvas');document.getElementById('sv-standalone-reset').click();");
  await wait(()=>execute("return !document.getElementById('sv-standalone-banner')?.classList.contains('visible')&&Boolean(document.querySelector('#game-root canvas'))&&document.querySelector('#game-root canvas')!==window.__p05PreviousCanvas&&!window.__p05PreviousCanvas?.isConnected;"),'standalone Play Again remount');
  await wait(getStage,'standalone reset stage');
  await submit();
  console.log('PASS: '+project.label+' actual downloaded HTML file opens offline with exact embedded PNG, submits and Play Again remounts and submits again.');
}
const fixturePath='/tests/browser/p06-restart.html';
const fixtureUrl=origin+fixturePath;
const engines=['/assets/studyverse-three-0.183.2.js','/assets/studyverse-babylon-9.32.0.js','/assets/studyverse-session-host-v1.js','/assets/studyverse-adventure-host-v1.js','/sql-wasm.wasm','/sql-wasm-browser.wasm'];
async function openSessionFixture(){
  await command('POST',route()+'/url',{url:fixtureUrl});
  await visible('Disposable P06 production restart fixture');
  await wait(()=>execute("return document.getElementById('fixture-ready')?.getClientRects().length>0;"),'Authenticated restart fixture');
}
// Separate synthetic database/workload; the established eight-project and
// matched performance matrices retain their original counts.
async function openMixedAssetFixture(publicWorkspace=false){
  await navigate();
  await command('POST',route()+'/url',{url:fixtureUrl+(publicWorkspace?'#mixed-assets-public':'#mixed-assets')});
  await visible('Disposable mixed asset restart fixture');
  await wait(()=>execute("return document.getElementById('mixed-fixture-ready')?.getClientRects().length>0;"),'Authenticated mixed restart fixture');
}
async function mixedAssetSnapshot(predicate=()=>true){
  return wait(async()=>{const value=await execute("const p=document.getElementById('mixed-fixture-snapshot');return p?JSON.parse(p.textContent):null;");return value&&predicate(value)?value:null;},'Mixed asset durable snapshot');
}
async function seedMixedAssetRestart(publicWorkspace=false){
  await openMixedAssetFixture(publicWorkspace);
  const empty=await mixedAssetSnapshot();
  check(empty.modules.length===0&&empty.sessions===0&&empty.attempts===0,'Mixed restart database not empty');
  await click('Seed mixed asset restart');
  const seeded=await mixedAssetSnapshot(s=>s.modules.length===2&&s.modules.every(m=>m.installed));
  check(seeded.modules.filter(m=>m.compiled).length===1&&seeded.revision&&seeded.version===3&&seeded.itemDigest&&seeded.assets.map(a=>a.path).join(',')==='assets/color.png,assets/mesh.glb'&&JSON.stringify(seeded.assets)===JSON.stringify(seeded.compiledAssets),'Mixed restart seed incomplete');
  return seeded;
}
async function verifyMixedAssetRestart(seeded,publicWorkspace=false){
  await openMixedAssetFixture(publicWorkspace);
  check(await execute('return !navigator.onLine&&Boolean(navigator.serviceWorker.controller)'),'Mixed fixture did not restart offline under worker');
  check(JSON.stringify(await mixedAssetSnapshot())===JSON.stringify(seeded),'Mixed source, compiled artifact or asset bytes changed on Chrome restart');
  if(publicWorkspace){
    await openPublicSessionLibrary();
    const source=seeded.modules.find(m=>!m.compiled);
    const compiled=seeded.modules.find(m=>m.compiled);
    await cardInstalled(source);await cardInstalled(compiled);
    await cardAction(source,'Edit in IDE');
    await visible('Local PNG & GLB assets (2/4)');
    const frame=await wait(()=>execute("const f=document.querySelector('aside[aria-label=\"Session Live Test\"] iframe');if(!f||!f.getClientRects().length||f.getAttribute('sandbox')!=='allow-scripts'||f.contentDocument!==null)return null;f.scrollIntoView({block:'center'});return f;"),'Public mixed IDE opaque Live Test');
    await command('POST',route()+'/frame',{id:frame});
    try{
      await wait(()=>execute("const c=document.querySelector('canvas'),api=window.StudyVerseAssets;if(!c||!api)return false;const g=c.getContext('webgl2');if(!g)return false;const p=new Uint8Array(4);g.readPixels(16,16,1,1,g.RGBA,g.UNSIGNED_BYTE,p);return c.dataset.mixedAnimated==='true'&&p[1]===148&&g.getError()===g.NO_ERROR&&api.list().length===2&&api.getModelData('assets/mesh.glb').meshes[0].primitives[0].attributes.POSITION.length===9;"),'Public mixed IDE decoded PNG/GLB WebGL pixels');
    }finally{await command('POST',route()+'/frame',{id:null});}
    await click('Installed Modules');await cardInstalled(source);
    await openMixedAssetFixture(true);
    check(JSON.stringify(await mixedAssetSnapshot())===JSON.stringify(seeded),'Mixed IDE reopen changed saved project or official history');
    console.log('PASS: public offline mixed source IDE reopens both assets and renders decoded PNG/GLB pixels in isolated Live Test.');
  }
  for(const [index,format] of ['source','compiled'].entries()){
    if(publicWorkspace){
      const mod=seeded.modules.find(m=>m.compiled===(format==='compiled'));
      await openPublicSessionLibrary();await cardInstalled(mod);await click('Configure Study Session');
      await selectStudySet('practice-setup-title','Mixed restart study');
      await wait(()=>execute("const s=document.querySelector('select[aria-label=\"Session game\"]');const o=s&&[...s.options].find(o=>o.value===arguments[0]&&!o.disabled);if(!o)return false;s.value=o.value;s.dispatchEvent(new Event('change',{bubbles:true}));return true;",[mod.id]),'Public mixed compatible module');
      await wait(()=>execute("const d=document.getElementById('practice-setup-title')?.closest('[role=dialog]');if(!d)return false;const select=[...d.querySelectorAll('select')].find(s=>[...s.options].some(o=>o.value==='completion'));const immediate=d.querySelector('input[type=radio][value=after_answering]'),deferred=d.querySelector('input[type=radio][value=review_at_end]');return d.textContent.includes('1 set(s) · 1 of 1 items included')&&select?.value==='completion'&&![...select.options].some(o=>o.value==='standard')&&immediate?.checked&&deferred?.disabled;"),'Public mixed Completion default and locked checking');
    }
    await execute("window.__mixedEvents=[];window.__mixedListener=e=>{const f=document.querySelector('.session-immersive-host iframe');if(f&&e.source===f.contentWindow&&e.origin==='null'&&e.data?.type?.startsWith('P06_MIXED_ASSET_'))window.__mixedEvents.push(e.data);};window.addEventListener('message',window.__mixedListener);");
    if(publicWorkspace)await click('Start Study Session');else await click('Launch mixed '+format+' offline');
    await wait(()=>execute("const f=document.querySelector('.session-immersive-host iframe');if(!f)return false;f.scrollIntoView({block:'center'});window.__mixedFrame=f;return f.getAttribute('sandbox')==='allow-scripts'&&f.contentDocument===null;"),'Opaque mixed '+format+' Practice frame');
    await wait(()=>execute("return window.__mixedEvents.some(e=>e.type==='P06_MIXED_ASSET_RENDER'&&e.ok&&e.animated===true&&e.green===148&&e.width===1)&&window.__mixedEvents.some(e=>e.type==='P06_MIXED_ASSET_STATE');"),'Actual offline mixed '+format+' WebGL pixels and state');
    await execute("window.__mixedFrame.contentWindow.postMessage({type:'P06_MIXED_ASSET_ANSWER'},'*');");
    await wait(()=>execute("return window.__mixedEvents.some(e=>e.state?.answeredCount===1&&e.state.encounter?.eligible);"),'Trusted offline mixed completion');
    check(await execute("return document.querySelector('.session-immersive-host iframe')===window.__mixedFrame&&new Set(window.__mixedEvents.map(e=>e.identity)).size===1;"),'Mixed Practice guest remounted');
    await execute("window.__mixedFrame.contentWindow.postMessage({type:'P06_MIXED_ASSET_FINISH'},'*');");
    await wait(()=>execute("return !!document.querySelector('dialog[open]:not(.session-immersive-dialog)');"),'Mixed finish confirmation');
    await click('Finish & Review','dialog[open]:not(.session-immersive-dialog)');
    await visible('Study results saved.');
    if(!publicWorkspace)await mixedAssetSnapshot(x=>x.sessions===index+1&&x.attempts===index+1);
    await click('Back to Library');
    await execute("window.removeEventListener('message',window.__mixedListener);delete window.__mixedListener;delete window.__mixedEvents;delete window.__mixedFrame;");
    if(publicWorkspace){await openMixedAssetFixture(true);await mixedAssetSnapshot(x=>x.sessions===index+1&&x.attempts===index+1);}else await visible('Launch mixed source offline');
    console.log('PASS: network-off built PWA mixed PNG/GLB '+format+' Practice, decoded WebGL pixels, opaque guest and trusted durable completion.');
  }
  const finished=await mixedAssetSnapshot(x=>x.sessions===2&&x.attempts===2);
  const {sessions,attempts,historyDigest,...data}=finished;
  const {sessions:oldSessions,attempts:oldAttempts,historyDigest:oldHistory,...original}=seeded;
  check(JSON.stringify(data)===JSON.stringify(original),'Mixed completion changed project or assets');
  return finished;
}
async function sessionSnapshot(predicate=()=>true){
  return wait(async()=>{
    const value=await execute("const p=document.getElementById('fixture-snapshot');return p?JSON.parse(p.textContent):null;");
    return value&&predicate(value)?value:null;
  },'Durable fixture snapshot');
}
async function seedSessionProjects(){
  await openSessionFixture();
  const before=await sessionSnapshot();
  check(before.publicEnabled===releaseCandidate&&before.adventureEnabled===adventureCandidate&&before.independentEnabled===independentEnabled,'Unexpected registry readiness in disposable build.');
  check(before.modules.length===0&&before.sessions===0&&before.attempts===0,'Synthetic session workspace not empty.');
  await click('Seed restart projects');
  const seeded=await sessionSnapshot(s=>s.modules.length===8&&s.modules.every(m=>m.installed));
  check(seeded.setId==='p06-restart-mixed'&&seeded.itemDigest&&seeded.modules.every(m=>m.digest),'Seed snapshot incomplete.');
  check(new Set(seeded.modules.map(m=>m.id)).size===8&&seeded.modules.filter(m=>m.compiled).length===4,'Saved source/compiled identities incorrect.');
  console.log('Prepared eight installed session projects in real account SQLite.');
  return seeded;
}
async function adventureSnapshot(predicate=()=>true){
  return wait(async()=>{const value=await execute("const p=document.getElementById('adventure-snapshot');return p?JSON.parse(p.textContent):null;");return value&&predicate(value)?value:null;},'Adventure durable snapshot');
}
async function seedAdventureProjects(){
  check((await adventureSnapshot()).length===0,'Adventure seed workspace not empty');
  await click('Seed Adventure restart projects');
  const rows=await adventureSnapshot(s=>s.length===8&&s.every(m=>m.installed&&m.revision===1&&m.steps===2&&m.stars===0&&m.receipts===0&&m.saveDigest));
  check(new Set(rows.map(m=>m.id)).size===8&&rows.filter(m=>m.compiled).length===4,'Adventure source/compiled identities incorrect');
  return rows;
}
async function adventureGuest(label,expectedSteps){
  const frame=await wait(()=>execute("return document.querySelector('[aria-label=\\\"Adventure world stage\\\"] iframe');"),'Adventure world iframe');
  await command('POST',route()+'/frame',{id:frame});
  try{
    return await wait(()=>execute("const root=document.querySelector('study-adventure-game')?.shadowRoot||document.getElementById('game-root');if(!root||!root.textContent.includes('Steps: '+arguments[1]))return false;if(!arguments[0])return true;const b=[...root.querySelectorAll('button')].find(b=>!b.disabled&&b.getClientRects().length&&b.textContent.trim()===arguments[0]);if(!b)return false;b.click();return true;",[label,expectedSteps]),'Adventure guest '+(label||'world')+' at steps '+expectedSteps);
  }finally{await command('POST',route()+'/frame',{id:null});}
}
async function openAdventure(mod,mode){
  if(adventureCandidate){await openPublicAdventureLibrary();await cardInstalled(mod);await cardAction(mod,'Continue');}
  else await click('Configure '+mod.name);
  await visible('Continue existing save');
  if(adventureCandidate){
    await selectCanonicalStudySet('adventure-launch-title');
    await wait(()=>execute("const root=document.getElementById('adventure-launch-title')?.closest('[role=dialog]');return !!root&&root.textContent.includes('Local Study Sets (Optional · 1 selected)');"),'Exact Adventure study set selection');
  }
  await assertMobileLayout('Adventure launch setup');
  if(mode==='review_at_end')await wait(()=>execute("const el=document.querySelector('input[name=\\\"adventure-check-mode\\\"][value=\\\"review_at_end\\\"]');if(!el)return false;el.click();return el.checked;"),'Deferred Adventure checking');
  const launch=async()=>{
    await click('Continue Adventure');
    await wait(()=>execute("const f=document.querySelector('[aria-label=\\\"Adventure world stage\\\"] iframe');if(!f)return false;window.__p07Frame=f;return f.getAttribute('sandbox')==='allow-scripts'&&f.contentDocument===null;"),'Opaque Adventure world');
  };
  const key='live-adventure-'+mod.framework+'-compiled';
  if(adventureCandidate&&mobileViewport&&mod.compiled&&!p07aDisabledCapability.has(key)){
    await withDisabledLiveCapability(async()=>{await launch();await verifyDisabledPresentation({key,root:'.adventure-immersive-host',stage:'[aria-label="Adventure world stage"] iframe',menu:'dialog.adventure-immersive-dialog',openMenu:openAdventureGameMenu,resume:()=>click('Resume Game'),fullRoot:true});});
  }else await launch();
}
async function openPublicAdventureLibrary(){
  await navigate();await visible('Local Offline Workspace');
  if(mobileViewport)await click('Open navigation');
  await click('Study Adventure / RPG');
  await wait(()=>execute("return [...document.querySelectorAll('h1')].some(h=>h.textContent.trim()==='Study Adventure / RPG'&&h.getClientRects().length);"),'Public Adventure library');
  check(!await contains('Game Category Not Available'),'Candidate Adventure public route blocked');
  if(mobileViewport){await wait(()=>execute("return !document.querySelector('dialog[open]');"),'Adventure drawer closed');await assertMobileLayout('Adventure library');}
}
async function verifyStandardIdeOrientation(project){
  if(!adventureCandidate)return;
  // This probe runs before the other orientation captures initialize artifacts.
  await mkdir(orientationBaselineDir,{recursive:true});
  const selector='aside[aria-label="Standard Live Test"]';
  const previewClick=label=>click(label,selector+' .standard-preview-toolbar');
  await verifyDisabledIdeExpansion({key:'standard-ide-'+project.label,selector,expand:'Full Screen Live Test',dock:'Dock Live Test to Sidebar',expandedSelector:'[data-standard-preview-display="fullscreen"]',nativeLabel:'Standard device fullscreen',toolbarSelector:'.standard-preview-toolbar'});
  await wait(()=>execute("const p=document.querySelector(arguments[0]),f=p?.querySelector('iframe');if(!f)return false;window.__p07aStandardFrame=f;return true;",[selector]),'Standard preview frame marker');
  await emulateMobile(844,390);
  try{
    await click('Full Screen Live Test');
    const measure=async phase=>{
      await asyncExecute("const done=arguments[arguments.length-1];requestAnimationFrame(()=>requestAnimationFrame(()=>done(true)));");
      const data=await wait(()=>execute(`const p=document.querySelector(arguments[0]),f=p?.querySelector('iframe'),s=p?.querySelector('.standard-preview-stage');if(!f||!s||p.dataset.standardPreviewDisplay!=='fullscreen')return null;const r=e=>{const b=e.getBoundingClientRect();return{x:b.x,y:b.y,width:b.width,height:b.height,right:b.right,bottom:b.bottom};};return {phase:arguments[1],viewport:{width:innerWidth,height:innerHeight},panel:r(p),stage:r(s),frame:r(f),sameFrame:f===window.__p07aStandardFrame,opaque:f.getAttribute('sandbox')==='allow-scripts'&&f.contentDocument===null,toolbar:[...p.querySelectorAll('.standard-preview-toolbar button')].map(b=>{const q=b.getBoundingClientRect(),hit=document.elementFromPoint(q.x+q.width/2,q.y+q.height/2);return {label:b.getAttribute('aria-label')||b.textContent.trim(),bounds:r(b),hit:!!hit&&b.contains(hit),target:hit?.closest('[aria-label]')?.getAttribute('aria-label')||hit?.tagName||null};})};`,[selector,phase]),'Expanded Standard preview');
      console.log('P07A STANDARD IDE '+JSON.stringify({engine:project.label,...data}));
      const png=await command('GET',route()+'/screenshot');
      await writeFile(resolve(orientationBaselineDir,'standard-ide-'+project.label.replace(/[^a-z0-9]/gi,'-')+'-'+phase+'.png'),Buffer.from(png,'base64'));
      check(Math.abs(data.panel.x)<=2&&Math.abs(data.panel.y)<=2&&Math.abs(data.panel.width-data.viewport.width)<=2&&Math.abs(data.panel.height-data.viewport.height)<=2,'Standard expanded panel not anchored to viewport: '+JSON.stringify(data));
      check(data.sameFrame&&data.opaque&&data.toolbar.every(b=>b.hit),'Standard preview remounted, de-isolated or toolbar blocked: '+JSON.stringify(data));
      check(data.frame.width>0&&data.frame.height>0&&data.stage.bottom<=data.viewport.height+2&&data.stage.right<=data.viewport.width+2,'Standard stage clipped '+JSON.stringify(data));
      await inspectStage(project);
    };
    await measure('landscape');await emulateMobile(390,844);await measure('portrait');await emulateMobile(844,390);await measure('landscape-return');
    await previewClick('Console (');
    await wait(()=>execute("const p=document.querySelector(arguments[0]);return p?.querySelector('.standard-preview-toolbar button[aria-pressed=true]')&&p.querySelector('.persistent-preview-status:not([hidden])')?.textContent.includes('Console Output');",[selector]),'Expanded preview console opened');
    await measure('console-open');
    await previewClick('Console (');
    await wait(()=>execute("return document.querySelector(arguments[0])?.querySelector('.persistent-preview-status')?.hidden;",[selector]),'Expanded preview console closed');
    if(await execute('return document.fullscreenEnabled')){
      await verifyFullscreenFallback({key:'standard-ide-'+project.label,root:selector,stage:selector+' iframe',request:()=>previewClick('Standard device fullscreen'),fullRoot:true});
      await previewClick('Standard device fullscreen');
      await wait(()=>execute("const p=document.querySelector(arguments[0]);return document.fullscreenElement===p||p?.textContent.includes('Device fullscreen unavailable.');",[selector]),'Standard native fullscreen or fallback');
      const native=await execute("return document.fullscreenElement===document.querySelector(arguments[0]);",[selector]);
      console.log('P07A STANDARD IDE NATIVE '+JSON.stringify({engine:project.label,native}));
      if(native){await previewClick('Exit Standard device fullscreen');await wait(()=>execute('return !document.fullscreenElement'),'Standard fullscreen exit');}
    }
    await previewClick('Dock Live Test to Sidebar');
    await wait(()=>execute("const p=document.querySelector(arguments[0]);return p?.dataset.standardPreviewDisplay==='docked'&&p.querySelector('iframe')===window.__p07aStandardFrame;",[selector]),'Standard dock preserved iframe');
    await previewClick('Open Live Test in Second Window');
    await wait(()=>execute("const p=document.querySelector(arguments[0]);if(p?.dataset.standardPreviewDisplay!=='window')return false;const r=p.getBoundingClientRect();return r.x>=-1&&r.y>=-1&&r.right<=innerWidth+1&&r.bottom<=innerHeight+1;",[selector]),'Standard floating window fits viewport');
    await previewClick('Minimize Live Test Window');
    await wait(()=>execute("const p=document.querySelector(arguments[0]),f=p?.querySelector('iframe');return f===window.__p07aStandardFrame&&!f.getClientRects().length;",[selector]),'Standard minimize retains iframe');
    await previewClick('Restore Live Test Window');
    await wait(()=>execute("const p=document.querySelector(arguments[0]),f=p?.querySelector('iframe');return f===window.__p07aStandardFrame&&f.getClientRects().length;",[selector]),'Standard restore retains iframe');
    await inspectStage(project);
    await previewClick('Close Live Test Window');
    await wait(()=>execute("const p=document.querySelector(arguments[0]),f=p?.querySelector('iframe');return p?.hidden&&f===window.__p07aStandardFrame&&!f.getClientRects().length;",[selector]),'Standard close preserves hidden preview');
    await click('Second Window');
    await wait(()=>execute("const p=document.querySelector(arguments[0]),f=p?.querySelector('iframe');return !p?.hidden&&f===window.__p07aStandardFrame&&f.getClientRects().length;",[selector]),'Standard reopen preserves frame');
    await inspectStage(project);
  }finally{await restoreDesktop();}
}
async function verifyPersistentIdeOrientation(category,mod){
  if(!adventureCandidate)return;
  check(mod&&!mod.compiled&&p07aLiveFrameworks.includes(mod.framework),'Expected supported source IDE project');
  const key=category.toLowerCase()+'-'+mod.framework+'-source';
  check(!p07aIdeMatrix.has(key),'Duplicate persistent IDE case '+key);
  const samples=[],headers=[];
  let native='unsupported';
  const label=category+' Live Test',selector='aside[aria-label="'+label+'"]',sharedSession=category==='Session';
  const expandLabel=sharedSession?'Full Screen Live Test':'Full Screen '+label;
  const dockLabel=sharedSession?'Dock Live Test to Sidebar':'Dock '+label;
  const deviceId=sharedSession?'game-device-fullscreen':category.toLowerCase()+'-device-viewport';
  await verifyDisabledIdeExpansion({key:'ide-'+key,selector,expand:expandLabel,dock:dockLabel,expandedSelector:'.persistent-preview-expanded',nativeLabel:category+' device fullscreen',toolbarSelector:':scope > div:first-child'});
  await wait(()=>execute("const panel=document.querySelector(arguments[0]);const frame=panel?.querySelector('iframe');if(!frame)return false;window.__p07aIdeFrame=frame;return true;",[selector]),label+' frame marker');
  await emulateMobile(844,390);
  try{
    await click(expandLabel,selector);
    const measure=async(phase)=>{
      const data=await wait(()=>execute(`const p=document.querySelector(arguments[0]),f=p?.querySelector('iframe'),stage=p?.querySelector('.persistent-preview-stage'),tools=p?.querySelector('.persistent-preview-tools');if(!f||!stage||!tools||!p.classList.contains('persistent-preview-expanded'))return null;const r=e=>{const b=e.getBoundingClientRect();return{x:b.x,y:b.y,width:b.width,height:b.height,right:b.right,bottom:b.bottom};};return {viewport:{width:innerWidth,height:innerHeight},stage:r(stage),frame:r(f),tools:r(tools),sameFrame:f===window.__p07aIdeFrame,opaque:f.getAttribute('sandbox')==='allow-scripts'&&f.contentDocument===null};`,[selector]),label+' expanded stage');
      samples.push({phase,...data});
      console.log('P07A IDE ORIENTATION '+JSON.stringify({category,framework:mod.framework,phase,...data}));
      check(data.sameFrame&&data.opaque,label+' remounted or de-isolated');
      check(data.frame.width>0&&data.frame.height>0&&data.stage.bottom<=data.viewport.height+2&&data.stage.right<=data.viewport.width+2,label+' clipped available stage '+JSON.stringify(data));
      if(phase==='landscape')check(data.stage.x>=data.tools.right-2,label+' short landscape controls not beside stage');
    };
    await measure('landscape');await emulateMobile(390,844);await measure('portrait');await emulateMobile(844,390);await measure('landscape-return');
    await wait(()=>execute("const e=document.getElementById(arguments[0]);if(!e)return false;e.value='mobile';e.dispatchEvent(new Event('change',{bubbles:true}));return true;",[deviceId]),label+' simulated portrait preset');
    await wait(()=>execute("const f=document.querySelector(arguments[0])?.querySelector('iframe'),r=f?.getBoundingClientRect();return f===window.__p07aIdeFrame&&Math.abs(r.width-390)<=2&&Math.abs(r.height-844)<=2;",[selector]),label+' exact 390x844 preset');
    await wait(()=>execute("const e=document.getElementById(arguments[0]);if(!e)return false;e.value='full';e.dispatchEvent(new Event('change',{bubbles:true}));return true;",[deviceId]),label+' available preset');
    const inspectHeader=async(phase)=>{
      const data=await execute(`const p=document.querySelector(arguments[0]);return [...p.querySelectorAll(':scope > div:first-child button')].map(b=>{const r=b.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2,t=document.elementFromPoint(x,y);return {label:b.getAttribute('aria-label')||b.textContent.trim(),x,y,width:r.width,height:r.height,hit:!!t&&b.contains(t),target:t?.closest('[aria-label], [data-testid]')?.getAttribute('aria-label')||t?.tagName||null};});`,[selector]);
      headers.push({phase,controls:data});
      console.log('P07A IDE HEADER '+JSON.stringify({category,framework:mod.framework,phase,controls:data}));
      check(data.length>0&&data.every(b=>b.hit),label+' expanded header obstruction '+JSON.stringify(data));
    };
    await inspectHeader('before-dock');
    if(await execute('return document.fullscreenEnabled')){
      await verifyFullscreenFallback({key:'ide-'+key,root:selector,stage:selector+' iframe',request:()=>click(category+' device fullscreen',selector),fullRoot:true});
      await click(category+' device fullscreen');
      await wait(()=>execute("const p=document.querySelector(arguments[0]);return document.fullscreenElement===p||p?.textContent.includes('Device fullscreen unavailable.');",[selector]),label+' device fullscreen or fallback');
      const entered=await execute("return document.fullscreenElement===document.querySelector(arguments[0]);",[selector]);
      native=entered?'entered':'fallback';
      console.log('P07A IDE NATIVE FULLSCREEN '+JSON.stringify({category,framework:mod.framework,native:entered}));
      check(await execute("return document.querySelector(arguments[0])?.querySelector('iframe')===window.__p07aIdeFrame;",[selector]),label+' native fullscreen replaced frame');
      if(entered){await click('Exit '+category+' device fullscreen');await wait(()=>execute('return !document.fullscreenElement'),label+' native fullscreen exit');}
      await inspectHeader('after-fullscreen');
    }
    await click(dockLabel,selector);
    check(await execute("return document.querySelector(arguments[0])?.querySelector('iframe')===window.__p07aIdeFrame;",[selector]),label+' dock replaced frame');
    check(await execute("return !document.documentElement.classList.contains('immersive-game-active')&&!document.querySelector('.persistent-preview-expanded');"),label+' failed to restore editor presentation');
    const evidence={category,framework:mod.framework,format:'source',samples,headers,native,exactPortraitPreset:true,dockedSameFrame:true};
    await mkdir(orientationBaselineDir,{recursive:true});
    await writeFile(resolve(orientationBaselineDir,'ide-'+key+'.json'),JSON.stringify(evidence,null,2)+'\n');
    p07aIdeMatrix.set(key,evidence);
  }finally{await restoreDesktop();}
}
function persistentIdeSources(modules){
  const sources=modules.filter(m=>!m.compiled&&p07aLiveFrameworks.includes(m.framework));
  check(sources.length===4&&new Set(sources.map(m=>m.framework)).size===4,'Expected four source IDE fixtures');
  return adventureCandidate?sources:sources.filter(m=>m.framework==='vanilla');
}
async function inspectPublicAdventureLibrary(modules){
  await openPublicAdventureLibrary();
  for(const mod of modules){
    await cardInstalled(mod);
    const actions=await execute("const card=[...document.querySelectorAll('article')].find(a=>[...a.querySelectorAll('h2')].some(h=>h.textContent.trim()===arguments[0]));return card?[...card.querySelectorAll('button')].map(b=>b.textContent.trim()):null;",[mod.name]);
    check(actions?.includes('Continue')&&actions.includes('Download App')&&actions.includes('Uninstall Module'),'Adventure card actions missing: '+mod.name);
    check(actions.includes('Edit in IDE')===!mod.compiled&&actions.includes('Delete Code')===!mod.compiled,'Adventure source actions incorrect: '+mod.name);
  }
  check(!await contains('P05 restart Three')&&!await contains('P06 source vanilla')&&Boolean(await contains('Independent Games'))===independentEnabled,'Unrelated modules leaked or Independent navigation readiness mismatched in Adventure library');
  const sources=persistentIdeSources(modules);
  for(const source of sources){
    await cardAction(source,'Edit in IDE');await visible('Adventure Live Test');
    await wait(()=>execute("const a=[...document.querySelectorAll('aside')].find(e=>e.getAttribute('aria-label')==='Adventure Live Test');const f=a?.querySelector('iframe');return f&&f.getAttribute('sandbox')==='allow-scripts'&&f.contentDocument===null&&[...a.querySelectorAll('button')].some(b=>b.textContent.trim()==='Sample Study Activity'&&!b.disabled);"),'Public Adventure Live Test ready: '+source.framework);
    await verifyPersistentIdeOrientation('Adventure',source);
    await click('Sample Study Activity');await visible('Activity Item 1 of 1');
    await click('Cancel Activity');
    await wait(()=>execute("const a=[...document.querySelectorAll('aside')].find(e=>e.getAttribute('aria-label')==='Adventure Live Test');return a&&[...a.querySelectorAll('button')].some(b=>b.textContent.trim()==='Sample Study Activity'&&!b.disabled);"),'Public preview cancellation: '+source.framework);
    check(await execute("return document.querySelector('aside[aria-label=\"Adventure Live Test\"] iframe')===window.__p07aIdeFrame;"),'Preview activity cancellation replaced world: '+source.framework);
    await click('Installed Modules');await cardInstalled(source);
  }
  await click('Standard Study Games');await visible('Standard Study Games');
  for(const source of sources)check(!await contains(source.name),'Adventure project leaked into Standard library');
  console.log('PASS: Adventure candidate actual AppShell, category library, source/compiled actions and isolated offline IDE Live Test.');
  await openSessionFixture();
}
// Test exact HTML files generated by the real library Download App action,
// not just in-page srcdoc. The server is already stopped at this point.
async function downloadAdventure(mod){
  await cdp('Browser.setDownloadBehavior',{behavior:'allow',downloadPath:downloads});
  const slug=mod.name.trim().replace(/[^a-zA-Z0-9_-]+/g,'-').slice(0,80)||'adventure-game';
  const path=resolve(downloads,slug+'.studyverse-app.html');
  await cardAction(mod,'Download App');
  const file=await wait(async()=>{
    const bytes=await readFile(path),html=bytes.toString('utf8');
    return html.endsWith('</html>')&&html.includes('studyverse-adventure-runnable-app')&&html.includes('StudyVerseAdventureStandalone.startStandaloneAdventure();')?bytes:null;
  },mod.name+' downloaded Adventure file');
  const html=file.toString('utf8');
  check(file.byteLength<=10*1024*1024&&!html.includes('P07_UNTRUSTED_OUTER_HOST')&&!html.includes('P06 actual library question')&&!html.includes('p05@example.invalid'),'Adventure download leaked imported host or account fixture data.');
  return path;
}
async function verifyAdventureFile(mod,path){
  await command('POST',route()+'/url',{url:pathToFileURL(path).href});
  const status=()=>execute("return document.getElementById('sv-adv-status')?.textContent||'';");
  const ready=()=>wait(()=>execute("const f=document.querySelector('iframe'),b=document.getElementById('sv-adv-activity');if(!f||!b||b.disabled)return false;window.__p07FileFrame=f;return f.getAttribute('sandbox')==='allow-scripts'&&f.contentDocument===null&&location.protocol==='file:'&&!navigator.onLine;"),mod.name+' offline file startup');
  const guest=async(label,expected)=>{
    await execute("if(document.getElementById('sv-standalone-menu').open)document.getElementById('sv-standalone-resume').click();");
    const frame=await wait(()=>execute("return document.querySelector('iframe');"),'Downloaded Adventure guest');
    await command('POST',route()+'/frame',{id:frame});
    try{
      await wait(()=>execute("const root=document.querySelector('study-adventure-game')?.shadowRoot||document.getElementById('game-root');if(!root||!root.textContent.includes(arguments[1]))return false;if(!arguments[0])return true;const b=[...root.querySelectorAll('button')].find(b=>!b.disabled&&b.getClientRects().length&&b.textContent.trim()===arguments[0]);if(!b)return false;b.click();return true;",[label,expected]),mod.name+' sample guest '+(label||expected));
    }finally{await command('POST',route()+'/frame',{id:null});}
  };
  const press=async id=>wait(()=>execute("if(!document.getElementById('sv-standalone-menu').open)document.getElementById('sv-standalone-menu-open').click();const b=document.getElementById('sv-adv-'+arguments[0]);if(!b||b.disabled||!b.getClientRects().length)return false;b.click();return true;",[id]),mod.name+' standalone '+id);
  async function confirmAction(id,expected){
    // Confirm dialogs suspend synchronous JS execution. Schedule the click
    // after the WebDriver script returns, and explicitly inspect the prompt.
    await wait(()=>execute("if(!document.getElementById('sv-standalone-menu').open)document.getElementById('sv-standalone-menu-open').click();const b=document.getElementById('sv-adv-'+arguments[0]);if(!b||b.disabled||!b.getClientRects().length)return false;setTimeout(()=>b.click(),0);return true;",[id]),mod.name+' standalone '+id+' control');
    const actual=await wait(()=>command('GET',route()+'/alert/text'),mod.name+' '+id+' confirmation');
    check(actual===expected,'Unexpected standalone confirmation: '+actual);
    await command('POST',route()+'/alert/accept',{});
  }
  // Exercise both modes across source and compiled files, each with the
  // generated sample deck instead of the synthetic account's real deck.
  if(adventureCandidate)await verifyDisabledFileCapability(path,ready,{key:'file-adventure-'+mod.framework+'-'+(mod.compiled?'compiled':'source'),root:'#sv-standalone-root',stage:'#sv-standalone-root iframe',menu:'#sv-standalone-menu',fullscreenSelector:'#sv-standalone-fullscreen',openMenu:()=>click('Game menu'),resume:()=>click('Resume Game','#sv-standalone-menu'),fullRoot:true});
  await ready();
  if(adventureCandidate){
    const format=mod.compiled?'compiled':'source',key='adventure-'+mod.framework+'-'+format;
    check(p07aLiveFrameworks.includes(mod.framework)&&!p07aAdventureFileMatrix.has(key),'Invalid or duplicate Adventure file case '+key);
    const samples=[];
    let native='unsupported';
    await execute("window.__p07aStandaloneFrame=document.querySelector('iframe');");
    try{
      for(const [width,height] of [[390,844],[844,390],[390,844],[320,568],[568,320],[320,568],[430,932],[932,430],[430,932],[768,1024],[1024,768],[768,1024]]){
        await emulateMobile(width,height);
        await asyncExecute("const done=arguments[arguments.length-1];requestAnimationFrame(()=>requestAnimationFrame(()=>done(true)));");
        const sample=await execute("const f=document.querySelector('iframe'),r=f.getBoundingClientRect(),b=document.getElementById('sv-standalone-menu-open'),q=b.getBoundingClientRect();return {width:innerWidth,height:innerHeight,stage:{x:r.x,y:r.y,width:r.width,height:r.height},sameFrame:f===window.__p07aStandaloneFrame,opaque:f.getAttribute('sandbox')==='allow-scripts'&&f.contentDocument===null,menuHit:b.contains(document.elementFromPoint(q.x+q.width/2,q.y+q.height/2))};");
        samples.push(sample);
        console.log('P07A ADVENTURE FILE ORIENTATION '+JSON.stringify({framework:mod.framework,compiled:mod.compiled,...sample}));
        check(sample.width===width&&sample.height===height&&sample.sameFrame&&sample.opaque&&sample.menuHit&&Math.abs(sample.stage.x)<=1&&Math.abs(sample.stage.y)<=1&&Math.abs(sample.stage.width-width)<=1&&Math.abs(sample.stage.height-height)<=1,'Standalone Adventure viewport mismatch: '+key);
        check(await execute('return document.documentElement.scrollWidth<=innerWidth+1;'),'Standalone Adventure horizontal overflow: '+key);
      }
      await emulateMobile(390,844);
      await click('Game menu');
      await wait(()=>execute("return document.getElementById('sv-standalone-menu').open;"),'Standalone Adventure menu opened');
      if(await execute('return document.fullscreenEnabled')){
        await verifyFullscreenFallback({key:'file-'+key,root:'#sv-standalone-root',stage:'#sv-standalone-root iframe',request:()=>click('Device fullscreen','#sv-standalone-menu'),openMenu:async()=>{if(!await execute("return document.getElementById('sv-standalone-menu').open;"))await click('Game menu');},resume:()=>click('Resume Game','#sv-standalone-menu'),fullRoot:true});
        await click('Device fullscreen');
        await wait(()=>execute("return document.fullscreenElement===document.getElementById('sv-standalone-root')||!document.getElementById('sv-standalone-fullscreen-notice').hidden;"),'Standalone Adventure native or fallback');
        const entered=await execute("return document.fullscreenElement===document.getElementById('sv-standalone-root');");
        native=entered?'entered':'fallback';
        console.log('P07A ADVENTURE FILE NATIVE '+JSON.stringify({framework:mod.framework,compiled:mod.compiled,native:entered}));
        if(entered){await click('Game menu');await click('Exit device fullscreen');await wait(()=>execute('return !document.fullscreenElement'),'Standalone Adventure native exit');}
      }
      check(await execute("return document.querySelector('iframe')===window.__p07aStandaloneFrame;"),'Standalone Adventure fullscreen remounted world');
      if(await execute("return document.getElementById('sv-standalone-menu').open;"))await click('Resume Game');
      const sizes=[...new Set(samples.map(s=>s.width+'x'+s.height))].sort();
      check(sizes.length===8,'Incomplete Adventure standalone device matrix: '+key);
      const evidence={category:'adventure',framework:mod.framework,format,samples,native,sizes};
      await mkdir(orientationBaselineDir,{recursive:true});
      await writeFile(resolve(orientationBaselineDir,'file-'+key+'.json'),JSON.stringify(evidence,null,2)+'\n');
      p07aAdventureFileMatrix.set(key,evidence);
    }finally{await restoreDesktop();}
  }
  if(!mod.compiled){
    await execute("const el=document.getElementById('sv-adv-mode');el.value='after_answering';el.dispatchEvent(new Event('change',{bubbles:true}));");
    await ready();
  }
  await guest('Explore Next Region (+1 Step)','Steps: 0');
  await guest('Save Checkpoint','Steps: 1');
  await wait(async()=>String(await status()).includes('Save 1 · saved'),mod.name+' standalone world checkpoint');
  await press('activity');await guest('8','What is 5 + 3?');
  await press('review-button');await wait(()=>execute("return document.getElementById('sv-adv-review')?.textContent.includes('100%');"),mod.name+' sample review');
  await press('claim');
  await wait(async()=>{const s=String(await status());return s.includes('Save 2 · saved')&&s.includes('Rewards pending: 0');},mod.name+' sample reward checkpoint');
  await guest(null,'Stars: 2');
  check(await execute("return document.querySelector('iframe')===window.__p07FileFrame;"),'Standalone study remounted world');
  // The sample checkpoint is in-memory only. Continue uses a new guest
  // within the same file page; Reset removes the disposable world and ledger.
  await confirmAction('continue','Reload the last sample checkpoint?');
  await wait(()=>execute("const f=document.querySelector('iframe');return f&&f!==window.__p07FileFrame;"),'Standalone Continue replaced frame');
  await ready();await guest(null,'Steps: 1');await guest(null,'Stars: 2');
  await confirmAction('reset','Reset this disposable sample world?');
  await wait(()=>execute("const f=document.querySelector('iframe');return f&&f!==window.__p07FileFrame;"),'Standalone reset replaced frame');
  await ready();await guest(null,'Steps: 0');await guest(null,'Stars: 0');
  console.log('PASS: '+mod.name+' actual Download App file:// opens offline, uses canonical sample questions, grades, saves reward, Continue preserves world and Reset clears sample progress.');
}
async function openAdventureGameMenu(){
  if(!await execute("return Boolean(document.querySelector('dialog.adventure-immersive-dialog[open]'));"))await click('Adventure game menu');
  await wait(()=>execute("return Boolean(document.querySelector('dialog.adventure-immersive-dialog[open]'));"),'Trusted Adventure menu');
}
async function adventureGameAction(label){await openAdventureGameMenu();await click(label);}
async function verifyAdventureRestart(mod){
  const mode=mod.compiled?'review_at_end':'after_answering';
  await openAdventure(mod,mode);
  await captureOrientationBaseline('adventure',mod,'[aria-label="Adventure world stage"] iframe','__p07Frame');
  if(adventureCandidate&&mobileViewport&&mod.framework==='vanilla'&&!mod.compiled){
    await verifyKeyboardModal({key:'adventure-menu',selector:'dialog.adventure-immersive-dialog',opener:'Adventure game menu',closeLabel:'Resume Game',stage:'[aria-label="Adventure world stage"] iframe'});
    await openAdventureGameMenu();
    if(await execute('return document.fullscreenEnabled')){
      await verifyFullscreenFallback({key:'live-adventure-vanilla-source',root:'.adventure-immersive-host',stage:'[aria-label="Adventure world stage"] iframe',request:()=>click('Device fullscreen'),openMenu:openAdventureGameMenu,resume:()=>click('Resume Game'),fullRoot:true});
      await click('Device fullscreen');await wait(()=>execute("return Boolean(document.fullscreenElement)||document.querySelector('.adventure-immersive-dialog')?.textContent.includes('Device fullscreen unavailable.');"),'Adventure native fullscreen or fallback');
      console.log('P07A ADVENTURE NATIVE FULLSCREEN '+JSON.stringify({native:await execute("return document.fullscreenElement===document.querySelector('.adventure-immersive-host');")}));
      // Exercise activity and reward handling with the actual trusted root still fullscreen.
    }else await click('Resume Game');
  }
  await adventureGuest('Explore Next Region (+1 Step)',2);
  await adventureGuest('Save Checkpoint',3);
  await visible('Saved · rev 2');
  await adventureGameAction('Study Activity');
  await visible('P06 actual library question: 4 + 5?');
  await wait(()=>execute("const el=document.querySelector('input[type=radio][name^=\\\"mc-choice-\\\"][value=\\\"b\\\"]');if(!el)return false;el.click();return el.checked;"),'Select correct study choice');
  if(adventureCandidate&&mobileViewport){
    const original={...mobileViewport};
    await emulateMobile(original.height,original.width);
    check(await execute("return document.querySelector('input[name^=mc-choice-][value=b]')?.checked&&document.querySelector('[aria-label=\\\"Adventure world stage\\\"] iframe')===window.__p07Frame;"),'Adventure activity rotation lost draft or world');
    await emulateMobile(original.width,original.height);
  }
  if(mode==='after_answering')await click('Submit Answer');
  await click('Finish & Review');
  await click('Confirm & Claim Rewards');
  await visible('Study Activity Recorded');await click('Return to World');
  check(await execute("return document.querySelector('[aria-label=\\\"Adventure world stage\\\"] iframe')===window.__p07Frame;"),'Adventure activity remounted world');
  await visible('Saved · rev 3');
  await visible('Reward delivery complete');
  await assertMobileLayout('Adventure world');
  if(await execute('return Boolean(document.fullscreenElement)')){await adventureGameAction('Exit device fullscreen');await wait(()=>execute('return !document.fullscreenElement'),'Adventure native fullscreen exit');}
  await adventureGameAction('Save & Exit');
  if(adventureCandidate)await cardInstalled(mod);else await visible('Configure '+mod.name);
  // Reopen the fixture only after the real view has exited and its final
  // checkpoint has committed. Never compare a pre-exit revision-3 snapshot.
  await openSessionFixture();
  await adventureSnapshot(s=>s.some(m=>m.id===mod.id&&m.steps===3&&m.stars===2&&m.receipts===1&&m.acknowledged===1&&m.revision===4));
  console.log('PASS: offline Adventure Continue, checkpoint, '+mode+' official study completion and durable reward delivery: '+mod.name);
}
async function guestAction(label,expectedText){
  const frame=await wait(()=>execute("return document.querySelector('iframe');"),'Isolated session guest');
  await command('POST',route()+'/frame',{id:frame});
  try{
    // Document.textContent is null by design. Inspect only the rendered game
    // root (or its open shadow root), not the enclosing document/script text.
    await wait(()=>execute("const root=document.querySelector('study-session-game')?.shadowRoot||document.getElementById('game-root');if(!root)return false;const question=[...root.querySelectorAll('h3')].find(h=>h.getClientRects().length&&h.textContent.trim()===arguments[1]);if(!question)return false;const b=[...root.querySelectorAll('button')].find(b=>!b.disabled&&b.getClientRects().length&&b.textContent.trim()===arguments[0]);if(!b)return false;b.click();return true;",[label,expectedText]),'Guest '+label+' on '+expectedText);
  }catch(error){
    // Synthetic fixture data only. Do not dump scripts, account data or storage.
    try{
      const state=await execute("const root=document.querySelector('study-session-game')?.shadowRoot||document.getElementById('game-root');return {rootPresent:!!root,headings:root?[...root.querySelectorAll('h2,h3')].map(h=>h.textContent.trim()).slice(0,6):[],buttons:root?[...root.querySelectorAll('button')].map(b=>({label:b.textContent.trim(),disabled:b.disabled,visible:!!b.getClientRects().length})).slice(0,12):[]};");
      console.error('Synthetic guest UI state:',JSON.stringify(state));
    }catch(diagnostic){console.error('Could not inspect synthetic guest:',diagnostic.message);}
    throw error;
  }finally{await command('POST',route()+'/frame',{id:null});}
}
async function openPublicSessionLibrary(){
  await navigate();await visible('Local Offline Workspace');
  if(mobileViewport){
    await click('Open navigation');
    await wait(()=>execute("return Boolean(document.querySelector('dialog[open] nav[aria-label=\"Primary navigation\"]'));"),'Mobile navigation drawer opened');
  }
  await click('Study Session Games');
  await wait(()=>execute("return [...document.querySelectorAll('h1')].some(h=>h.textContent.trim()==='Study Session Games'&&h.getClientRects().length);"),'Public session library');
  check(!await contains('Game Category Not Available'),'Candidate public route blocked.');
  if(mobileViewport){
    await wait(()=>execute("return !document.querySelector('dialog[open]');"),'Drawer closes after category selection');
    await click('Open navigation');
  }
  await wait(()=>execute("return [...document.querySelectorAll('nav[aria-label=\"Primary navigation\"] button')].some(b=>b.textContent.trim()==='Study Session Games'&&b.getAttribute('aria-current')==='page'&&b.getClientRects().length);"),'Session navigation active');
  if(mobileViewport){
    await click('Close navigation');
    await wait(()=>execute("return !document.querySelector('dialog[open]');"),'Mobile navigation closed');
    await assertMobileLayout('Session library');
  }
}
async function inspectPublicSessionLibrary(modules){
  await openPublicSessionLibrary();
  for(const mod of modules){
    await cardInstalled(mod);
    const actions=await execute("const a=[...document.querySelectorAll('article')].find(a=>[...a.querySelectorAll('h2')].some(h=>h.textContent.trim()===arguments[0]));return a?[...a.querySelectorAll('button')].map(b=>b.textContent.trim()):null;",[mod.name]);
    check(actions?.includes('Download App')&&actions.includes('Uninstall Module'),'Missing saved module actions: '+mod.name);
    check(actions.includes('Edit in IDE')===!mod.compiled&&actions.includes('Delete Code')===!mod.compiled,'Source-only actions exposed incorrectly: '+mod.name);
  }
  check(!await contains('P05 restart Three')&&!await contains('P05 restart Babylon'),'Standard modules leaked into public session library.');
  check(Boolean(await contains('Study Adventure / RPG'))===adventureCandidate&&Boolean(await contains('Independent Games'))===independentEnabled,'Unexpected category visibility.');
  const sources=persistentIdeSources(modules);
  for(const source of sources){
    await cardAction(source,'Edit in IDE');
    await wait(()=>execute("return Boolean(document.querySelector('aside[aria-label=\\\"Session Live Test\\\"]:not([hidden])'));"),'Shared Session Live Test panel');
    await wait(()=>execute("const f=document.querySelector('aside[aria-label=\"Session Live Test\"] iframe');return f&&f.getAttribute('sandbox')==='allow-scripts'&&f.contentDocument===null&&[...document.querySelectorAll('button')].some(b=>b.textContent.trim()==='Next'&&!b.disabled);"),'Public source Live Test stage: '+source.framework);
    await verifyPersistentIdeOrientation('Session',source);
    await click('Installed Modules');await cardInstalled(source);
  }
  await click('Standard Study Games');
  await wait(()=>execute("return [...document.querySelectorAll('h1')].some(h=>h.textContent.trim()==='Standard Study Games');"),'Standard category return');
  for(const source of sources)check(!await contains(source.name),'Session project leaked into Standard library.');
  console.log('PASS: release-candidate real AppShell session category, source/compiled cards, source-only actions, offline shared IDE Live Test and Standard isolation.');
}
async function openSessionGameMenu(){
  if(!await execute("return Boolean(document.querySelector('dialog[open][aria-label=\\\"Session game controls\\\"]'));"))await click('Session game menu');
  await wait(()=>execute("return Boolean(document.querySelector('dialog[open][aria-label=\\\"Session game controls\\\"]'));"),'Trusted session game menu');
}
async function sessionGameAction(label){await openSessionGameMenu();await click(label);}
// Results-only feedback is intentionally projected by the trusted host:
// exact status text, no private expected answer or explanation.
async function verifySessionResultsOnlyFeedback(expected){
  await openSessionGameMenu();
  await wait(()=>execute("const d=document.querySelector('dialog[open][aria-label=\\\"Session game controls\\\"]');return !!d&&[...d.querySelectorAll('[role=status]')].some(p=>p.textContent.trim()===arguments[0]);",[expected]),'Trusted results-only feedback: '+expected);
  check(await execute("const d=document.querySelector('dialog[open][aria-label=\\\"Session game controls\\\"]');return !!d&&![...d.querySelectorAll('p')].some(p=>/^(Expected|Explanation):/.test(p.textContent.trim()));"),'Results-only Session feedback disclosed expected answers or explanations.');
}
// Both public configurators default to all nonempty study sets. Explicitly
// isolate the original canonical queue without weakening eligibility rules.
async function selectCanonicalStudySet(titleId){return selectStudySet(titleId,'P06 restart library questions');}
async function selectStudySet(titleId,setTitle){
  await wait(()=>execute("const title=document.getElementById(arguments[0]),root=title?.closest('[role=dialog]');if(!root)return false;const labels=[...root.querySelectorAll('label')].filter(l=>l.querySelector('input[type=checkbox]')&&l.querySelector('span.truncate'));const target=labels.find(l=>l.querySelector('span.truncate').textContent.trim()===arguments[1]);if(!target)return false;const wrong=labels.find(l=>l!==target&&l.querySelector('input').checked);if(wrong){wrong.querySelector('input').click();return false;}const input=target.querySelector('input');if(!input.checked){input.click();return false;}return true;",[titleId,setTitle]),'Select study set '+setTitle+': '+titleId);
}
async function verifyRestartSession(mod,count){
  if(releaseCandidate){await openPublicSessionLibrary();await cardInstalled(mod);await click('Configure Study Session');}
  else await click('Configure restart session');
  if(releaseCandidate){
    await selectCanonicalStudySet('practice-setup-title');
    await wait(()=>execute("const root=document.getElementById('practice-setup-title')?.closest('[role=dialog]');return !!root&&root.textContent.includes('1 set(s) · 2 of 2 items included');"),'Exact two-item Session queue');
  }
  await wait(()=>execute("const s=document.querySelector('select[aria-label=\"Session game\"]');const o=s&&[...s.options].find(o=>o.value===arguments[0]&&!o.disabled);if(!o)return false;s.value=o.value;s.dispatchEvent(new Event('change',{bubbles:true}));return true;",[mod.id]),mod.name+' compatible setup option');
  await assertMobileLayout('Practice setup');
  if(mobileViewport){
    const fits=await execute("const b=[...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='Start Study Session'&&b.getClientRects().length),c=b?.previousElementSibling;if(!b||!c)return false;return [b,c].every(x=>{const r=x.getBoundingClientRect();return r.left>=-1&&r.right<=innerWidth+1&&r.top>=0&&r.bottom<=innerHeight+1;});");
    check(fits,'Practice footer controls are clipped at mobile viewport.');
  }
  const mode=mod.compiled?'review_at_end':'after_answering';
  await wait(()=>execute("const r=document.querySelector('input[type=radio][value='+arguments[0]+']');if(!r||r.disabled)return false;r.click();return r.checked;",[mode]),'Set explicit legacy answer checking mode');
  // Explicitly assert the default policy instead of expecting detailed feedback
  // from the results-only configuration. Do not enable answer disclosure.
  await wait(()=>execute("const root=document.getElementById('practice-setup-title')?.closest('[role=dialog]');const label=root&&[...root.querySelectorAll('label')].find(l=>l.querySelector('span')?.textContent.trim()==='Show correct answer');const input=label?.querySelector('input[type=checkbox]');return !!input&&!input.checked;"),'Results-only Session configuration');
  const launch=async()=>{
    await click('Start Study Session');await visible(mod.name);await visible('Item 1 of 2');
    await wait(()=>execute("const f=document.querySelector('iframe');const next=[...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='Next');if(!f||!next||next.disabled)return false;window.__p06RestartFrame=f;return f.getAttribute('sandbox')==='allow-scripts'&&f.contentDocument===null;"),'Trusted isolated practice stage');
  };
  if(adventureCandidate&&mobileViewport&&mod.compiled){
    await withDisabledLiveCapability(async()=>{await launch();await verifyDisabledPresentation({key:'live-session-'+mod.framework+'-compiled',root:'.session-immersive-host',stage:'.session-immersive-host iframe',menu:'dialog.session-immersive-dialog',openMenu:openSessionGameMenu,resume:()=>click('Resume Game'),fullRoot:true});});
  }else await launch();
  await assertMobileLayout('Practice player');
  await captureOrientationBaseline('session',mod,'iframe','__p06RestartFrame');
  if(adventureCandidate&&mobileViewport&&mod.framework==='vanilla'&&!mod.compiled){
    await verifyKeyboardModal({key:'session-menu',selector:'dialog.session-immersive-dialog',opener:'Session game menu',closeLabel:'Resume Game',stage:'.session-immersive-host iframe'});
    await openSessionGameMenu();
    if(await execute('return document.fullscreenEnabled')){
      await verifyFullscreenFallback({key:'live-session-vanilla-source',root:'.session-immersive-host',stage:'.session-immersive-host iframe',request:()=>click('Device fullscreen'),openMenu:openSessionGameMenu,resume:()=>click('Resume Game'),fullRoot:true});
      await click('Device fullscreen');
      await wait(()=>execute("return Boolean(document.fullscreenElement)||document.querySelector('.session-immersive-dialog')?.textContent.includes('Device fullscreen unavailable.');"),'Native fullscreen or CSS fallback');
      const native=await execute("return document.fullscreenElement===document.querySelector('.session-immersive-host');");
      console.log('P07A SESSION NATIVE FULLSCREEN '+JSON.stringify({native}));
      await openSessionGameMenu();if(native){await click('Exit device fullscreen');await wait(()=>execute('return !document.fullscreenElement'),'Native fullscreen exit');await openSessionGameMenu();}
    }
    await click('Resume Game');
    check(await execute("return document.querySelector('iframe')===window.__p06RestartFrame;"),'Fullscreen request replaced Session frame');
  }
  await guestAction('Reveal Answer','P06 actual library flashcard');await guestAction('Mark as Reviewed','P06 actual library flashcard');
  await visible('1/2 answered');await sessionGameAction('Next');await visible('Item 2 of 2');
  await guestAction('7','P06 actual library question: 4 + 5?');await visible('2/2 answered');
  if(adventureCandidate&&mobileViewport){
    const original={...mobileViewport};
    await emulateMobile(original.height,original.width);
    check(await execute("return document.querySelector('iframe')===window.__p06RestartFrame;"),'Session answer rotation replaced guest');
    await visible('2/2 answered');await visible('Item 2 of 2');
    await emulateMobile(original.width,original.height);
    await visible('2/2 answered');
    check(await execute("return document.querySelector('iframe')===window.__p06RestartFrame;"),'Session answer rotation return replaced guest');
  }
  if(mode==='after_answering')await verifySessionResultsOnlyFeedback('Incorrect.');
  else check(!await contains('Incorrect.'),'Deferred grading leaked.');
  const editLabel=mode==='after_answering'?'Retry Item':'Edit Answer';
  await sessionGameAction(editLabel);await guestAction('9','P06 actual library question: 4 + 5?');
  await wait(()=>execute("return [...document.querySelectorAll('button')].some(b=>b.textContent.trim()===arguments[0]&&!b.disabled);",[editLabel]),'Replacement accepted by host');
  if(mode==='after_answering')await verifySessionResultsOnlyFeedback('Correct.');
  await sessionGameAction('Previous');await visible('Item 1 of 2');await sessionGameAction('Next');await visible('Item 2 of 2');
  check(await execute("return document.querySelector('iframe')===window.__p06RestartFrame;"),'Practice guest remounted during navigation.');
  await sessionGameAction('Finish & Review');await wait(()=>execute("return Boolean(document.querySelector('dialog[open]:not(.session-immersive-dialog)'));"),'Trusted finish confirmation');
  if(mobileViewport)await wait(()=>execute("return document.activeElement?.textContent.trim()==='Cancel'&&document.activeElement?.closest('dialog[open]');"),'Finish dialog initial keyboard focus');
  if(adventureCandidate&&mobileViewport&&mod.framework==='vanilla'){
    await verifyKeyboardConfirmation('session-finish-'+(mod.compiled?'compiled':'source'),'dialog.app-confirm-dialog[open]:not(.session-immersive-dialog)','Cancel','.session-immersive-host iframe');
    await sessionGameAction('Finish & Review');
    await wait(()=>execute("return !!document.querySelector('dialog[open]:not(.session-immersive-dialog)');"),'Reopened finish after keyboard cancellation');
  }
  await click('Cancel');await wait(()=>execute("return !document.querySelector('dialog[open]');"),'Cancel finish');
  check(await execute("return document.querySelector('iframe')===window.__p06RestartFrame;"),'Cancelled finish disposed guest.');
  await sessionGameAction('Finish & Review');
  if(mobileViewport){
    const point=await wait(()=>execute("const b=[...document.querySelectorAll('dialog[open] button')].find(b=>b.textContent.trim()==='Finish & Review'&&!b.disabled);if(!b)return null;const r=b.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2;return r.left>=0&&r.right<=innerWidth&&y>=0&&y<innerHeight&&b.contains(document.elementFromPoint(x,y))?{x,y}:null;"),'Reachable finish confirmation');
    await cdp('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[point]});
    await cdp('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  }else await wait(()=>execute("const b=[...document.querySelectorAll('dialog[open] button')].find(b=>b.textContent.trim()==='Finish & Review'&&!b.disabled);if(!b)return false;b.click();return true;"),'Confirm finish');
  await visible('Study results saved.');await visible('100% graded accuracy');
  await assertMobileLayout('Practice results');
  check(!await contains('P06_UNTRUSTED_OUTER_HOST'),'Untrusted outer HTML was executed.');
  if(releaseCandidate){await click('Back to Library');await visible('Study Sets Library');await openSessionFixture();}
  await sessionSnapshot(s=>s.sessions===count&&s.attempts===count*2&&s.correct===count);
  if(!releaseCandidate){await click('Back to Library');await visible('Configure restart session');}
  console.log('PASS: offline account restart '+mod.name+' uses real library queue, both answers, trusted '+mode+' grading, replacement and durable history.');
}

try{
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(4175,'127.0.0.1',resolve);});
  chromeDriver=spawn('chromedriver',['--port=9516','--allowed-ips=127.0.0.1'],{stdio:['ignore','inherit','inherit']});
  await wait(async()=>{const r=await fetch(driver+'/status',{signal:AbortSignal.timeout(2000)});return r.ok&&(await r.json()).value.ready;},'ChromeDriver');
  // A separate, never-authenticated profile can cache the public shell but
  // must never receive the account workspace or fixture data. Keep it intact
  // for the offline restart after stopping the server.
  await open(signedOutProfile);await navigate();await visible('Sign in to StudyVerse');
  await wait(cacheReady,'Signed-out public shell cached',120000);
  check(authCalls===0&&billingCalls===0,'Signed-out shell unexpectedly acquired account verification.');
  check(!await contains('Local Offline Workspace')&&!await contains('Welcome to Your Offline Study Studio'),'Signed-out profile received a workspace.');
  await close();
  await open();await navigate();await visible('Sign in to StudyVerse');
  await fill('email',user.email);await fill('password','fixture-only-password');await click('Sign in');
  await visible('Welcome to Your Offline Study Studio');
  check(authCalls===1&&billingCalls>0,'Synthetic online login/membership not verified.');
  await wait(cacheReady,'Production service worker complete cache',120000);
  const keys=await asyncExecute("const done=arguments[arguments.length-1];(async()=>{const keys=[];for(const name of await caches.keys())for(const r of await (await caches.open(name)).keys())keys.push(new URL(r.url).pathname);done(keys);})().catch(e=>done({error:String(e)}));");
  check(Array.isArray(keys)&&engines.every(p=>keys.includes(p))&&keys.includes(fixturePath)&&!keys.some(p=>/^\/(?:api|auth|v1)(?:\/|$)/.test(p)),'Production cache missing engine/WASM/fixture or contains account API.');
  await click('Create Study Set');await visible('Untitled Study Set');
  await click('Dashboard');await visible('Untitled Study Set');
  if(performanceOnly){
    if(gamePerformance)await runMatchedGamePerformance();else await runMatchedRoutePerformance();
  }else{
  await click('Games & IDE');
  for(const project of projects)await saveStarter(project);
  const seededSessions=await seedSessionProjects();
  const seededAdventures=await seedAdventureProjects();
  // One closed-gate run covers this isolated additional workload; do not add
  // it to the public Adventure performance or eight-framework matrices.
  const seededMixed=!releaseCandidate?await seedMixedAssetRestart():null;
  let seededPublicMixed=null;
  await close();
  // The Session-only variant additionally exercises the real public workspace
  // in a separate Chrome profile; no changes to canonical benchmark records.
  if(releaseCandidate&&!adventureCandidate){
    await open(publicMixedProfile);await navigate();await visible('Sign in to StudyVerse');
    await fill('email',user.email);await fill('password','fixture-only-password');await click('Sign in');
    await visible('Welcome to Your Offline Study Studio');await wait(cacheReady,'Public mixed profile precache',120000);
    seededPublicMixed=await seedMixedAssetRestart(true);
    await close();
  }
  // Stop every HTTP response at this origin, not just a mocked fetch function.
  await new Promise(resolve=>{server.close(resolve);server.closeAllConnections();});
  await open();await cdp('Network.enable');await cdp('Network.emulateNetworkConditions',{offline:true,latency:0,downloadThroughput:0,uploadThroughput:0});
  await navigate();await visible('Local Offline Workspace');await visible('Untitled Study Set');await visible('Offline Mode — Running from cached app & local SQLite');
  check(await execute('return !navigator.onLine&&Boolean(navigator.serviceWorker.controller)'), 'Restart is not offline and worker-controlled.');
  check(await cacheReady(),'Restarted worker did not verify cache.');
  const actual=await asyncExecute("const done=arguments[arguments.length-1],paths=arguments[0];Promise.all(paths.map(async p=>{const r=await fetch(p);if(!r.ok)throw Error(p);const bytes=await r.arrayBuffer();return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),n=>n.toString(16).padStart(2,'0')).join('');})).then(done,e=>done({error:String(e)}));",[engines]);
  const expected=await Promise.all(engines.map(async p=>createHash('sha256').update(await readFile(resolve(dist,'.'+p))).digest('hex')));
  check(JSON.stringify(actual)===JSON.stringify(expected),'Offline cached engine or WASM byte mismatch: '+JSON.stringify(actual));
  console.log('PASS: built production PWA, synthetic online membership login, complete precache, saved SQLite study set, full Chrome restart with same profile and HTTP server stopped, offline account gate and exact engine/WASM cache bytes.');
  await click('Games & IDE');
  for(const project of projects){
    console.log('Reopening offline restart fixture: '+project.label);
    await cardInstalled(project);
    await cardAction(project,'Edit in IDE');
    await visible('Local PNG textures (1/4)');
    await inspectStage(project);
    await verifyStandardIdeOrientation(project);
    await click('Installed Modules');
    console.log('PASS: built PWA offline restart reopens '+project.label+' saved installed source, exact local PNG and actual WebGL 2 Live Test canvas/study controls.');
    project.downloadPath=await downloadStandalone(project);
  }
  // Closed-gate rollback fixture hides Session; the committed public build exposes it.
  check(Boolean(await contains('Study Session Games'))===releaseCandidate,'Unexpected public session category visibility.');
  check(Boolean(await contains('Study Adventure / RPG'))===adventureCandidate,'Unexpected public Adventure category visibility.');
  await openSessionFixture();
  check(await execute('return !navigator.onLine&&Boolean(navigator.serviceWorker.controller)'), 'Fixture did not reopen from service worker offline.');
  const reopened=await sessionSnapshot();
  check(JSON.stringify(reopened)===JSON.stringify(seededSessions),'Saved source, compiled records or real library queue changed on restart.');
  console.log('PASS: exact saved metadata, source, compiled artifact and mixed library item digests after first offline Chrome restart.');
  check(JSON.stringify(await adventureSnapshot())===JSON.stringify(seededAdventures),'Adventure worlds changed after first offline restart');
  const finishedMixed=seededMixed?await verifyMixedAssetRestart(seededMixed):null;
  if(finishedMixed){await navigate();await openSessionFixture();check(JSON.stringify(await sessionSnapshot())===JSON.stringify(reopened),'Mixed fixture contaminated canonical history');}
  if(adventureCandidate){
    await capturePublicPlatformBaseline();
    await openSessionFixture();
    check(JSON.stringify(await sessionSnapshot())===JSON.stringify(reopened),'P07A Standard baseline unexpectedly changed official history or saved session projects');
    check(JSON.stringify(await adventureSnapshot())===JSON.stringify(seededAdventures),'P07A platform baseline unexpectedly changed Adventure worlds');
  }
  if(releaseCandidate)await inspectPublicSessionLibrary(reopened.modules);
  for(let i=0;i<reopened.modules.length;i++){
    const mod=reopened.modules[i];
    // Preserve eight completions / sixteen attempts. The Adventure candidate
    // exercises all four Session frameworks; the rollback variant keeps its
    // original two Vanilla mobile launches.
    const size=releaseCandidate&&(adventureCandidate||mod.framework==='vanilla')?(mod.compiled?[390,844]:[844,390]):null;
    if(size)await emulateMobile(...size);
    try{
      await verifyRestartSession(mod,i+1);
      if(size)console.log('PASS: release-candidate '+size.join('x')+' emulated mobile public navigation, reachable touch controls, setup footer, Practice finish/cancel/focus and results; '+mod.name);
    }finally{if(size)await restoreDesktop();}
  }
  const finished=await sessionSnapshot(s=>s.sessions===8&&s.attempts===16&&s.correct===8);
  await close();await open();await cdp('Network.enable');await cdp('Network.emulateNetworkConditions',{offline:true,latency:0,downloadThroughput:0,uploadThroughput:0});
  await navigate();await visible('Local Offline Workspace');await openSessionFixture();
  check(JSON.stringify(await sessionSnapshot())===JSON.stringify(finished),'Session results or project identity changed on second offline restart.');
  console.log('PASS: eight saved source/compiled session projects, exact metadata/source/artifact digests and 16 attempts survive full production offline account restarts with the HTTP server stopped.');
  if(finishedMixed){await openMixedAssetFixture();check(JSON.stringify(await mixedAssetSnapshot())===JSON.stringify(finishedMixed),'Mixed assets or durable attempts changed on second offline restart');console.log('PASS: mixed PNG/GLB source and v3 compiled asset digests and two trusted attempts survive second offline Chrome restart with server stopped.');await navigate();await openSessionFixture();}
  if(releaseCandidate)console.log('PASS: release-candidate eight sessions launched through actual public navigation and Practice Setup, not the fixture launch override.');
  if(adventureCandidate)await inspectPublicAdventureLibrary(seededAdventures);
  for(const mod of seededAdventures){
    const size=adventureCandidate?(mod.compiled?[390,844]:[844,390]):null;
    if(size)await emulateMobile(...size);
    try{await verifyAdventureRestart(mod);if(size)console.log('PASS: Adventure candidate '+size.join('x')+' emulated mobile setup, study/reward controls and Save & Exit.');}
    finally{if(size)await restoreDesktop();}
  }
  if(adventureCandidate){
    const expected=['session','adventure'].flatMap(category=>p07aLiveFrameworks.flatMap(framework=>['source','compiled'].map(format=>category+'-'+framework+'-'+format))).sort();
    check(JSON.stringify([...p07aLiveMatrix.keys()].sort())===JSON.stringify(expected),'Incomplete persistent live framework matrix');
    const matrix=[...p07aLiveMatrix.values()];
    check(matrix.reduce((n,row)=>n+row.sampleCount,0)===192,'Unexpected persistent live sample count');
    console.log('P07A LIVE FRAMEWORK MATRIX '+JSON.stringify(matrix));
    await writeFile(resolve(orientationBaselineDir,'persistent-live-framework-matrix.json'),JSON.stringify({scope:'Synthetic offline Chrome; trusted viewport, iframe identity and menu only, not physical or arbitrary guest rendering acceptance',cases:matrix},null,2)+'\n');
  }
  await openSessionFixture();
  const completedAdventures=await adventureSnapshot(s=>s.length===8&&s.every(m=>m.steps===3&&m.stars===2&&m.receipts===1&&m.acknowledged===1&&m.revision===4));
  const completedHistory=await sessionSnapshot(s=>s.sessions===16&&s.attempts===24&&s.correct===16);
  await close();await open();await cdp('Network.enable');await cdp('Network.emulateNetworkConditions',{offline:true,latency:0,downloadThroughput:0,uploadThroughput:0});
  await navigate();await visible('Local Offline Workspace');await openSessionFixture();
  const reopenedAdventures=await adventureSnapshot();
  if(JSON.stringify(reopenedAdventures)!==JSON.stringify(completedAdventures)){
    const changes=completedAdventures.map(before=>{const after=reopenedAdventures.find(m=>m.id===before.id);return {name:before.name,beforeRevision:before.revision,afterRevision:after?.revision,changed:Object.keys(before).filter(k=>before[k]!==after?.[k])};}).filter(x=>x.changed.length);
    throw Error('Adventure save/receipt digests changed on third offline restart: '+JSON.stringify(changes));
  }
  check(JSON.stringify(await sessionSnapshot())===JSON.stringify(completedHistory),'Official study history changed on third offline restart');
  for(const mod of completedAdventures){await openAdventure(mod,mod.compiled?'review_at_end':'after_answering');await adventureGuest(null,3);await adventureGameAction('Exit');await click('Exit Without Saving');if(adventureCandidate)await cardInstalled(mod);else await visible('Configure '+mod.name);await openSessionFixture();await adventureSnapshot(s=>s.length===8);}
  check(JSON.stringify(await adventureSnapshot())===JSON.stringify(completedAdventures),'Reopening Adventure worlds changed durable progress or replayed rewards');
  console.log('PASS: eight Adventure source/compiled saved worlds, eight receipts and exact combined study history survive three offline Chrome restarts with HTTP server stopped.');
  if(adventureCandidate)console.log('PASS: Adventure candidate all eight worlds launched through real public library Continue and real launch/play views, not the isolated fixture override.');
  if(adventureCandidate){
    await verifyBackupReviewOrientation();
    await openSessionFixture();
    check(JSON.stringify(await adventureSnapshot())===JSON.stringify(completedAdventures),'Backup review/cancel modified durable worlds or receipts');
    check(JSON.stringify(await sessionSnapshot())===JSON.stringify(completedHistory),'Backup review/cancel modified official study history or projects');
  }
  if(adventureCandidate){
    await openPublicAdventureLibrary();
    const files=[];
    for(const mod of completedAdventures)files.push({mod,path:await downloadAdventure(mod)});
    for(const {mod,path} of files)await verifyAdventureFile(mod,path);
    assertFrameworkCoverage(p07aIdeMatrix,['session','adventure'],['source'],3,'Persistent IDE');
    assertFrameworkCoverage(p07aAdventureFileMatrix,['adventure'],['source','compiled'],12,'Adventure standalone');
    const matrix={ide:[...p07aIdeMatrix.values()].map(({category,framework,format,samples,native,exactPortraitPreset,dockedSameFrame})=>({category,framework,format,sampleCount:samples.length,native,exactPortraitPreset,dockedSameFrame})),adventureFiles:[...p07aAdventureFileMatrix.values()].map(({category,framework,format,samples,native,sizes})=>({category,framework,format,sampleCount:samples.length,native,sizes}))};
    console.log('P07A IDE AND ADVENTURE FILE MATRIX '+JSON.stringify(matrix));
    await writeFile(resolve(orientationBaselineDir,'ide-adventure-file-matrix.json'),JSON.stringify({scope:'Synthetic offline Chrome; preview and standalone host geometry, not arbitrary guest or physical-device acceptance',...matrix},null,2)+'\n');
    await openSessionFixture();
    check(JSON.stringify(await adventureSnapshot())===JSON.stringify(completedAdventures),'Standalone sample gameplay modified account world or receipts');
    check(JSON.stringify(await sessionSnapshot())===JSON.stringify(completedHistory),'Standalone sample gameplay modified account study history');
  }
  if(adventureCandidate){
    // Append separately measured Standard completions after all existing
    // canonical and standalone no-write assertions. Never relax their counts.
    check(completedHistory.orientationHistory.sessions.length===0&&completedHistory.orientationHistory.attempts.length===0,'Orientation history already present before final grading');
    await navigate();await visible('Local Offline Workspace');await emulateMobile(390,844);
    try{
      for(const layout of ['one_at_a_time','paper_mode'])for(const mode of ['review_at_end','after_answering'])await verifySevenItemOrientation(layout,mode,true);
    }finally{await restoreDesktop();}
    await openSessionFixture();
    const finalHistory=await sessionSnapshot(s=>s.sessions===20&&s.attempts===52);
    const {orientationHistory:graded,sessions,attempts,...unchanged}=finalHistory;
    const {orientationHistory:empty,sessions:priorSessions,attempts:priorAttempts,...canonical}=completedHistory;
    check(sessions-priorSessions===4&&attempts-priorAttempts===28&&JSON.stringify(unchanged)===JSON.stringify(canonical),'Final grading modified canonical history or projects');
    check(graded.sessions.length===4&&graded.attempts.length===28,'Expected four separate seven-item durable results');
    const expected={flashcard:[1,1,1,0],multiple_choice:[1,0,1,0],multiple_select:[0,0,.5,1],fill_blank:[1,0,1,0],matching:[1,0,1,0],ordering:[1,0,1,0],short_answer:[0,0,0,1]};
    for(const [id,total,completed,correct,average] of graded.sessions){
      check(total===7&&completed===7&&correct===4&&average===.75,'Incorrect durable summary for '+id);
      const rows=graded.attempts.filter(a=>a[1]===id);
      check(rows.length===7&&new Set(rows.map(a=>a[2])).size===7&&new Set(rows.map(a=>a[3])).size===7,'Missing or duplicate durable item attempt');
      for(const a of rows)check(Object.hasOwn(expected,a[3])&&JSON.stringify(a.slice(4,8))===JSON.stringify(expected[a[3]])&&Object.keys(JSON.parse(a[8])).length>0,'Unexpected durable grade or missing response for '+a[3]);
    }
    check(JSON.stringify(await adventureSnapshot())===JSON.stringify(completedAdventures),'Standard grading modified Adventure saves or receipts');
    await close();await open();await cdp('Network.enable');await cdp('Network.emulateNetworkConditions',{offline:true,latency:0,downloadThroughput:0,uploadThroughput:0});
    await navigate();await visible('Local Offline Workspace');await openSessionFixture();
    check(JSON.stringify(await sessionSnapshot())===JSON.stringify(finalHistory),'Final Standard grades changed or duplicated on offline restart');
    check(JSON.stringify(await adventureSnapshot())===JSON.stringify(completedAdventures),'Final Standard restart modified worlds or receipts');
    console.log('PASS: four timed Standard layout/check-mode completions, 28 exact graded attempts, 75% accuracy, unchanged canonical history/worlds, exact fourth offline restart.');

    // Two actual one-minute timeouts, one per checking mode and layout.
    // Keep all previous canonical and four manual-completion assertions.
    await navigate();await visible('Local Offline Workspace');await emulateMobile(390,844);
    try{
      await verifySevenItemOrientation('one_at_a_time','review_at_end',true,true);
      await verifySevenItemOrientation('paper_mode','after_answering',true,true);
    }finally{await restoreDesktop();}
    await openSessionFixture();
    const expiredHistory=await sessionSnapshot(s=>s.sessions===22&&s.attempts===62);
    const {orientationHistory:withExpiry,sessions:expiredSessions,attempts:expiredAttempts,...stable}=expiredHistory;
    check(expiredSessions===sessions+2&&expiredAttempts===attempts+10&&JSON.stringify(stable)===JSON.stringify(unchanged),'Timeout modified canonical history or projects');
    const previousSessionIds=new Set(graded.sessions.map(r=>r[0])),previousAttemptIds=new Set(graded.attempts.map(r=>r[0]));
    check(JSON.stringify(withExpiry.sessions.filter(r=>previousSessionIds.has(r[0])))===JSON.stringify(graded.sessions)&&JSON.stringify(withExpiry.attempts.filter(r=>previousAttemptIds.has(r[0])))===JSON.stringify(graded.attempts),'Timeout modified previous manual results');
    const addedSessions=withExpiry.sessions.filter(r=>!previousSessionIds.has(r[0]));
    const addedAttempts=withExpiry.attempts.filter(r=>!previousAttemptIds.has(r[0]));
    check(addedSessions.length===2&&addedAttempts.length===10,'Timeout duplicate or missing writes');
    const answered={flashcard:{kind:'flashcard',reviewed:true},multiple_choice:{kind:'single_choice',choiceId:'b'},multiple_select:{kind:'multiple_select',choiceIds:['a']}};
    for(const expectedTotal of [7,3]){
      const matches=addedSessions.filter(r=>r[1]===expectedTotal);
      check(matches.length===1,'Expected one timeout session with '+expectedTotal+' attempts');
      const [id,total,completed,correct,average]=matches[0];
      check(total===expectedTotal&&completed===expectedTotal&&correct===1&&average===(expectedTotal===7?.25:.75),'Incorrect timeout durable summary');
      const rows=addedAttempts.filter(a=>a[1]===id);
      check(rows.length===expectedTotal&&new Set(rows.map(a=>a[2])).size===expectedTotal&&new Set(rows.map(a=>a[3])).size===expectedTotal,'Duplicate or missing timeout attempt');
      for(const a of rows){
        const type=a[3],hasAnswer=Object.hasOwn(answered,type);
        check(hasAnswer||expectedTotal===7,'After-answering timeout recorded untouched question');
        check(JSON.stringify(a.slice(4,8))===JSON.stringify(hasAnswer?expected[type]:[0,0,0,1]),'Wrong timeout grade for '+type);
        check(JSON.stringify(JSON.parse(a[8]))===JSON.stringify(hasAnswer?answered[type]:{}),'Timeout lost or invented response for '+type);
      }
      for(const type of Object.keys(answered))check(rows.some(a=>a[3]===type),'Timeout missing answered item '+type);
    }
    check(JSON.stringify(await adventureSnapshot())===JSON.stringify(completedAdventures),'Timeout modified Adventure worlds or receipts');
    await close();await open();await cdp('Network.enable');await cdp('Network.emulateNetworkConditions',{offline:true,latency:0,downloadThroughput:0,uploadThroughput:0});
    await navigate();await visible('Local Offline Workspace');await openSessionFixture();
    check(JSON.stringify(await sessionSnapshot())===JSON.stringify(expiredHistory),'Timeout history changed or duplicated on offline restart');
    check(JSON.stringify(await adventureSnapshot())===JSON.stringify(completedAdventures),'Timeout restart modified worlds or receipts');
    console.log('PASS: two real one-minute Standard timeouts, exact 7/3 mode-specific attempts, partial draft retained, unchanged canonical/manual history and worlds, exact fifth offline restart.');
  }
  for(const project of projects)await verifyStandalone(project,project.downloadPath);
  if(adventureCandidate){
    const expected=['live-session-vanilla-source','live-adventure-vanilla-source',...projects.flatMap(p=>['standard-ide-'+p.label,'standard-file-'+p.label]),...['session','adventure'].flatMap(c=>p07aLiveFrameworks.map(f=>'ide-'+c+'-'+f+'-source')),...p07aLiveFrameworks.flatMap(f=>['source','compiled'].map(m=>'file-adventure-'+f+'-'+m))].sort();
    const cases=[...p07aFullscreenFallbacks.values()];
    check(expected.length===22&&JSON.stringify([...p07aFullscreenFallbacks.keys()].sort())===JSON.stringify(expected)&&cases.every(c=>c.trials.length===2),'Incomplete synthetic fullscreen fallback matrix');
    await writeFile(resolve(orientationBaselineDir,'fullscreen-fallback-matrix.json'),JSON.stringify({scope:'Synthetic missing requestFullscreen method and rejected requests in supported Chrome; not actual unsupported browser acceptance',cases},null,2)+'\n');
    console.log('PASS: 22 trusted fullscreen hosts, 44 synthetic missing/rejected requests, same stages and restored methods; existing native and gameplay checks retained.');
    const disabledExpected=[...['session','adventure'].flatMap(c=>p07aLiveFrameworks.map(f=>'live-'+c+'-'+f+'-compiled')),...p07aLiveFrameworks.flatMap(f=>['source','compiled'].map(m=>'file-adventure-'+f+'-'+m)),...projects.map(p=>'standard-file-'+p.label)].sort();
    const disabledCases=[...p07aDisabledCapability.values()];
    check(disabledExpected.length===18&&JSON.stringify([...p07aDisabledCapability.keys()].sort())===JSON.stringify(disabledExpected)&&disabledCases.every(c=>c.samples.length===2),'Incomplete native-disabled capability matrix');
    await writeFile(resolve(orientationBaselineDir,'native-disabled-matrix.json'),JSON.stringify({scope:'Synthetic Chrome document.fullscreenEnabled=false, not actual unsupported-browser or physical-device acceptance',cases:disabledCases},null,2)+'\n');
    console.log('PASS: 18 native-disabled live/file cases, 36 orientation observations, hidden native control, reachable trusted menu and Resume, preserved stage and restored capability.');
    const disabledIdeExpected=[...projects.map(p=>'standard-ide-'+p.label),...['session','adventure'].flatMap(c=>p07aLiveFrameworks.map(f=>'ide-'+c+'-'+f+'-source'))].sort();
    const disabledIdeCases=[...p07aDisabledIdeMatrix.values()];
    check(disabledIdeExpected.length===10&&JSON.stringify([...p07aDisabledIdeMatrix.keys()].sort())===JSON.stringify(disabledIdeExpected)&&disabledIdeCases.every(c=>c.samples.length===3&&c.restoredNative&&c.dockedSameFrame),'Incomplete native-disabled IDE matrix');
    await writeFile(resolve(orientationBaselineDir,'native-disabled-ide-matrix.json'),JSON.stringify({scope:'Synthetic Chrome capability false during IDE expansion; not actual unsupported browser acceptance',cases:disabledIdeCases},null,2)+'\n');
    console.log('PASS: 10 native-disabled IDE cases, 30 orientation observations, reachable expanded controls, stable opaque frames, dock and restored native capability.');
    const keyboardExpected=['navigation-drawer','session-menu','adventure-menu','session-finish-compiled','session-finish-source','backup-review'].sort();
    const keyboardCases=[...p07aKeyboardMatrix.values()];
    check(JSON.stringify([...p07aKeyboardMatrix.keys()].sort())===JSON.stringify(keyboardExpected)&&keyboardCases.reduce((n,c)=>n+c.samples.length,0)===9,'Incomplete keyboard verification matrix');
    await writeFile(resolve(orientationBaselineDir,'keyboard-modal-matrix.json'),JSON.stringify({scope:'Trusted synthetic Chrome keyboard activation and adjacent focus traversal, not comprehensive assistive technology acceptance',cases:keyboardCases},null,2)+'\n');
    console.log('PASS: six keyboard dialog/menu cases, nine observations, trusted Enter/Tab/Shift+Tab/Escape, modal focus, opener restoration for menus and retained game stages.');
    check(JSON.stringify([...p07aAccessibilityMatrix.keys()].sort())===JSON.stringify(keyboardExpected)&&[...p07aAccessibilityMatrix.values()].reduce((n,rows)=>n+rows.length,0)===9,'Incomplete computed accessibility dialog matrix');
    await writeFile(resolve(orientationBaselineDir,'accessibility-dialog-matrix.json'),JSON.stringify({scope:'Computed Chrome accessibility tree roles/names/modal/description; not real screen-reader or WCAG acceptance',cases:[...p07aAccessibilityMatrix].map(([key,samples])=>({key,samples}))},null,2)+'\n');
    console.log('PASS: six computed accessibility dialog cases, nine observations, modal roles and names, close/confirm button names and linked confirmation descriptions.');
    const appearanceKeys=p07aAppearanceSamples.map(s=>[s.theme,s.reduced,s.osReduced,s.viewport.width,s.viewport.height].join(':'));
    check(appearanceKeys.length===12&&new Set(appearanceKeys).size===12,'Incomplete appearance matrix');
    await writeFile(resolve(orientationBaselineDir,'appearance-matrix.json'),JSON.stringify({scope:'Synthetic Settings theme and reduced-motion controls, computed CSS durations and touch hit testing; not contrast, full zoom, or arbitrary guest animation acceptance',samples:p07aAppearanceSamples},null,2)+'\n');
    console.log('PASS: 12 appearance observations, two themes, user and OS reduced motion, portrait and short landscape, original preferences restored.');
    const zoomCases=[...p07aZoomMatrix.values()];
    check(JSON.stringify([...p07aZoomMatrix.keys()].sort())===JSON.stringify(['dashboard','library','settings'])&&zoomCases.every(c=>c.samples.map(s=>s.phase).join(',')==='normal,pinch-200,pinch-reset,narrow-reflow'),'Incomplete zoom/reflow matrix');
    await writeFile(resolve(orientationBaselineDir,'zoom-reflow-matrix.json'),JSON.stringify({scope:'Synthetic Chrome page-scale magnification and 320 CSS px reflow; not actual desktop browser zoom, panning, text resizing or WCAG acceptance',cases:zoomCases},null,2)+'\n');
    console.log('PASS: three zoom/reflow cases, 12 observations, actual page-scale 200% and reset, narrow CSS reflow, stable route and reachable navigation at normal/reset/reflow.');
    const textCases=[...p07aTextResizeMatrix.values()];
    check(JSON.stringify([...p07aTextResizeMatrix.keys()].sort())===JSON.stringify(['dashboard','library','settings'])&&textCases.every(c=>c.samples.map(s=>s.phase).join(',')==='normal,text-200,reset,normal,text-200,reset'),'Incomplete text resize matrix');
    await writeFile(resolve(orientationBaselineDir,'text-resize-matrix.json'),JSON.stringify({scope:'Synthetic 200% root font size (including rem spacing), not native desktop zoom or complete WCAG acceptance',cases:textCases},null,2)+'\n');
    console.log('PASS: three root text-resize cases, 18 observations, two orientations, doubled heading text, horizontal bounds, navigation hit and original size restoration.');
  }
  if(seededPublicMixed){
    await close();await open(publicMixedProfile);await cdp('Network.enable');await cdp('Network.emulateNetworkConditions',{offline:true,latency:0,downloadThroughput:0,uploadThroughput:0});
    await navigate();await visible('Local Offline Workspace');
    const finishedPublicMixed=await verifyMixedAssetRestart(seededPublicMixed,true);
    await close();await open(publicMixedProfile);await cdp('Network.enable');await cdp('Network.emulateNetworkConditions',{offline:true,latency:0,downloadThroughput:0,uploadThroughput:0});
    await navigate();await visible('Local Offline Workspace');await openMixedAssetFixture(true);
    check(JSON.stringify(await mixedAssetSnapshot())===JSON.stringify(finishedPublicMixed),'Public mixed history or assets changed on second offline restart');
    console.log('PASS: real public mixed Session library, offline IDE, Practice Setup Completion default, source and compiled v3 Practice and exact second-restart history.');
  }
  // Test the signed-out profile with its own complete public shell and no
  // network. Do not clear the authenticated profile or inspect credentials.
  const beforeDenied={authCalls,billingCalls};
  await close();await open(signedOutProfile);
  await cdp('Network.enable');await cdp('Network.emulateNetworkConditions',{offline:true,latency:0,downloadThroughput:0,uploadThroughput:0});
  await navigate();await visible('Sign in to StudyVerse');
  await visible('Connect and sign in to prepare offline access.');
  check(await execute('return !navigator.onLine&&Boolean(navigator.serviceWorker.controller)'),'Signed-out restart was not offline and worker-controlled.');
  check(await cacheReady(),'Signed-out profile did not retain the complete public shell.');
  async function assertDenied(){
    check(await execute("return [...document.querySelectorAll('button')].some(b=>b.textContent.trim()==='Sign in'&&b.disabled&&b.getClientRects().length)&&!document.querySelector('#fixture-ready,#fixture-snapshot')&&!document.querySelector('nav[aria-label=\"Primary navigation\"]');"),'Offline sign-in is enabled or workspace mounted without verified access.');
    check(!await contains('Local Offline Workspace')&&!await contains('P06 actual library flashcard')&&!await contains('Study Session Games'),'Signed-out profile exposed account workspace data.');
  }
  await assertDenied();
  await command('POST',route()+'/url',{url:fixtureUrl});await visible('Sign in to StudyVerse');
  await visible('Connect and sign in to prepare offline access.');await assertDenied();
  if(seededMixed||seededPublicMixed){await navigate();await command('POST',route()+'/url',{url:fixtureUrl+(seededPublicMixed?'#mixed-assets-public':'#mixed-assets')});await visible('Sign in to StudyVerse');await assertDenied();check(!await execute("return !!document.querySelector('#mixed-fixture-ready,#mixed-fixture-snapshot')"),'Signed-out profile mounted mixed workspace');}
  check(authCalls===beforeDenied.authCalls&&billingCalls===beforeDenied.billingCalls,'Stopped server received unexpected account verification.');
  console.log('PASS: separate never-authenticated profile with a complete cached public shell is denied offline workspace and isolated fixture access after full Chrome restart, with sign-in disabled.');
  console.log('Scope: loopback synthetic account and software browser only, not real server entitlement or physical device; stage/canvas checks are not GPU performance or pixel benchmarks.');
  }
}catch(error){
  console.error('P05 offline restart verification failed:',error);
  if(session){
    try{
      await command('POST',route()+'/frame',{id:null});
      // Only disposable synthetic app content; never dump storage or auth values.
      const state=await execute("return {headings:[...document.querySelectorAll('h1,h2,h3')].filter(e=>e.getClientRects().length).map(e=>e.textContent.trim()).slice(0,20),buttons:[...document.querySelectorAll('button')].filter(e=>e.getClientRects().length).map(e=>({label:e.getAttribute('aria-label')||e.textContent.trim(),disabled:e.disabled})).slice(0,45),alerts:[...document.querySelectorAll('[role=alert]')].map(e=>e.textContent.trim()).slice(0,5)};");
      console.error('Synthetic fixture UI state:',JSON.stringify(state));
    }catch(diagnostic){console.error('Could not inspect fixture UI:',diagnostic.message);}
  }
  process.exitCode=1;
}
finally{
  try{await close();}catch(error){console.error(error);process.exitCode=1;}
  if(server.listening){server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
  chromeDriver?.kill();await Promise.all([profile,signedOutProfile,publicMixedProfile].map(path=>rm(path,{recursive:true,force:true,maxRetries:5,retryDelay:200})));
}
