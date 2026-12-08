// Instrument only the pinned baseline's disposable fixture, not its app/runtime.
import {readFile,writeFile,copyFile} from 'node:fs/promises';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
const importAnchor="import {CANONICAL_SEED_FIXTURE} from '../../src/data/seedStudySet';";
const digestAnchor='itemDigest:set?await digest(set.items):null,';
const readinessAnchor='return {publicEnabled,adventureEnabled,';
export function instrumentFixture(source){
  for(const anchor of [importAnchor,digestAnchor,readinessAnchor])assert.equal(source.split(anchor).length,2,'Unexpected fixture anchor: '+anchor);
  return source.replace(importAnchor,importAnchor+"\nimport {projectWorkloadItems} from './p07aWorkloadIdentity.mjs';").replace(digestAnchor,digestAnchor+'workloadItemDigest:set?await digest(projectWorkloadItems(set.items)):null,').replace(readinessAnchor,readinessAnchor+"independentEnabled:isIntegrationTypeEnabled('independent'),");
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const baseline=process.argv[2];assert(baseline,'Expected pinned baseline checkout path');
  const target=join(baseline,'tests/browser/p06RestartFixture.tsx');
  const next=instrumentFixture(await readFile(target,'utf8'));
  await copyFile(new URL('../tests/browser/p07aWorkloadIdentity.mjs',import.meta.url),join(baseline,'tests/browser/p07aWorkloadIdentity.mjs'));
  await writeFile(target,next);
}
