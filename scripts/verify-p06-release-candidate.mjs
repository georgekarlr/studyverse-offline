// CI-only isolated builds: Adventure verifies the committed enabled registry.
// Session-only and closed-gate rollback variants temporarily close later descriptors.
// Restore the exact original source before browser execution; never publish fixtures.
import {readFileSync,writeFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {resolve} from 'node:path';
if(process.env.CI!=='true'||process.env.STUDYVERSE_P06_RESTART_FIXTURE!=='1'||process.env.VITE_SUPABASE_URL!=='http://127.0.0.1:4175'||process.env.VITE_STUDYVERSE_API_URL!=='http://127.0.0.1:4175'||process.env.VITE_SUPABASE_PUBLISHABLE_KEY!=='p05-disposable-public-fixture-key')throw Error('Release verification requires isolated loopback CI.');
const registry=resolve('src/engine/gameIntegrationTypes.ts');
const original=readFileSync(registry,'utf8');
const closed=process.argv.includes('--closed-gate');
const adventure=process.argv.includes('--adventure-candidate');
if(closed&&adventure)throw Error('Conflicting candidate variants.');
const descriptor=(summary,ready)=>`supportedTypePolicySummary: '${summary}',\n    ready: ${ready},`;
const sessionEnabled=descriptor('Supports one or more active study item types across a session.',true);
const adventureEnabled=descriptor('Supports one or more active study item types inside adventure activities.',true);
const independentEnabled=descriptor('Requires no study item types.',true);
for(const expected of [sessionEnabled,adventureEnabled,independentEnabled]){
  if(original.split(expected).length!==2)throw Error('Unexpected committed release readiness registry.');
}
let candidate=original;
if(!adventure){
  candidate=candidate.replace(adventureEnabled,adventureEnabled.replace('ready: true','ready: false'));
  candidate=candidate.replace(independentEnabled,independentEnabled.replace('ready: true','ready: false'));
}
if(closed)candidate=candidate.replace(sessionEnabled,sessionEnabled.replace('ready: true','ready: false'));
try{
  if(candidate!==original)writeFileSync(registry,candidate);
  execFileSync('npm',['run','build'],{stdio:'inherit'});
}finally{
  if(candidate!==original)writeFileSync(registry,original);
}
execFileSync(process.execPath,['scripts/verify-p05-offline-restart.mjs',...(closed?[]:['--session-release-candidate']),...(adventure?['--adventure-release-candidate','--independent-enabled']:[])],{stdio:'inherit'});
