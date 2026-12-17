// Run from the root of the checkout named in README. This edits source only.
import {readFileSync,writeFileSync} from 'node:fs';
const fail=m=>{throw new Error(m)};
const read=p=>readFileSync(p,'utf8');
const command=process.argv[2];
if(command==='binding'){
 const id=process.env.GAME_HYPERDRIVE_ID?.trim();
 const path='wrangler.jsonc',src=read(path),cfg=JSON.parse(src);
 if(!/^[a-f0-9]{32}$/i.test(id??'')||cfg.name!=='studyverse-hyperdrive-worker'||
    !cfg.hyperdrive.some(x=>x.binding==='FRESH_HYPERDRIVE')||
    cfg.hyperdrive.some(x=>x.id.toLowerCase()===id.toLowerCase()||x.binding==='MARKETPLACE_MAINTENANCE_HYPERDRIVE')||
    !cfg.triggers.crons.includes('*/5 * * * *')||cfg.triggers.crons.includes('*/10 * * * *'))
   fail('Expected a new, dedicated ID, existing fresh binding and unchanged QR schedule.');
 const edit=(source,pattern,insert)=>{
   if(source.split(pattern).length!==2)fail('Review changed Wrangler syntax');
   return source.replace(pattern,pattern+insert);
 };
 const withBinding=edit(src,'"hyperdrive": [','\n    '+JSON.stringify({binding:'MARKETPLACE_MAINTENANCE_HYPERDRIVE',id})+',');
 const result=edit(withBinding,'"crons": ["*/5 * * * *"',', "*/10 * * * *"');
 JSON.parse(result);
 writeFileSync(path,result);
}else{
 const worker='src/offline-game-marketplace/release-policy.ts',client='src/marketplace/releasePolicy.ts';
 const stages={
  'worker-recovery':[worker,{offlineGameAccountingEnabled:true,offlineGameMaintenanceEnabled:true,allowMarketplaceRequests:false}],
  'worker-open':[worker,{allowMarketplaceRequests:true}],
  'worker-pause':[worker,{allowMarketplaceRequests:false}],
  'worker-binary':[worker,{offlineGameBinaryEnabled:true}],
  'client-open':[client,{marketplaceUiEnabled:true}],
  'client-pause':[client,{marketplaceUiEnabled:false}],
  'client-binary':[client,{marketplaceBinaryPackageEnabled:true}]
 };
 if(!Object.hasOwn(stages,command))fail('Select one documented stage.');
 const [path,targets]=stages[command];
 let source=read(path);
 const pattern=key=>key==='allowMarketplaceRequests'?/(const allowMarketplaceRequests\s*:\s*boolean\s*=\s*)(true|false)(;)/g:
  new RegExp('(export function '+key+'\\(\\)\\s*:\\s*boolean\\s*\\{\\s*return\\s+)(true|false)(;)','g');
 const value=key=>{
   const matches=[...source.matchAll(pattern(key))];
   if(matches.length!==1)fail('Expected one declaration of '+key);
   return matches[0][2]==='true';
 };
 if(!command.endsWith('-pause')&&process.env.GAME_AUTHORIZED_STAGE!==command)
   fail('Set GAME_AUTHORIZED_STAGE only for the authorized release stage.');
 if(command==='worker-recovery'){
   const cfg=JSON.parse(read('wrangler.jsonc'));
   if(!cfg.hyperdrive.some(x=>x.binding==='MARKETPLACE_MAINTENANCE_HYPERDRIVE')||
      !cfg.triggers.crons.includes('*/10 * * * *')||
      !read('src/offline-game-marketplace/transactions.ts').includes('game_locked_meter'))
     fail('Missing binding, schedule or metering changes.');
 }
 if(command==='worker-open'&&(!value('offlineGameAccountingEnabled')||!value('offlineGameMaintenanceEnabled')))
   fail('Recovery and accounting must be active first.');
 for(const [key,enabled] of Object.entries(targets)){
   if(value(key)!==enabled)source=source.replace(pattern(key),(_,prefix,old,suffix)=>prefix+String(enabled)+suffix);
 }
 writeFileSync(path,source);
}
console.log('Local source updated. No deployment performed.');
