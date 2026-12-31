import {writeFileSync} from 'node:fs';
import {buildSessionAssets} from './crystal-arena-session-assets-core.mjs';
import {OBJECTS} from '../study-session-games/crystal-arena-3d-playcanvas/src/rendering/asset-manifest.js';
for(const a of buildSessionAssets()){if(JSON.stringify(OBJECTS[a.name])!==JSON.stringify(a.desc))throw Error('Manifest needs regeneration');writeFileSync(new URL('../study-session-games/crystal-arena-3d-playcanvas/'+a.path,import.meta.url),new Uint8Array(a.buffer));console.log(a.name,a.buffer.byteLength);}
