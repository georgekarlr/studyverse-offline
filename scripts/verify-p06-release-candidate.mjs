// CI-only builds: public acceptance tests the committed readiness registry;
// rollback regression temporarily closes only the Session descriptor and
// restores it before starting the browser. No fixture is published.
import {readFileSync,writeFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {resolve} from 'node:path';
if(process.env.CI!=='true'||process.env.STUDYVERSE_P06_RESTART_FIXTURE!=='1'||process.env.VITE_SUPABASE_URL!=='http://127.0.0.1:4175'||process.env.VITE_STUDYVERSE_API_URL!=='http://127.0.0.1:4175'||process.env.VITE_SUPABASE_PUBLISHABLE_KEY!=='p05-disposable-public-fixture-key')throw Error('Session verification requires isolated loopback CI.');
const registry=resolve('src/engine/gameIntegrationTypes.ts');
const original=readFileSync(registry,'utf8');
const enabled="supportedTypePolicySummary: 'Supports one or more active study item types across a session.',\n    ready: true,";
const gated=enabled.replace('ready: true','ready: false');
if(original.split(enabled).length!==2)throw Error('Expected committed enabled session registry descriptor.');
const closed=process.argv.includes('--closed-gate');
try{
  if(closed)writeFileSync(registry,original.replace(enabled,gated));
  execFileSync('npm',['run','build'],{stdio:'inherit'});
}finally{
  if(closed)writeFileSync(registry,original);
}
execFileSync(process.execPath,['scripts/verify-p05-offline-restart.mjs',...(closed?[]:['--session-release-candidate'])],{stdio:'inherit'});
