import {createHash} from 'node:crypto';
import {readFileSync,readdirSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';

const root=fileURLToPath(new URL('../',import.meta.url));
const dir=resolve(root,'src/marketplace/binaryPolicy');
const manifest=JSON.parse(readFileSync(resolve(dir,'policy-lock.json'),'utf8'));
const args=process.argv.slice(2);
if(args.length!==0&&(args[0]!=='--worker'||args.length<2||args.length>3)){
 console.error('Usage: npm run verify:binary-policy -- [--worker <local checkout> [ref]]');
 process.exit(2);
}
const errors=[];
const blobHash=bytes=>createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex');
const expected=new Set(manifest.files.map(f=>f.name));
for(const name of readdirSync(dir).filter(n=>n.endsWith('.ts'))){
 if(!expected.has(name))errors.push('Unexpected local validator: '+name);
}
for(const f of manifest.files){
 try{if(blobHash(readFileSync(resolve(dir,f.name)))!==f.localBlob)errors.push('Local policy drift: '+f.name);}
 catch{errors.push('Missing local validator: '+f.name);}
 if(f.workerPath&&f.localBlob!==f.workerBlob)errors.push('Mirror lock mismatch: '+f.name);
}
if(args.length){
 const checkout=resolve(args[1]),ref=args[2]??'stage-1';
 const git=(...params)=>execFileSync('git',['-C',checkout,...params],{encoding:'utf8'}).trim();
 try{
  const resolved=git('rev-parse','--verify','--end-of-options',ref+'^{commit}');
  const sources=manifest.files.filter(f=>f.workerPath).map(f=>({path:f.workerPath,blob:f.workerBlob}));
  sources.push(manifest.extractedPrefixSource);
  for(const f of sources){
   const actual=git('rev-parse',resolved+':'+f.path);
   if(actual!==f.blob)errors.push('Worker source drift: '+f.path);
  }
  console.log('Compared Worker revision '+resolved+' against pinned source blobs '+manifest.workerRevision);
 }catch(e){errors.push('Unable to inspect Worker checkout/ref: '+e.message);}
}else console.log('Local lock check only; supply --worker to compare Worker source.');
if(errors.length){
 console.error(errors.join('\n'));
 process.exitCode=1;
}else console.log('Binary policy source lock matches ('+manifest.files.length+' local validators).');
