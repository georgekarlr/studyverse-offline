import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {verifyCrystalAssets} from '../tools/crystal-arena-checks.mjs';
import {OBJECTS,PACKAGES} from '../standard-study-games/crystal-arena-3d-playcanvas/src/rendering/asset-manifest.js';
import {decodeObject} from '../standard-study-games/crystal-arena-3d-playcanvas/src/rendering/composite-format.js';
import {samplePalette,sampleTransfer} from '../standard-study-games/crystal-arena-3d-playcanvas/src/rendering/animation-playback.js';
import {createArenaLayout} from '../standard-study-games/crystal-arena-3d-playcanvas/src/gameplay/arena-layout.js';
import {towerPosition} from '../standard-study-games/crystal-arena-3d-playcanvas/src/gameplay/arena-hazards.js';
import {createTemple,createAssetPresentation} from '../standard-study-games/crystal-arena-3d-playcanvas/src/rendering/asset-scene.js';
import {createCrystalPresentation} from '../standard-study-games/crystal-arena-3d-playcanvas/src/rendering/crystal-visuals.js';
import {interpolateView} from '../standard-study-games/crystal-arena-3d-playcanvas/src/rendering/presentation-clock.js';
const root=new URL('../standard-study-games/crystal-arena-3d-playcanvas/',import.meta.url);
test('packaged PlayCanvas objects support every question size',()=>{
 const pages={};
 for(const pkg of Object.values(PACKAGES)){
  for(const page of pkg.pages) pages[page.path]=Uint8Array.from(readFileSync(new URL(page.path,root)));
 }
 const result=verifyCrystalAssets({objects:OBJECTS,packages:PACKAGES,pages,decodeObject,samplePalette,sampleTransfer,createArenaLayout,towerPosition,createTemple,createAssetPresentation,createCrystalPresentation,interpolateView});
 assert.equal(result.logicalPackages,30);assert.equal(result.variants,66);assert.equal(result.cases,198);assert.equal(result.maxGolems,100);
});
