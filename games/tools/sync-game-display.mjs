// Each game must remain importable as a single folder. The first entry in
// each group is the maintained source. CI checks the portable copies.
import {readFile,writeFile} from 'node:fs/promises';
const standard='standard-study-games/',session='study-session-games/';
const driving=['car-parking','cargo-crane','maze'].map(name=>standard+name+'-3d-playcanvas');
const crystals=[standard,session].map(folder=>folder+'crystal-arena-3d-playcanvas/src');
const [boss,duel,rush]=['boss-arena','crystal-boss-arena','breakwater-rush'].map(name=>session+name+'-3d-playcanvas/src');
const stages=[...driving,...crystals,boss];

async function sync(name,folders){
  const file=folder=>new URL('../'+folder+'/'+name,import.meta.url);
  const source=await readFile(file(folders[0]));
  for(const folder of folders.slice(1)){
    if(process.argv.includes('--check')){
      if(!source.equals(await readFile(file(folder))))throw Error('Out of sync: '+folder+'/'+name);
    }else await writeFile(file(folder),source);
  }
}

await sync('scenery-light.js',[...stages,duel]);
await sync('model-library.js',[...driving,boss]);
await sync('gpu-view.js',driving);
await sync('native-instances.js',[...driving,...crystals,duel,boss]);
await sync('contacts.js',[...crystals,duel]);
await sync('actor-tint.js',[...crystals,duel,boss]);
await sync('native-actors.js',[...crystals,duel]);
await sync('rendering/character.js',[...crystals,duel]);
await sync('rendering/commands.js',[...crystals,duel]);
await sync('rendering/visibility.js',[...crystals,duel]);
await sync('rendering/crystal-visuals.js',crystals);
await sync('audio/scene-cues.js',crystals);
await sync('startup-errors.js',driving);
await sync('graphics-quality.js',driving);
await sync('playcanvas-materials.js',driving);
await sync('playcanvas-batches.js',driving);
await sync('game-keyboard.js',[...stages,duel,rush]);
await sync('surface.js',[...stages,duel,rush]);
await sync('platform-display.js',stages);
await sync('asset-stream.js',[...driving,boss,...[...crystals,duel].map(dir=>dir+'/rendering')]);
await sync('rendering/graphics-report.js',crystals);
await sync('gameplay/golem-movement.js',crystals);
await sync('rendering/arena-backend.js',crystals);
await sync('rendering/crowd.js',crystals);
await sync('rendering/pose-work.js',crystals);
await sync('rendering/presentation-clock.js',crystals);
await sync('rendering/temple.js',[...crystals,duel]);
await sync('rendering/world-labels.js',crystals);
await sync('styles/base.css',crystals);
await sync('ui/combat-hud.js',crystals);
await sync('audio/arena-audio.js',[...crystals,duel]);
