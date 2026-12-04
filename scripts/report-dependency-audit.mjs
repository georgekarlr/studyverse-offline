// Separate diagnostic CI job. Resolve a disposable npm graph using a temporary
// lockfile because npm audit requires one. Never commit/publish that lock,
// install package scripts, run audit fix, or claim this is the identical
// resolution used by another lockfile-free CI job.
import {spawnSync} from 'node:child_process';
import {existsSync,unlinkSync} from 'node:fs';

const locks=['package-lock.json','npm-shrinkwrap.json','bun.lock','bun.lockb'];
if(locks.some(name=>existsSync(name)))throw Error('Expected a clean checkout without root lockfiles.');
const run=args=>spawnSync('npm',args,{encoding:'utf8',maxBuffer:16*1024*1024,timeout:120000});
function checkResult(result,label){
  if(result.error)throw Error(label+': '+result.error.message);
  if(result.status!==0)throw Error(label+' failed with exit '+result.status);
}
function audit(omitDev){
  const result=run(['audit','--json','--package-lock=true',...(omitDev?['--omit=dev']:[])]);
  if(result.error)throw result.error;
  let report;try{report=JSON.parse(result.stdout);}catch{throw Error('npm audit did not return JSON (exit '+result.status+').');}
  if(report.error||!report.metadata?.vulnerabilities||!report.vulnerabilities||typeof report.vulnerabilities!=='object')throw Error('npm audit did not produce advisory results: '+String(report.error?.code||'unexpected report'));
  const advisories=Object.entries(report.vulnerabilities).map(([name,v])=>({name,severity:v.severity,direct:!!v.isDirect,range:v.range,
    via:(v.via||[]).map(a=>typeof a==='string'?a:{title:a.title,severity:a.severity,url:a.url,range:a.range}),
    fixAvailable:v.fixAvailable,dependencyPaths:v.nodes||[]}));
  console.log(JSON.stringify({scope:omitDev?'production-only':'all',counts:report.metadata.vulnerabilities,advisories},null,2));
  if(result.status!==0&&advisories.length===0)throw Error('npm audit failed without vulnerability evidence.');
  return report.metadata.vulnerabilities;
}
try{
  checkResult(run(['install','--package-lock-only','--package-lock=true','--include=dev','--ignore-scripts','--no-audit','--no-fund']),'Disposable dependency resolution');
  if(!existsSync('package-lock.json'))throw Error('npm did not create the temporary resolution lock.');
  const all=audit(false),production=audit(true);
  console.log('Dependency audit evidence collected. This is a separate resolution, not proof of exploitability or the exact tested dependency versions.');
  if(all.total||production.total)console.log('::warning::Dependency advisories require triage; no automatic updates were applied.');
}finally{
  if(existsSync('package-lock.json'))unlinkSync('package-lock.json');
  if(locks.some(name=>existsSync(name)))throw Error('Unexpected root lockfile after disposable audit.');
}
