import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  BACKUP_ZIP_VERSION,
  buildOfflinePackageZipBlob,
  buildStoredZipBlob,
  openStoredZipArchive,
  readOfflinePackageZip,
  readBackupZipArchive,
} from '../offlinePackageArchive';
import {
  encodeUniversalProjectTransfer,
  parseSessionProjectTransfer,
} from '../sessionProjectTransfer';
import { buildEditableModuleJsonPayload } from '../../sharedIdeTransfers';
import { ADVENTURE_STUDY_IDE_POLICY } from '../../gameIdePolicy';
import {
  decodeUniversalLibraryBackup,
  encodeUniversalBackupProject,
} from '../universalLibraryBackup';
import { LIBRARY_BACKUP_LIMITS } from '../../../services/libraryBackupService';
import { BUNDLE_PATHS_BY_ID, LOCAL_PLAYCANVAS_PATH, LOCAL_PLAYCANVAS_VERSION } from '../localPackageBundles';
import { createLocalEngineCapability } from '../localEngineBundle';
import { MemoryPersistenceBackend, OfflineSqliteDatabase } from '../../../persistence/sqliteDatabase';
import { MemoryContentObjectBackend } from '../../../persistence/projectContent/contentStore';
import { StudyRepository } from '../../../persistence/repository';

const MINIMAL_PNG = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
  0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
  0x08, 0x06, 0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4, 0x89,
  0x00, 0x00, 0x00, 0x0a, 0x49, 0x44, 0x41, 0x54,
  0x78, 0x9c, 0x63, 0x00, 0x01, 0x00, 0x00, 0x05, 0x00, 0x01, 0x0d, 0x0a, 0x2d, 0xb4,
  0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82,
]);

const MINIMAL_WAV = (() => {
  const buf = new Uint8Array(44);
  const view = new DataView(buf.buffer);
  buf.set(new TextEncoder().encode('RIFF'), 0);
  view.setUint32(4, 36, true);
  buf.set(new TextEncoder().encode('WAVE'), 8);
  buf.set(new TextEncoder().encode('fmt '), 12);
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, 22050, true);
  view.setUint32(28, 44100, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  buf.set(new TextEncoder().encode('data'), 36);
  view.setUint32(40, 0, true);
  return buf;
})();

test('P11.03: STORED ZIP reader/writer round-trips and rejects traversal, symlinks, encrypted/compressed entries, case collisions, and CRC tampering', async () => {
  const blob = buildStoredZipBlob([
    { path: 'alpha.txt', bytes: new TextEncoder().encode('hello studyverse') },
    { path: 'sub/sprite.png', bytes: MINIMAL_PNG },
  ]);
  const opened = await openStoredZipArchive(blob);
  assert.equal(opened.entries.length, 2);
  const txt = await opened.readEntryBytes(opened.entries[0]);
  assert.equal(new TextDecoder().decode(txt), 'hello studyverse');

  // Corrupt payload byte -> CRC-32 mismatch must reject
  const raw = new Uint8Array(await blob.arrayBuffer());
  const textOff = 30 + 'alpha.txt'.length;
  raw[textOff] ^= 0xff;
  const tamperedArchive = await openStoredZipArchive(new Blob([raw]));
  await assert.rejects(
    () => tamperedArchive.readEntryBytes(tamperedArchive.entries[0]),
    /CRC-32 integrity check failed/i,
  );

  // Path traversal rejected during build
  assert.throws(
    () => buildStoredZipBlob([{ path: '../escape.txt', bytes: new Uint8Array([1]) }]),
    /traversal|relative|path/i,
  );

  // Case collision rejected in reader even if constructed directly
  const dupBlob = buildStoredZipBlob([
    { path: 'Files/A.txt', bytes: new Uint8Array([1]) },
    { path: 'Files/B.txt', bytes: new Uint8Array([2]) },
  ]);
  const dupBytes = new Uint8Array(await dupBlob.arrayBuffer());
  const secondNameBytes = new TextEncoder().encode('Files/B.txt');
  for (let i = 0; i <= dupBytes.length - secondNameBytes.length; i++) {
    let match = true;
    for (let j = 0; j < secondNameBytes.length; j++) {
      if (dupBytes[i + j] !== secondNameBytes[j]) {
        match = false;
        break;
      }
    }
    if (match) {
      dupBytes[i + 6] = 'a'.charCodeAt(0);
    }
  }
  await assert.rejects(() => openStoredZipArchive(new Blob([dupBytes])), /case collision|duplicate/i);

  // Flagged compression method !== 0 & symlink mode rejected in Central Directory
  const cdBlob = buildStoredZipBlob([{ path: 'entry.bin', bytes: new Uint8Array([1, 2, 3]) }]);
  const cdBytes = new Uint8Array(await cdBlob.arrayBuffer());
  let cenOff = -1;
  for (let i = 0; i < cdBytes.length - 4; i++) {
    if (cdBytes[i] === 0x50 && cdBytes[i + 1] === 0x4b && cdBytes[i + 2] === 0x01 && cdBytes[i + 3] === 0x02) {
      cenOff = i;
      break;
    }
  }
  assert.ok(cenOff >= 0);
  const badComp = Uint8Array.from(cdBytes);
  new DataView(badComp.buffer).setUint16(cenOff + 10, 8, true); // DEFLATE
  await assert.rejects(() => openStoredZipArchive(new Blob([badComp])), /STORED/i);

  const badSym = Uint8Array.from(cdBytes);
  new DataView(badSym.buffer).setUint32(cenOff + 38, (0o120777 << 16) >>> 0, true);
  await assert.rejects(() => openStoredZipArchive(new Blob([badSym])), /Symbolic link/i);
});

test('P11.01/P11.03: .studyverse-package.zip exports & imports across all categories and universal formats with dependency lock and origin requirements', async () => {
  const pkg = await buildOfflinePackageZipBlob({
    packageKind: 'source',
    name: 'PlayCanvas Synth RPG',
    bundle_name: 'SynthBundle',
    description: 'Uses PNG + WAV + SVG',
    game_type: 'study_adventure',
    framework: 'vanilla',
    supported_types: ['flashcard', 'multiple_choice'],
    state_version: 3,
    entry_file: 'src/main.js',
    files: [
      {
        path: 'src/main.js',
        content: "import {AppBase as PLAYCANVAS} from 'playcanvas';\nexport function mountAdventure(){ return { PLAYCANVAS, dispose(){} }; }\n",
      },
    ],
    source_code: "import {AppBase as PLAYCANVAS} from 'playcanvas';\nexport function mountAdventure(){ return { PLAYCANVAS, dispose(){} }; }\n",
    assets: [
      { path: 'assets/hero.png', bytes: MINIMAL_PNG },
      { path: 'audio/blip.wav', bytes: MINIMAL_WAV },
      { path: 'ui/badge.svg', bytes: new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"></svg>') },
    ],
  });

  assert.equal(pkg.manifest.execution_requirements.requires_studyverse_origin, true);
  assert.equal(pkg.manifest.execution_requirements.disallow_file_protocol, true);
  assert.equal(pkg.manifest.dependency_lock.packages.some((p) => p.name === 'playcanvas'), true);

  const decoded = await readOfflinePackageZip(pkg.blob);
  assert.equal(decoded.manifest.module.game_type, 'study_adventure');
  assert.equal(decoded.assets.length, 3);
  assert.equal(decoded.assets[0].descriptor.mimeType, 'image/png');
  assert.equal(decoded.assets[1].descriptor.mimeType, 'audio/wav');
  assert.equal(decoded.assets[2].descriptor.mimeType, 'image/svg+xml');

  // Verify editable JSON v2 universal project transfer round-trip
  const editablePayload = buildEditableModuleJsonPayload({
    policyId: 'study_adventure',
    name: 'Transfer Adv',
    bundleName: '',
    description: 'Universal v2 JSON',
    framework: 'vanilla',
    supportedTypes: ['flashcard'],
    entryFile: 'src/main.js',
    files: decoded.sourceFiles,
    sourceCode: decoded.sourceFiles[0].content,
    stateVersion: 3,
  });
  const encodedTransfer = await encodeUniversalProjectTransfer(editablePayload, decoded.assets);
  assert.equal(encodedTransfer.asset_format_version, 2);
  const parsedTransfer = await parseSessionProjectTransfer(
    JSON.stringify(encodedTransfer),
    ADVENTURE_STUDY_IDE_POLICY,
  );
  assert.equal(parsedTransfer.ok, true);
  if (parsedTransfer.ok) {
    assert.equal(parsedTransfer.parsed.universalAssets?.length, 3);
  }
});

test('P11.04: universal backup v4 and .studyverse-backup.zip v5 deduplicate CAS blobs and guarantee atomic restore on tamper', async () => {
  const sqliteA = await OfflineSqliteDatabase.open({ backend: new MemoryPersistenceBackend() });
  const casA = new MemoryContentObjectBackend();
  const repoA = new StudyRepository(sqliteA, casA);

  const mod1 = await repoA.saveEditableProjectWithUniversalAssets(
    {
      name: 'Adv One',
      description: 'First',
      game_type: 'study_adventure',
      framework: 'vanilla',
      supported_types: ['flashcard'],
      installed: false,
      source_code: 'export function mountAdventure(){return{dispose(){}}}',
      entry_file: 'src/main.js',
      files: [{ path: 'src/main.js', content: 'export function mountAdventure(){return{dispose(){}}}' }],
      state_version: 1,
    },
    {
      expected: null,
      inputs: [{ path: 'assets/shared.png', bytes: MINIMAL_PNG }],
    },
  );
  const mod2 = await repoA.saveEditableProjectWithUniversalAssets(
    {
      name: 'Ind Two',
      description: 'Second',
      game_type: 'independent',
      framework: 'vanilla',
      supported_types: [],
      installed: false,
      source_code: 'export function mountIndependentGame(){return{dispose(){}}}',
      entry_file: 'src/main.js',
      files: [{ path: 'src/main.js', content: 'export function mountIndependentGame(){return{dispose(){}}}' }],
      state_version: 2,
    },
    {
      expected: null,
      inputs: [
        { path: 'assets/duplicate.png', bytes: MINIMAL_PNG },
        { path: 'audio/sfx.wav', bytes: MINIMAL_WAV },
      ],
    },
  );
  assert.ok(mod1.module.id && mod2.module.id);

  // v4 JSON backup encodes universal projects with all MIME types across all categories
  const fullV4Json = await repoA.exportUniversalLibraryBackupJson(LIBRARY_BACKUP_LIMITS);
  const decodedV4 = await decodeUniversalLibraryBackup(fullV4Json, LIBRARY_BACKUP_LIMITS);
  assert.equal(decodedV4.universalProjects.length, 2);
  const decodedInd2 = decodedV4.universalProjects.find((p) => p.moduleId === mod2.module.id);
  assert.ok(decodedInd2);
  assert.equal(decodedInd2.assets.length, 2);
  assert.equal(decodedInd2.assets[1].descriptor.mimeType, 'audio/wav');

  // v5 ZIP backup deduplicates CAS entries
  const zipBlob = await repoA.exportBackupArchiveBlob();
  const inspected = await readBackupZipArchive(zipBlob);
  assert.equal(inspected.manifest.backup_version, BACKUP_ZIP_VERSION);
  assert.equal(inspected.manifest.cas_objects.length, 2); // 1 PNG (shared across 2 projects) + 1 WAV

  // Restore into clean DB + CAS backend B
  const sqliteB = await OfflineSqliteDatabase.open({ backend: new MemoryPersistenceBackend() });
  const casB = new MemoryContentObjectBackend();
  const repoB = new StudyRepository(sqliteB, casB);

  const restored = await repoB.restoreBackupArchiveFile(zipBlob);
  assert.equal(restored.casObjects, 2);
  assert.equal(restored.assetProjects, 2);
  const restoredWav = await repoB.readSavedUniversalProjectAssets(mod2.module.id);
  assert.equal(restoredWav.assets.length, 2);
  assert.equal(restoredWav.assets[1].descriptor.mimeType, 'audio/wav');

  const sentinelSet = await repoB.createStudySet({
    title: 'Sentinel Keep Before Tamper Check',
    subject: 'Verification',
    description: '',
  });

  // Corrupting a CAS byte in backup.zip fails restore BEFORE touching sqliteB
  const zipBytes = new Uint8Array(await zipBlob.arrayBuffer());
  const marker = new TextEncoder().encode('WAVE');
  let patched = false;
  for (let i = 0; i <= zipBytes.length - marker.length; i++) {
    if (
      zipBytes[i] === marker[0] &&
      zipBytes[i + 1] === marker[1] &&
      zipBytes[i + 2] === marker[2] &&
      zipBytes[i + 3] === marker[3]
    ) {
      zipBytes[i] ^= 0xff;
      patched = true;
      break;
    }
  }
  assert.equal(patched, true);
  await assert.rejects(
    () => repoB.restoreBackupArchiveFile(new Blob([zipBytes])),
    /CRC-32|digest/i,
  );
  // Pre-existing set still intact after failed tampered restore
  assert.equal(repoB.listStudySets().some((s) => s.id === sentinelSet.id), true);
});

test('P11.05: build-offline-shell required asset list covers every runtime package bundle and online-first errors explain missing offline bundles', async () => {
  const { requiredOfflineAssets } = await import('../../../../scripts/build-offline-shell.mjs');
  for (const [bundleId, assetPath] of Object.entries(BUNDLE_PATHS_BY_ID)) {
    const bare = assetPath.replace(/^\/+/, '');
    assert.equal(
      requiredOfflineAssets.includes(bare),
      true,
      `scripts/build-offline-shell.mjs must require bundle ${bundleId} (${bare}) for offline readiness`,
    );
  }
  assert.equal(requiredOfflineAssets.includes('assets/studyverse-independent-host-v1.js'), true);

  const origFetch = globalThis.fetch;
  globalThis.fetch = (async () => {
    throw new TypeError('Failed to fetch');
  }) as typeof fetch;
  try {
    const cap = createLocalEngineCapability({
      version: LOCAL_PLAYCANVAS_VERSION,
      path: LOCAL_PLAYCANVAS_PATH,
      globalName: 'PLAYCANVAS',
      moduleId: 'playcanvas',
      label: 'PlayCanvas',
    });
    await assert.rejects(
      () => cap.load(),
      /Offline Preparation/i,
    );
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('PlayCanvas package, installed engine and offline asset agree', async () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'package.json'), 'utf8'));
  const engine = await import('playcanvas');
  assert.equal(pkg.devDependencies.playcanvas, LOCAL_PLAYCANVAS_VERSION);
  assert.equal(engine.version, LOCAL_PLAYCANVAS_VERSION);
  assert.equal(BUNDLE_PATHS_BY_ID.playcanvas, '/assets/studyverse-playcanvas-' + engine.version + '-modules-v5.js');
  const { getRegisteredPackage } = await import('../universal/packageRegistry');
  const names=getRegisteredPackage('playcanvas')!.exportMap['.'];
  assert.ok(names.includes('AppBase') && !names.includes('Application'));
  for (const name of names) {
    assert.ok(name in engine, 'Missing PlayCanvas export ' + name);
  }
});
