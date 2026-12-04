import { spawn } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';

const origin = 'http://127.0.0.1:4174';
const page = origin + '/tests/browser/p05.html?quota=1';
const driver = 'http://127.0.0.1:9515';
const children = [];
let session;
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
async function execute(script) {
  return command('POST', '/session/' + encodeURIComponent(session) + '/execute/sync', {script,args:[]});
}
try {
  // Never navigate to the deployed app or use a real browser/account profile.
  start('npm', ['run','verify:p05:browser']);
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
  }, 'Browser verification report', 150000);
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
      !result.includes('PASS: controlled Chrome quota failure rejects real IndexedDB write') ||
      !result.includes('All development browser checks passed.')) {
    throw new Error('One or more required browser verification checks failed.');
  }
} catch (error) {
  console.error('P05 browser verification failed:', error);
  process.exitCode = 1;
} finally {
  if (session) {
    try { await command('DELETE','/session/' + encodeURIComponent(session)); }
    catch (error) { console.error('Browser cleanup failed:', error); process.exitCode = 1; }
  }
  for (const child of children.reverse()) child.kill();
}
