// Run from a clean, private Worker checkout. No network, registration, deployment or secret input.
import {execFileSync} from 'node:child_process';
import {readFileSync, writeFileSync} from 'node:fs';
const git=(...args)=>execFileSync('git',args,{encoding:'utf8'}).trim();
const stop=message=>{throw new Error(message)};
if(git('rev-parse','HEAD')!=='c6655f69acc3bb9c129f33175188f71571644580'||git('status','--porcelain'))
 stop('Task 07 requires a clean backend at c6655f6. Preserve local edits. If the revision changed, adapt the edits to the current production source.');
const env=name=>process.env[name]?.trim()||stop('Supply '+name);
const limit=name=>{
 const n=env(name);
 if(!/^[1-9]\d*$/.test(n)||!Number.isSafeInteger(Number(n)))stop('Invalid '+name);
 return Number(n);
};
const stage=limit('GAME_STAGING_BYTES'),uploads=limit('GAME_UPLOAD_LIMIT'),downloads=limit('GAME_DOWNLOAD_LIMIT');
if(Math.max(uploads,downloads)>2147483647)stop('Transfer count exceeds the supported range');
const pin=env('GAME_METER_SHA256');
if(!/^[0-9a-f]{64}$/.test(pin))stop('Use the reviewed game_locked_meter definition SHA256');
const dir='src/offline-game-marketplace/';
const changes=new Map();
const read=file=>changes.get(file)??readFileSync(dir+file+'.ts','utf8');
function once(file,anchor,next){
 const parts=read(file).split(anchor);
 if(parts.length!==2)stop('Source changed in '+file+' near '+anchor.slice(0,42));
 changes.set(file,parts[0]+next+parts[1]);
}
const prepend=(file,lines)=>changes.set(file,lines+'\n'+read(file));
function region(file,start,end,body){
 const src=read(file),a=src.indexOf(start),b=src.indexOf(end,a+start.length);
 if(a<0||b<0)stop('Missing section in '+file);
 once(file,src.slice(a,b),body);
}
const tx='transactions';
prepend(tx,`import {withMeteredGameWrite} from './quota.ts';

async function bindGameOwner(db:Client,owner:string){
 await checkedGameDatabaseStep(()=>db.query("SELECT set_config('studyverse.game_owner',$1,true)",[owner]));
}
export function scopedGameRead<T>(db:Client,identity:Identity|null,read:()=>Promise<T>){
 const owner=authenticatedAccount(identity);
 return withGameTransaction(db,async()=>{await bindGameOwner(db,owner);return read();});
}
async function sampleGameMeter(db:Client,owner:string){
 const r=await db.query('SELECT actual::text,reserved::text,capacity::text,ceiling_bytes::text FROM studyverse_private.game_locked_meter($1::uuid)',[owner]);
 const value=(key:string):bigint=>{
   const n=r.rows[0]?.[key];
   if(r.rowCount!==1||typeof n!=='string'||!/^\\d+$/.test(n))throw new Error('Incomplete game quota sample');
   return BigInt(n);
 };
 return {exposure:{actualBytes:value('actual'),safetyReserveBytes:value('reserved')},
  policy:{capacityBytes:value('capacity'),safetyReserveCeilingBytes:value('ceiling_bytes')}};
}`);
once(tx,"type OwnerTransactionMode='request'|'guard'|'maintenance';",
 "type OwnerTransactionMode='request'|'guard'|'maintenance'|'retire';");
once(tx,"if(mode!=='request'&&","if(mode!=='request'&&mode!=='retire'&&");
once(tx,"  const maintenance=mode==='maintenance';",
 "  const active=mode==='request'||mode==='retire';\n  const maintenance=mode==='maintenance';");
once(tx,"mode==='request'?',account_status'","active?',account_status'");
once(tx,"if(mode==='request')throw","if(active)throw");
once(tx,"if(mode==='request'&&profile","if(active&&profile");
once(tx,'    const profile=await checkedGameDatabaseStep(',`    await bindGameOwner(db,owner);
    await db.query('SELECT * FROM studyverse_private.game_locked_meter(NULL::uuid)');
    const profile=await checkedGameDatabaseStep(`);
once(tx,'    const value=await work(xid);',`    const value=await withMeteredGameWrite(()=>sampleGameMeter(db,owner),()=>work(xid),
      mode==='request'?'ordinary':'existing_safety_obligation');`);
region(tx,' * The future coordinated','export async function withGameOwnerTransaction',' * Lock the shared policy before the owner profile. */\n');
prepend(tx,`export function retireGameObligation<T>(db:Client,identity:Identity|null,work:(owner:string)=>Promise<T>){
 const owner=authenticatedAccount(identity);
 return withGameOwnerTransaction(db,owner,'retire',()=>work(owner));
}`);
// Only already-authorized cancellation and withdrawal use the non-growth path.
for(const [file,fn] of [['publication-writes','deleteOwnGamePublication'],['transfer-access','cancelGameTransfer']]){
 const src=read(file),a=src.indexOf('export async function '+fn+'('),b=src.indexOf('return withAccountTransaction(',a);
 if(a<0||b<0||src.slice(a,b).includes('\nexport '))stop('Missing retirement call in '+file);
 once(file,src.slice(a,b)+'return withAccountTransaction(',src.slice(a,b)+'return retireGameObligation(');
 prepend(file,"import {retireGameObligation} from './transactions.ts';");
}
// Wrap only standalone reads. The acknowledgment path already has a transaction.
for(const f of ['routes','coordinator'])prepend(f,"import {scopedGameRead} from './transactions.ts';");
for(const call of ["(suffix==='/publications'?listOwnGamePublications:listOwnedOfflineGames)(db,identity,limit,cursor)",
 'getGameTransferStatus(db,identity,id)','authorizeOwnedGameRange(db,identity,transferId,start,end)']){
 const file=call.startsWith('authorize')?'coordinator':'routes';
 const src=read(file),parts=src.split('await '+call);
 if(parts.length!==(call.startsWith('getGame')?3:2))stop('Read call sites changed');
 changes.set(file,parts.join('await scopedGameRead(db,identity,()=>'+call+')'));
}
const q='quota';
once(q,'MAX_OUTSTANDING_GAME_UPLOAD_OBJECTS=8;', 'MAX_OUTSTANDING_GAME_UPLOAD_OBJECTS='+uploads+';');
once(q,'MAX_ACTIVE_GAME_DOWNLOAD_SESSIONS=16;', 'MAX_ACTIVE_GAME_DOWNLOAD_SESSIONS='+downloads+';');
region(q,'/** Provisional source-only','export const MAX_OUTSTANDING','/** Approved concurrent obligations per account. */\n');
region(q,'/** Future shared logical','export interface GameLogicalQuotaExposure','/** Locked database usage and outstanding safety reserve. */\n');
const a='accounting';
region(a,'  return `SELECT','/** Call only for a new request',`  return 'SELECT * FROM studyverse_private.game_inventory($1::uuid,'+exclude+'::uuid)';
}

`);
once(a,'stagingCapacityBytes:safeInteger(snapshot.capacity_bytes)',
 'stagingCapacityBytes:Math.min('+stage+',safeInteger(snapshot.capacity_bytes))');
once(a,'(policy candidate)','and the approved per-account staging ceiling');
// One additional routine, pinned to its exact reviewed owner, signature and definition.
// Retain every other isolation check, including TEMPORARY and inherited PUBLIC rights.
const schedule='maintenance-schedule';
// Keep the role check aligned with the exact PostgreSQL 17 administrator grant in 03 and 09.
once(schedule,'WHERE m.roleid=r.oid) AS delegated_role',`WHERE m.roleid=r.oid
    AND NOT (m.member='postgres'::regrole AND m.grantor=10 AND m.admin_option
      AND NOT m.inherit_option AND NOT m.set_option)) AS delegated_role`);
once(schedule,'AND (p.proowner=r.oid OR has_function_privilege',`AND NOT (p.oid='studyverse_private.game_locked_meter(uuid)'::regprocedure
      AND p.proowner='postgres'::regrole AND p.prosecdef AND p.prokind='f'
      AND CASE WHEN p.oid='studyverse_private.game_locked_meter(uuid)'::regprocedure
       THEN encode(sha256(convert_to(pg_get_functiondef(p.oid),'UTF8')),'hex')='METER_PIN' ELSE false END
      AND NOT EXISTS(SELECT FROM aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) acl
        WHERE acl.grantee NOT IN (p.proowner,r.oid,'studyverse_runtime'::regrole)
        OR (acl.grantee<>p.proowner AND acl.is_grantable)))
    AND (p.proowner=r.oid OR has_function_privilege`.replace('METER_PIN',pin));
for(const [file,source] of changes)writeFileSync(dir+file+'.ts',source);
console.log('Prepared private Worker edits. No switches changed.');
