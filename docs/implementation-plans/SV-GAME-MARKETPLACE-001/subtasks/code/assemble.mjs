// Node 20+. Assemble complete files in a NEW directory outside both repositories.
// Reads committed blobs only. No network, installation, deployment, shell or database calls.
import { execFileSync } from 'node:child_process';
import { readFileSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, dirname, resolve, relative, isAbsolute, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const offline = resolve(here, '../../../../..');
const [step, workerArg, bindingArg] = process.argv.slice(2);
const plan = JSON.parse(readFileSync(join(here, 'sources.json'), 'utf8'));
if (!/^(0[1-9]|1[0-9]|2[0-4]|all)$/.test(step ?? ''))
  throw Error('Use one task number 01 through 24, or all. See README.md.');
const worker = workerArg && workerArg !== '-' ? resolve(workerArg) : null;
if (bindingArg && (!worker || !/^[0-9a-f]{32}$/i.test(bindingArg)))
  throw Error('Supply the authorized Worker checkout followed by the 32-hex Hyperdrive ID.');
const roots = {o:offline, w:worker};
const names = {o:'offline', w:'backend'};
const selected = Object.keys(plan.steps).sort().filter(id => step === 'all' || step === id);
function git(root, ...args) {
  return execFileSync('git',['-C',root,...args],{encoding:'utf8',maxBuffer:16*1024*1024});
}
function safe(root,path) {
  const file=resolve(root,path), rel=relative(root,file);
  if(!rel || rel==='..' || rel.startsWith('..'+sep) || rel!==path.split('/').join(sep))
    throw Error('Unsafe path '+path);
  return file;
}
function get(root,sha,path) {
  safe(root,path);
  return git(root,'show',sha+':'+path);
}
function put(root,path,body) {
  const target=safe(root,path);
  mkdirSync(dirname(target),{recursive:true,mode:0o700});
  writeFileSync(target,body,{flag:'wx',mode:0o600});
}
function bind(config,id) {
  // This pinned Wrangler file is JSON with a .jsonc extension. Preserve source formatting.
  const cfg=JSON.parse(config);
  if(cfg.name!=='studyverse-hyperdrive-worker'||!Array.isArray(cfg.hyperdrive)||
     cfg.hyperdrive.some(b=>b.id===id||b.binding==='MARKETPLACE_MAINTENANCE_HYPERDRIVE')||
     JSON.stringify(cfg.triggers.crons)!=='["*/5 * * * *"]')
    throw Error('Unrecognized binding or scheduler baseline. Do not reuse an existing connection.');
  const out=config.replace('"hyperdrive": [','"hyperdrive": [\n    '+JSON.stringify({
    binding:'MARKETPLACE_MAINTENANCE_HYPERDRIVE',id
  })+',').replace('["*/5 * * * *"]','["*/5 * * * *", "*/10 * * * *"]');
  const parsed=JSON.parse(out);
  if(parsed.hyperdrive.length!==cfg.hyperdrive.length+1||parsed.triggers.crons.length!==2)
    throw Error('Configuration merge failed');
  return out;
}
for (const root of Object.values(roots).filter(Boolean)) {
  const dir=relative(root,homedir());
  if (!dir || !(dir==='..'||dir.startsWith('..'+sep)||isAbsolute(dir)))
    throw Error('Choose a checkout below or outside the home directory.');
}
const output=mkdtempSync(join(homedir(),'studyverse-local-'+step+'-'));
console.log('Private output directory',output);
const notes=[];
for(const [side,root] of Object.entries(roots)){
  if(!root){ notes.push('Worker not supplied. Only Offline files assembled.');continue; }
  const sha=plan.baselines[side];
  git(root,'rev-parse','--verify',sha+'^{commit}');
  const paths=new Set(selected.flatMap(id=>plan.steps[id][side]));
  for(const path of paths){
    const dest='source/'+names[side]+'/'+path;
    const source=get(root,sha,path);
    put(output,dest,source);
    notes.push(dest);
    if(side==='w' && path==='wrangler.jsonc' && selected.includes('09')){
      if(bindingArg){
        const draft='configuration/backend/wrangler.jsonc';
        put(output,draft,bind(source,bindingArg));
        notes.push(draft+' (proposed binding and schedule only)');
      }else notes.push('Maintenance configuration omitted. No dedicated binding ID supplied.');
    }
  }
}
put(output,'CONTENTS.txt',notes.join('\n')+'\n');
console.log('Source snapshots exported. No repository or service changed.');
