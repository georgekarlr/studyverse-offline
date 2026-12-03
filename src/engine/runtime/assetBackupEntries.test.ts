import assert from 'node:assert/strict';
import test from 'node:test';
import { prepareCandidateAssetBytes } from './assetPreflight';
import { decodeAssetBackupEntries, encodeAssetBackupEntries } from './assetBackupEntries';

const budget = {maxFiles:2,maxFileBytes:64,maxTotalBytes:100};
function texture(value=0, length=34) {
  const bytes = new Uint8Array(length);
  bytes.set([137,80,78,71,13,10,26,10,0,0,0,13,73,72,68,82]);
  bytes[length-1]=value;
  return {path:'assets/texture.png',bytes};
}

async function sample() {
  const assets = await prepareCandidateAssetBytes([texture(5)], [], budget);
  return {assets,entries:await encodeAssetBackupEntries(assets, [], budget)};
}

test('asset backup JSON roundtrip preserves exact bytes, media type and digest', async () => {
  const {assets,entries} = await sample();
  assert.deepEqual(await decodeAssetBackupEntries(JSON.parse(JSON.stringify(entries)), [], budget), assets);
  assert.deepEqual(await decodeAssetBackupEntries([], [], budget), []);
});

test('backup export rejects bytes that no longer match stored integrity metadata', async () => {
  const {assets} = await sample();
  assets[0].bytes[33] = 9;
  await assert.rejects(()=>encodeAssetBackupEntries(assets, [], budget), /integrity mismatch/i);
});

test('backup import rejects changed content, media type and hash', async () => {
  const {entries} = await sample();
  const [entry] = entries;
  for (const patch of [
    {dataBase64:btoa(String.fromCharCode(...texture(8).bytes))},
    {mediaType:'image/jpeg'},
    {sha256:'0'.repeat(64)}
  ]) {
    await assert.rejects(()=>decodeAssetBackupEntries([{...entry,...patch}], [], budget), /integrity mismatch/i);
  }
});

test('backup import rejects malformed descriptors, unsafe paths and ambiguous base64', async () => {
  const {entries} = await sample();
  const [entry] = entries;
  for (const patch of [
    {path:'../texture.png'},
    {byteLength:0},
    {sha256:'BAD'},
    {extra:'unexpected'},
    {dataBase64:entry.dataBase64.slice(0,-1)+'!'},
    {dataBase64:entry.dataBase64.slice(0,-2)+'B='}
  ]) {
    await assert.rejects(()=>decodeAssetBackupEntries([{...entry,...patch}], [], budget));
  }
  // 34 bytes end with two padding characters; set a nonzero padding bit.
  const noncanonical = entry.dataBase64.slice(0,-3)+'B==';
  await assert.rejects(()=>decodeAssetBackupEntries([{...entry,dataBase64:noncanonical}], [], budget), /base64/i);
});

test('backup validation enforces limits and rejects collisions before returning bytes', async () => {
  const {entries} = await sample();
  const [entry] = entries;
  await assert.rejects(()=>decodeAssetBackupEntries(entries, ['assets/TEXTURE.png'], budget), /conflicting/i);
  await assert.rejects(()=>decodeAssetBackupEntries([entry,entry], [], budget), /conflicting/i);
  await assert.rejects(()=>decodeAssetBackupEntries(entries, [], {...budget,maxFileBytes:32}), /budget exceeded/i);
  await assert.rejects(()=>decodeAssetBackupEntries([entry,{...entry,path:'assets/other.png'}], [], {...budget,maxTotalBytes:65}), /budget exceeded/i);
  await assert.rejects(()=>decodeAssetBackupEntries([entry,entry], [], {...budget,maxFiles:1}), /too many/i);
});
