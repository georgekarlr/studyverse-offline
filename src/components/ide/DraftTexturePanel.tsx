import React,{useId,useState} from 'react';
import { Box, Image, Trash2, Upload } from 'lucide-react';
import type { PreparedCandidateAsset } from '../../engine/runtime/assetPreflight';
import { UNIVERSAL_AND_AUTHORING_ACCEPT_ATTRIBUTE, getPreparationStageLabel, type PreparationStage } from '../../engine/runtime/assets/candidatePreparation';
import { UNIVERSAL_PROJECT_DRAFT_BUDGET, type UniversalDraftAsset } from '../../engine/runtime/assets/universalSessionDraft';
import { decodeSessionGlb } from '../../engine/runtime/sessionGlbDecode.js';

function summarizeGlbAsset(bytes: Uint8Array, byteLength: number): string {
  const kib = Math.ceil(byteLength / 1024);
  try {
    const info = decodeSessionGlb(bytes);
    const animPart = info.animations > 0 ? ` · ${info.animations} anim` : '';
    return `GLB · ${info.meshes} ${info.meshes === 1 ? 'mesh' : 'meshes'} · ${info.sceneTriangles} tris${animPart} · ${kib} KiB`;
  } catch {
    return `GLB · ${kib} KiB`;
  }
}

function summarizeUniversalAsset(asset: UniversalDraftAsset): string {
  const { descriptor } = asset;
  const kib = Math.max(1, Math.ceil(descriptor.byteLength / 1024));
  const ext = descriptor.path.split('.').at(-1)?.toUpperCase() || descriptor.category.toUpperCase();
  const dims =
    descriptor.width !== undefined && descriptor.height !== undefined
      ? ` · ${descriptor.width}×${descriptor.height}`
      : '';
  const sanitized = descriptor.sanitized ? ' · sanitized' : '';
  return `${ext} · ${descriptor.category}${dims}${sanitized} · ${kib} KiB`;
}

export function DraftTexturePanel({
  assets,
  universalAssets,
  busy,
  mode = 'standard',
  universal = false,
  onImport,
  onImportBatch,
  onRemove,
  preparationStage,
}: {
  assets?: readonly PreparedCandidateAsset[];
  universalAssets?: readonly UniversalDraftAsset[];
  busy: boolean;
  mode?: 'standard' | 'session';
  universal?: boolean;
  onImport: (path: string, file: File) => void;
  onImportBatch?: (items: Array<{ path: string; file: File }>) => void;
  onRemove: (path: string) => void;
  preparationStage?: PreparationStage | null;
}) {
  const session = mode === 'session';
  const showUniversal = universal || universalAssets !== undefined;
  const displayUniversal = universalAssets ?? [];
  const displayLegacy = assets ?? [];
  const count = showUniversal ? displayUniversal.length : displayLegacy.length;
  const [path, setPath] = useState(showUniversal ? '' : 'assets/texture.png');
  const pathId = useId();

  const usedBytes = displayUniversal.reduce((sum, asset) => sum + asset.descriptor.byteLength, 0);
  const capacity = UNIVERSAL_PROJECT_DRAFT_BUDGET.maxTotalBytes;
  const hasLargeAsset = displayUniversal.some(asset => asset.descriptor.byteLength > 64 * 1024 * 1024);
  const heading = showUniversal
    ? `Project Assets (${count})`
    : session
    ? `Local PNG & GLB assets (${count}/4)`
    : `Local PNG textures (${count}/4)`;

  return (
    <section
      aria-label={showUniversal ? 'Project assets' : session ? 'Local PNG and GLB assets' : 'Local PNG textures'}
      className="border-t border-slate-200/70 dark:border-slate-800/80 p-3 space-y-2"
    >
      <h3 className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200">
        {showUniversal || session ? <Box size={14} aria-hidden="true" /> : <Image size={14} aria-hidden="true" />}
        {heading}
      </h3>
      <p className="text-[11px] text-slate-600 dark:text-slate-400">
        {showUniversal
          ? 'Leave the path blank for automatic import. Select related assets together. PLY and OFF meshes convert to GLB. BMP and TGA textures convert to PNG. Save Module stores the project and its assets.'
          : session
          ? 'Save Module preserves assets with source. Preview in Live Test, then install the saved project from the module library. Download App includes local PNG/GLB assets; use full library backup for editable projects. Up to 1 MiB each, 1.5 MiB total; PNG ≤ 1024 px (2 MP total); GLB 2.0 self-contained ≤ 500k scalars / 200k tris.'
          : 'Save Module preserves textures with source. Preview in Live Test, then install the saved project from the module library. Download App includes local PNG textures; use full library backup for editable projects. Up to 256 KiB each, 512 KiB total, 1024 px per side, 2 megapixels total.'}
      </p>
      {showUniversal && (
        <div className="space-y-1 rounded-lg bg-slate-100 p-2 text-[11px] text-slate-600 dark:bg-slate-800 dark:text-slate-300">
          <div className="flex flex-wrap justify-between gap-x-2 font-medium">
            <span>Project storage</span>
            <span className="tabular-nums">{(usedBytes / 1048576).toFixed(1)} / {capacity / 1048576} MiB</span>
          </div>
          <progress className="block h-1.5 w-full accent-indigo-600" aria-label="Project asset storage" value={usedBytes} max={capacity} />
          <p>Up to 256 MiB per asset, 128 MiB per GLB and 16 MiB per published WASM module.</p>
          {hasLargeAsset && <p className="text-amber-800 dark:text-amber-300">
            Load large assets in stages. Offline packages can hold up to 2 GiB including code and metadata. Keep a separate backup.
          </p>}
        </div>
      )}
      {showUniversal && preparationStage && (
        <p className="text-[11px] font-medium text-indigo-600 dark:text-sky-400" role="status">
          Status: {getPreparationStageLabel(preparationStage)}
        </p>
      )}
      <label htmlFor={pathId} className="block text-[11px] font-medium">
        {showUniversal || session ? 'Project asset path' : 'Project texture path'}
      </label>
      <input
        id={pathId}
        placeholder={showUniversal ? 'Automatic asset path' : undefined}
        value={path}
        onChange={(e) => setPath(e.target.value)}
        disabled={busy}
        className="holo-input w-full min-w-0 rounded-lg px-2 py-1.5 text-xs font-mono"
      />
      <label className="holo-btn-secondary inline-flex w-full items-center justify-center gap-1 rounded-lg px-2 py-1.5 text-xs cursor-pointer">
        <Upload size={14} aria-hidden="true" />
        {busy
          ? 'Working…'
          : showUniversal
          ? 'Add / replace project asset(s)'
          : session
          ? 'Add / replace PNG or GLB'
          : 'Add / replace PNG'}
        <input
          aria-label={
            showUniversal
              ? 'Choose project asset files'
              : session
              ? 'Choose PNG or GLB asset'
              : 'Choose PNG texture'
          }
          type="file"
          multiple={showUniversal && Boolean(onImportBatch)}
          accept={
            showUniversal
              ? UNIVERSAL_AND_AUTHORING_ACCEPT_ATTRIBUTE
              : session
              ? 'image/png,.png,model/gltf-binary,.glb'
              : 'image/png,.png'
          }
          disabled={busy}
          className="sr-only"
          onChange={(e) => {
            const list = e.target.files ? Array.from(e.target.files) : [];
            e.target.value = '';
            if (list.length === 0) return;
            if (list.length === 1 || !onImportBatch) {
              const destination = path.trim();
              const automatic = !destination || destination.endsWith('/');
              onImport(showUniversal && automatic ? (destination || 'assets/') + list[0].name : path, list[0]);
              return;
            }
            const dir = path.includes('/') ? path.slice(0, path.lastIndexOf('/') + 1) : 'assets/';
            onImportBatch(list.map((file) => ({ path: `${dir}${file.name}`, file })));
          }}
        />
      </label>
      <p className="text-[11px] text-slate-500 dark:text-slate-400 break-words">
        {showUniversal ? (
          <>
            Use <code>await StudyVerseAssets.loadModel(app, path)</code> for PlayCanvas models. Other options include <code>getObjectUrl(path)</code>, <code>readArrayBuffer(path)</code>,{' '}
            <code>readText(path)</code>, <code>readJson(path)</code>, or <code>resolvePath(base, rel)</code>. Choose the same path to replace.
          </>
        ) : session ? (
          <>
            Use <code>window.StudyVerseAssets.getImageUrl(path)</code>, <code>getGlbBytes(path)</code>, or{' '}
            <code>await StudyVerseAssets.loadModel(app, path)</code> in PlayCanvas. Choose the same path to replace an asset.
          </>
        ) : (
          <>
            Use <code>await StudyVerseAssets.loadTexture(app, path)</code> in PlayCanvas. Call <code>dispose()</code> on the handle when finished.
          </>
        )}
      </p>
      {showUniversal
        ? displayUniversal.map((asset) => {
            const summary = summarizeUniversalAsset(asset);
            return (
              <div key={asset.descriptor.path} className="flex items-start gap-1 rounded-lg holo-card-subtle p-2">
                <div className="flex-1 min-w-0">
                  <button
                    type="button"
                    className="text-left break-all text-xs font-mono"
                    onClick={() => setPath(asset.descriptor.path)}
                    disabled={busy}
                  >
                    {asset.descriptor.path}
                  </button>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">{summary}</p>
                </div>
                <button
                  type="button"
                  className="holo-btn-secondary shrink-0 rounded-md p-1.5"
                  aria-label={`Remove asset ${asset.descriptor.path}`}
                  disabled={busy}
                  onClick={() => onRemove(asset.descriptor.path)}
                >
                  <Trash2 size={14} aria-hidden="true" />
                </button>
              </div>
            );
          })
        : displayLegacy.map(({ descriptor, bytes }) => {
            const isGlb = descriptor.mediaType === 'model/gltf-binary';
            const summary = isGlb
              ? summarizeGlbAsset(bytes, descriptor.byteLength)
              : (() => {
                  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
                  return `PNG · ${view.getUint32(16)}×${view.getUint32(20)} · ${Math.ceil(descriptor.byteLength / 1024)} KiB`;
                })();
            return (
              <div key={descriptor.path} className="flex items-start gap-1 rounded-lg holo-card-subtle p-2">
                <div className="flex-1 min-w-0">
                  <button
                    type="button"
                    className="text-left break-all text-xs font-mono"
                    onClick={() => setPath(descriptor.path)}
                    disabled={busy}
                  >
                    {descriptor.path}
                  </button>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">{summary}</p>
                </div>
                <button
                  type="button"
                  className="holo-btn-secondary shrink-0 rounded-md p-1.5"
                  aria-label={(isGlb ? 'Remove model ' : 'Remove texture ') + descriptor.path}
                  disabled={busy}
                  onClick={() => onRemove(descriptor.path)}
                >
                  <Trash2 size={14} aria-hidden="true" />
                </button>
              </div>
            );
          })}
    </section>
  );
}

