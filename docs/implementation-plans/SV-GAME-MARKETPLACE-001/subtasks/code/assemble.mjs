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
const last = selected.at(-1);
const editIds = Object.keys(plan.steps).sort().filter(id => id <= last);
const splitLines = s => s.replace(/\r\n/g,'\n').split('\n');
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
function applyDiff(text, getSource, save) {
  const block=text.match(/```diff\n([\s\S]*?)\n```/);
  if (!block) throw Error('Missing change block');
  for (const section of block[1].split(/^--- a\//m).slice(1)) {
    const path=section.split('\n')[0];
    if(section.split('\n')[1]!=='+++ b/'+path) throw Error('Unexpected rename');
    const rows=splitLines(getSource(path));
    let offset=0;
    for(const hunk of section.split(/^@@ /m).slice(1)){
      const [head,...changes]=hunk.split('\n');
      if(changes.at(-1)==='') changes.pop();
      const [,line,before,,after]=head.match(/^-(\d+),(\d+) \+(\d+),(\d+) @@/);
      const from=changes.filter(x=>!x.startsWith('+')).map(x=>x.slice(1));
      const to=changes.filter(x=>!x.startsWith('-')).map(x=>x.slice(1));
      const index=Number(line)-1+offset;
      if(from.length!==Number(before)||to.length!==Number(after)||
         from.some((v,i)=>rows[index+i]!==v))
        throw Error('Source context differs in '+path+' at '+head+'. Stop and reconcile.');
      rows.splice(index,from.length,...to);
      offset+=to.length-from.length;
    }
    save(path,rows.join('\n'));
  }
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
  const changed=new Map(), sources=new Map();
  const base=p=>{
    if(!sources.has(p)) sources.set(p,get(root,sha,p));
    return sources.get(p);
  };
  const current=p=>changed.has(p)?changed.get(p):base(p);
  for(const id of editIds) {
    const task=plan.steps[id], edits=task.changes[side];
    if(!edits.length && !(side==='w'&&id==='09'&&bindingArg)) continue;
    if(side==='o'){
      for(const p of edits) changed.set(p,readFileSync(safe(here,id+'/complete/'+p+'.txt'),'utf8').replace(/\r\n/g,'\n'));
    } else {
      const doc=readFileSync(join(here,id,id+'-backend-repo.md'),'utf8').replace(/\r\n/g,'\n');
      if(id==='05'){
        const fn=doc.match(/```ts\n(export async function withMeteredGameWrite[\s\S]*?)\n```/);
        if(!fn) throw Error('Missing quota helper');
        changed.set(edits[0],current(edits[0]).trimEnd()+'\n\n'+fn[1]+'\n');
      } else {
        applyDiff(doc,current,(p,s)=>{
          if(!edits.includes(p)) throw Error('Unexpected change for '+p);
          changed.set(p,s);
        });
      }
      if(id==='09'&&bindingArg)changed.set('wrangler.jsonc',bind(current('wrangler.jsonc'),bindingArg));
    }
  }
  const references=new Set(selected.flatMap(id=>plan.steps[id][side]));
  const replacements=new Set(selected.flatMap(id=>plan.steps[id].changes[side]));
  if(side==='w'&&selected.includes('09')){
    if(bindingArg)replacements.add('wrangler.jsonc');
    else notes.push('09 configuration omitted. A dedicated approved Hyperdrive ID is required. Do not register the cron yet.');
  }
  for(const path of new Set([...references,...replacements])){
    const modify=replacements.has(path);
    if(modify&&!changed.has(path))throw Error('Missing replacement '+path);
    const bucket=modify?'changes':'reference';
    const dest=bucket+'/'+names[side]+'/'+path;
    put(output,dest,modify?changed.get(path):base(path));
    notes.push(dest);
  }
}
put(output,'CONTENTS.txt',notes.join('\n')+'\n');
console.log('Only changes/ contains proposed replacements. Read CONTENTS.txt before using any output.');
