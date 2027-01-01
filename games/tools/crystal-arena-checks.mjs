
// Shared deterministic checks for the generated complete-object contract.
export function verifyCrystalAssets({objects,packages,pages,decodeObject,samplePalette,sampleTransfer,createArenaLayout,towerPosition,createTemple,createAssetPresentation,createCrystalPresentation,interpolateView}){
 const assert=(ok,message)=>{if(!ok)throw Error(message);},assets={};
 let variants=0,pageCount=0;
 for(const [key,pkg] of Object.entries(packages))for(const page of pkg.pages){
  const bytes=pages[page.path];assert(bytes&&bytes.byteLength===page.bytes,'Invalid required page');let offset=0;
  for(const name of page.variants){const d=objects[name];assert(d&&d.package===key&&d.path===page.path&&d.offset===offset&&!assets[name],'Invalid package range');assets[name]=decodeObject(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),d);offset+=d.bytes;variants++;}
  assert(offset===page.bytes,'Invalid package coverage');pageCount++;
 }
 assert(variants===Object.keys(objects).length,'Unowned variant');
 const gem=objects.answerCrystal,broken=pages[gem.path].slice();broken[gem.offset]=0;let rejected=false;try{decodeObject(broken.buffer,gem);}catch{rejected=true;}assert(rejected,'Corrupt geometry accepted');
 assert(sampleTransfer(assets.answerCrystal,0)[0]===0&&Math.abs(sampleTransfer(assets.answerCrystal,.5)[1]-.21)<1e-6&&sampleTransfer(assets.answerCrystal,1)[0]===1,'Invalid crystal transfer clip');
 let cases=0,maxGolems=0,maxShadow=0,samples=0;
 for(let count=2;count<=100;count++){
  const layout=createArenaLayout(count),fixed=createTemple(layout);
  const pillars=fixed.filter(c=>c.mesh.startsWith('pillar'));
  assert(fixed.length===56&&pillars.length===9,'Environment placement count');
  assert(pillars.every(c=>c.z<1e-6),'Keep the camera-facing rim clear of pillars');
  const crystals=layout.spawns.map((p,i)=>({...p,id:'answer-'+i,slot:i,owner:'world',heading:i*.1,gait:i*.21,flash:i%3===0,hitsLeft:5}));
  for(const reduced of [false,true]){
   const presenter=createAssetPresentation(),crystalPresentation=createCrystalPresentation(assets);
   const v={layout,player:{...layout.start,heading:1,gait:2,speed:5.2,skill:'dash',protected:true,respawnSerial:0,effects:Array.from({length:16},(_,i)=>({kind:['dash','blink','respawn'][i%3],x:0,z:0,life:.36,remaining:.18}))},crystals,attackTarget:{id:crystals[0].id},pulse:{combo:count%5,progress:.4,from:{x:0,z:0},to:{x:2,z:2}},hazards:{tower:towerPosition(layout),wave:{warning:count%2===0,radius:layout.waveRadius*.6},orbWarning:{left:.2},orbs:Array.from({length:8},(_,i)=>({x:i*.1,z:0,dx:0,dz:1,left:1})),effects:[{x:0,z:0,left:.2,life:.35}]},recovery:.5,elapsed:1,phase:'playing',paused:false};
   const commands=presenter.frame(v,reduced,crystalPresentation.frame(v,reduced)),golems=commands.filter(c=>c.mesh==='golem').length,shadow=commands.filter(c=>c.mesh==='shadow').length;assert(golems===count,'Wrong actor count');maxGolems=Math.max(maxGolems,golems);maxShadow=Math.max(maxShadow,shadow);
   const group={};for(const c of [...fixed,...commands]){if(c.hero||c.golem||c.mesh==='shadow'){
     assert([c.x,c.y,c.z,c.angle,c.sx,c.sy,c.sz].every(Number.isFinite),'Invalid native actor placement');
     continue;
    }
    const m=assets[c.mesh];assert(m,'Missing object variant');assert([c.x,c.y,c.z,c.angle,c.sx,c.sy,c.sz,c.glow,...c.color].every(Number.isFinite),'Invalid object placement');const out=new Float32Array(m.slots*32);samplePalette(m,c,out,0);assert(out.every(Number.isFinite),'Invalid sampled palette');group[c.mesh]=(group[c.mesh]||0)+1;samples++;}
   for(const [name,n] of Object.entries(group))assert(n<=(/^(golem|answerCrystal|shadow|transfer)/.test(name)?128:32),'Instance capacity exceeded');
   const moved={...v,crystals:crystals.map(c=>({...c,owner:'core'})),elapsed:1.1};crystalPresentation.frame(moved,reduced);const later={...moved,elapsed:1.2},transfer=presenter.frame(later,reduced,crystalPresentation.frame(later,reduced));
   assert(transfer.filter(c=>c.mesh==='answerCrystal').length===count&&transfer.filter(c=>c.mesh==='golem').length===0,'Duplicated answer objects');assert(transfer.filter(c=>c.mesh==='transfer').length===(reduced?0:count),'Invalid transfer effect count');cases++;
  }
 }
 // Every authored animation clip, including reduced-motion and LOD variants.
 for(const a of Object.values(assets))for(const [clip,d] of Object.entries(a.clips))for(const t of [0,.25,.5,.75,1]){const out=new Float32Array(a.slots*32);samplePalette(a,{clip,time:t},out,0);assert(out.every(Number.isFinite),'Invalid clip data');samples++;}
 const a={phase:'playing',paused:false,player:{x:0,z:0,heading:0,gait:0,respawnSerial:0},crystals:[]},c={...a,player:{...a.player,x:1}},d={...c,player:{...c.player,respawnSerial:1}};assert(interpolateView(a,c,.5).player.x===.5&&interpolateView(a,d,.5)===d,'Invalid interpolation or recovery snap');
 return {logicalPackages:Object.keys(packages).length,pages:pageCount,variants,cases,samples,maxGolems,maxShadow,corruptAssetRejected:rejected};
}
