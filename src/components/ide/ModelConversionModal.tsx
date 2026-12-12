import React, { useEffect, useId, useState } from 'react';
import { TopLayerDialog } from '../ui/TopLayerDialog';
import { getModelCompatibilityInfo, type ModelUnitScale, type ModelUpAxis } from '../../engine/runtime/assets/modelConversionAdapters';
import type { PendingModelConversionCandidate } from '../../engine/runtime/assets/candidatePreparation';

export interface ApprovedModelConversion {
  readonly candidate: PendingModelConversionCandidate;
  readonly targetPath: string;
  readonly unitScale: ModelUnitScale;
  readonly upAxis: ModelUpAxis;
}

interface ModelEditConfig {
  targetPath: string;
  unitScale: ModelUnitScale;
  upAxis: ModelUpAxis;
}

function formatClassificationLabel(classification: PendingModelConversionCandidate['inspection']['classification']): string {
  switch (classification) {
    case 'direct':
      return 'Direct runtime / bakeable to GLB';
    case 'conversion':
      return 'In-app convert to GLB';
    case 'offline_export':
      return 'Offline Blender export required';
  }
}

export function ModelConversionModal({
  candidates,
  busy = false,
  error,
  onConfirm,
  onCancel,
}: {
  candidates: readonly PendingModelConversionCandidate[];
  busy?: boolean;
  error?: string | null;
  onConfirm: (conversions: readonly ApprovedModelConversion[]) => void;
  onCancel: () => void;
}) {
  const titleId = useId();
  const [configs, setConfigs] = useState<Record<string, ModelEditConfig>>({});

  useEffect(() => {
    const initial: Record<string, ModelEditConfig> = {};
    for (const c of candidates) {
      initial[c.id] = {
        targetPath: c.targetPath,
        unitScale: c.unitScale,
        upAxis: c.upAxis,
      };
    }
    setConfigs(initial);
  }, [candidates]);

  if (candidates.length === 0) return null;

  const convertibleCandidates = candidates.filter((c) => c.inspection.directConversionSupported);
  const offlineOnlyCandidates = candidates.filter((c) => !c.inspection.directConversionSupported);

  const updateConfig = (id: string, patch: Partial<ModelEditConfig>) => {
    setConfigs((prev) => ({
      ...prev,
      [id]: {
        targetPath: prev[id]?.targetPath ?? '',
        unitScale: prev[id]?.unitScale ?? 'm',
        upAxis: prev[id]?.upAxis ?? 'y-up',
        ...patch,
      },
    }));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (busy || convertibleCandidates.length === 0) return;
    const approved: ApprovedModelConversion[] = convertibleCandidates.map((candidate) => {
      const cfg = configs[candidate.id] ?? {
        targetPath: candidate.targetPath,
        unitScale: candidate.unitScale,
        upAxis: candidate.upAxis,
      };
      return {
        candidate,
        targetPath: cfg.targetPath.trim() || candidate.targetPath,
        unitScale: cfg.unitScale,
        upAxis: cfg.upAxis,
      };
    });
    onConfirm(approved);
  };

  return (
    <TopLayerDialog titleId={titleId} onCancel={onCancel} busy={busy}>
      <form
        onSubmit={handleSubmit}
        className="holo-modal rounded-2xl p-5 space-y-4 max-h-[85vh] overflow-y-auto text-slate-900 dark:text-slate-100"
      >
        <div className="space-y-1">
          <h2 id={titleId} className="text-base font-bold">
            Review &amp; Convert 3D Authoring Model{candidates.length > 1 ? 's' : ''}
          </h2>
          <p className="text-xs text-slate-600 dark:text-slate-300">
            Verify scale, orientation, and target <code className="font-mono">.glb</code> path before baking assets into the draft. Cancelled imports leave your project untouched.
          </p>
        </div>

        <div className="divide-y divide-slate-200/70 dark:divide-slate-800/80 border-t border-b border-slate-200/70 dark:border-slate-800/80">
          {candidates.map((candidate) => {
            const cfg = configs[candidate.id] ?? {
              targetPath: candidate.targetPath,
              unitScale: candidate.unitScale,
              upAxis: candidate.upAxis,
            };
            const compat = getModelCompatibilityInfo(candidate.format);
            const { inspection } = candidate;
            return (
              <div key={candidate.id} className="py-3.5 space-y-2.5">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs font-mono font-semibold break-all">
                      {candidate.sourcePath}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      {compat?.label ?? candidate.format.toUpperCase()} ·{' '}
                      <span className="font-semibold text-slate-700 dark:text-slate-200">
                        {formatClassificationLabel(inspection.classification)}
                      </span>
                    </div>
                  </div>
                  <div className="text-[11px] font-mono tabular-nums text-slate-600 dark:text-slate-300 shrink-0">
                    {inspection.meshCount} {inspection.meshCount === 1 ? 'mesh' : 'meshes'} ·{' '}
                    {inspection.triangleCount.toLocaleString()} tris ·{' '}
                    {inspection.materialCount} mat ·{' '}
                    {inspection.textureCount} tex
                  </div>
                </div>

                {inspection.directConversionSupported ? (
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 pt-1">
                    <label className="sm:col-span-6 block text-[11px] font-medium">
                      Target .glb Path
                      <input
                        type="text"
                        disabled={busy}
                        value={cfg.targetPath}
                        onChange={(e) => updateConfig(candidate.id, { targetPath: e.target.value })}
                        className="holo-input mt-1 w-full rounded-lg px-2.5 py-1.5 text-xs font-mono"
                      />
                    </label>
                    <label className="sm:col-span-3 block text-[11px] font-medium">
                      Source Units
                      <select
                        disabled={busy}
                        value={cfg.unitScale}
                        onChange={(e) =>
                          updateConfig(candidate.id, { unitScale: e.target.value as ModelUnitScale })
                        }
                        className="holo-input mt-1 w-full rounded-lg px-2 py-1.5 text-xs"
                      >
                        <option value="m">Meters (m)</option>
                        <option value="cm">Centimeters (cm)</option>
                        <option value="mm">Millimeters (mm)</option>
                        <option value="in">Inches (in)</option>
                        <option value="ft">Feet (ft)</option>
                      </select>
                    </label>
                    <label className="sm:col-span-3 block text-[11px] font-medium">
                      Source Up-Axis
                      <select
                        disabled={busy}
                        value={cfg.upAxis}
                        onChange={(e) =>
                          updateConfig(candidate.id, { upAxis: e.target.value as ModelUpAxis })
                        }
                        className="holo-input mt-1 w-full rounded-lg px-2 py-1.5 text-xs"
                      >
                        <option value="y-up">Y-Up (+Y)</option>
                        <option value="z-up">Z-Up (+Z to +Y)</option>
                      </select>
                    </label>
                  </div>
                ) : null}

                {inspection.warnings.length > 0 && (
                  <div className="text-[11px] text-amber-700 dark:text-amber-300 space-y-0.5">
                    {inspection.warnings.map((w, idx) => (
                      <p key={idx}>Note: {w}</p>
                    ))}
                  </div>
                )}

                {inspection.offlineChecklist && inspection.offlineChecklist.length > 0 && (
                  <div className="holo-card-subtle rounded-xl p-3 space-y-1.5">
                    <div className="text-[11px] font-semibold">
                      Offline Blender Export Checklist (.glb 2.0)
                    </div>
                    <ol className="list-decimal pl-4 space-y-1 text-[11px] text-slate-600 dark:text-slate-300">
                      {inspection.offlineChecklist.map((step, idx) => (
                        <li key={idx}>{step}</li>
                      ))}
                    </ol>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {offlineOnlyCandidates.length > 0 && convertibleCandidates.length > 0 && (
          <p className="text-[11px] text-slate-600 dark:text-slate-300">
            Only directly convertible models will be baked to <code className="font-mono">.glb</code>. Export offline-only files in Blender first and re-import them.
          </p>
        )}

        {error && (
          <p role="alert" className="text-xs text-rose-600 dark:text-rose-400">
            {error}
          </p>
        )}

        <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            className="holo-btn-secondary rounded-xl px-3.5 py-2 text-xs font-semibold"
          >
            {convertibleCandidates.length === 0 ? 'Close' : 'Cancel'}
          </button>
          {convertibleCandidates.length > 0 && (
            <button
              type="submit"
              disabled={busy}
              className="holo-btn-primary rounded-xl px-4 py-2 text-xs font-semibold"
            >
              {busy
                ? 'Converting to GLB…'
                : convertibleCandidates.length === 1
                ? 'Convert & Attach GLB'
                : `Convert & Attach ${convertibleCandidates.length} GLBs`}
            </button>
          )}
        </div>
      </form>
    </TopLayerDialog>
  );
}
