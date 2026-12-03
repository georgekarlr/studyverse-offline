import test from 'node:test';
import assert from 'node:assert/strict';
import { validateDraftTextureSelection,DRAFT_TEXTURE_LIMITS,readDraftTexture } from './draftTextureAssets';
import type { PreparedCandidateAsset } from './assetPreflight';
import { createP05TextureFixture } from '../../../tests/browser/p05TextureFixture';
const saved=(path:string,size:number):PreparedCandidateAsset=>({descriptor:{path,mediaType:'image/png',byteLength:size,sha256:'a'.repeat(64)},bytes:new Uint8Array()});
test('draft texture selection uses explicit paths and validates before reading',()=>{
  const assets=[saved('assets/texture.png',64)];
  assert.equal(validateDraftTextureSelection('assets/texture.png',128,assets,[]),'assets/texture.png');
  for(const path of ['../texture.png','assets/Texture.png','assets/texture.jpg','assets/texture.png?x'])assert.throws(()=>validateDraftTextureSelection(path,128,assets,[]));
  assert.throws(()=>validateDraftTextureSelection('assets/texture.png',128,[],['assets/TEXTURE.png']),/conflicts/i);
});
test('temporary texture count and byte caps allow replacement, not excess assets',()=>{
  const {maxFileBytes}=DRAFT_TEXTURE_LIMITS.assets;
  const existing=[saved('a.png',maxFileBytes),saved('b.png',maxFileBytes)];
  assert.equal(validateDraftTextureSelection('a.png',maxFileBytes,existing,[]),'a.png');
  assert.throws(()=>validateDraftTextureSelection('c.png',1,existing,[]),/total/i);
  assert.throws(()=>validateDraftTextureSelection('a.png',maxFileBytes+1,[],[]),/256 KiB/i);
  assert.throws(()=>validateDraftTextureSelection('e.png',1,['a','b','c','d'].map(x=>saved(x+'.png',1)),[]),/four/i);
});
test('oversized files are rejected before allocating a read buffer',async()=>{
  let reads=0;
  await assert.rejects(()=>readDraftTexture(createP05TextureFixture(),[],'a.png',{size:DRAFT_TEXTURE_LIMITS.assets.maxFileBytes+1,arrayBuffer:async()=>{reads++;return new ArrayBuffer(0);}}),/256 KiB/i);
  assert.equal(reads,0);
});
