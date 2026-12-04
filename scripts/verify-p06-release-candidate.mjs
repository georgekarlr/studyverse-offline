// CI-only temporary source patch. The deployment registry remains unchanged.
// No artifact publication, runtime switch, production route bypass or secrets.
import {readFileSync,writeFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {resolve} from 'node:path';

if(process.env.CI!=='true'||process.env.STUDYVERSE_P06_RESTART_FIXTURE!=='1'||process.env.VITE_SUPABASE_URL!=='http://127.0.0.1:4175'||process.env.VITE_STUDYVERSE_API_URL!=='http://127.0.0.1:4175'||process.env.VITE_SUPABASE_PUBLISHABLE_KEY!=='p05-disposable-public-fixture-key')throw Error('Release-candidate verification requires isolated loopback CI.');
const registry=resolve('src/engine/gameIntegrationTypes.ts');
const original=readFileSync(registry,'utf8');
const gated="supportedTypePolicySummary: 'Supports one or more active study item types across a session.',\n    ready: false,";
const enabled=gated.replace('ready: false','ready: true');
if(original.split(gated).length!==2)throw Error('Expected exactly one gated session registry descriptor.');
try{
  writeFileSync(registry,original.replace(gated,enabled));
  execFileSync('npm',['run','build'],{stdio:'inherit'});
}finally{
  writeFileSync(registry,original);
}
// The candidate is now only in the built disposable artifacts. No source patch
// survives the build, and the normal CI job still validates the gated source.
execFileSync(process.execPath,['scripts/verify-p05-offline-restart.mjs','--session-release-candidate'],{stdio:'inherit'});
