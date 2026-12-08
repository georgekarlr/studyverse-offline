import React from 'react';
import { ArrowLeft, ArrowRight, Plus, Upload } from 'lucide-react';
import { StudyItemSupportPicker } from './StudyItemSupportPicker';
import { GameFrameworkPicker } from './GameFrameworkPicker';
import { getFrameworkInfo } from '../../engine/frameworkCompiler';
import type { GameIdePolicy } from '../../engine/gameIdePolicy';
import type { GameFrameworkId, GameModuleRecord, StudyItemType } from '../../types/study';
import { getItemTypeLabel } from '../ui/ItemTypeIcon';

export type IdeStep = 'framework' | 'types' | 'code';

interface GameSetupStepperProps {
  ideStep: IdeStep;
  framework: GameFrameworkId;
  supportedType?: StudyItemType;
  supportedTypes?: readonly StudyItemType[];
  frameworkLabel?: string;
  step2Label?: string;
  filesCount: number;
  onSelectStep: (step: IdeStep) => void;
}

export function GameSetupStepper({
  ideStep,
  framework,
  supportedType,
  supportedTypes,
  frameworkLabel,
  step2Label = 'Study Item Support',
  filesCount,
  onSelectStep,
}: GameSetupStepperProps) {
  const activeFrameworkInfo = getFrameworkInfo(framework);
  const stepOrder = { framework: 0, types: 1, code: 2 };

  return (
    <nav
      aria-label="Game creation steps"
      className="holo-card rounded-2xl p-3 flex flex-wrap items-center justify-between gap-3"
    >
      <div className="flex flex-wrap items-center gap-2">
        {(
          [
            { id: 'framework', num: 1, label: 'Web Framework' },
            { id: 'types', num: 2, label: step2Label },
            { id: 'code', num: 3, label: 'Code & Live Test' },
          ] as const
        ).map((step, index) => {
          const active = ideStep === step.id;
          const completed = stepOrder[ideStep] > index;
          return (
            <React.Fragment key={step.id}>
              <button
                type="button"
                onClick={() => onSelectStep(step.id)}
                className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                  active
                    ? 'holo-btn-primary'
                    : completed
                    ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30 hover:bg-emerald-500/25'
                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100/70 dark:hover:bg-slate-800/60'
                }`}
              >
                <span className="font-mono tabular-nums">{step.num}.</span>
                <span>{step.label}</span>
              </button>
              {index < 2 && (
                <span className="text-slate-400 text-xs" aria-hidden="true">
                  →
                </span>
              )}
            </React.Fragment>
          );
        })}
      </div>

      <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
        {frameworkLabel ?? activeFrameworkInfo.name} ·{' '}
        {supportedTypes
          ? supportedTypes.length === 0
            ? 'No study items'
            : supportedTypes.map(getItemTypeLabel).join(', ')
          : supportedType
          ? getItemTypeLabel(supportedType)
          : 'No supported types'}{' '}
        · {filesCount} {filesCount === 1 ? 'file' : 'files'}
      </div>
    </nav>
  );
}

interface GameSetupStepsProps {
  policy: GameIdePolicy;
  ideStep: 'framework' | 'types';
  editingId: string | undefined;
  framework: GameFrameworkId;
  supportedType?: StudyItemType;
  supportedTypes?: readonly StudyItemType[];
  editableSourceModules: GameModuleRecord[];
  onStartNewGame: () => void;
  onLoadModule: (mod: GameModuleRecord) => void;
  onImportModuleJson: (event: React.ChangeEvent<HTMLInputElement>) => void;
  onSelectFramework: (fw: GameFrameworkId) => void;
  onSelectSupportedType: (type: StudyItemType) => void;
  onBackToFramework: () => void;
  onProceedToTypes: () => void;
  onProceedToCode: () => void;
}

export function GameSetupSteps({
  policy,
  ideStep,
  editingId,
  framework,
  supportedType,
  supportedTypes,
  editableSourceModules,
  onStartNewGame,
  onLoadModule,
  onImportModuleJson,
  onSelectFramework,
  onSelectSupportedType,
  onBackToFramework,
  onProceedToTypes,
  onProceedToCode,
}: GameSetupStepsProps) {
  const activeFrameworkInfo =
    policy.frameworks.find((fw) => fw.id === framework) ?? getFrameworkInfo(framework);
  const selectedTypes: readonly StudyItemType[] =
    supportedTypes && supportedTypes.length > 0
      ? supportedTypes
      : supportedType
      ? [supportedType]
      : [...policy.defaultSupportedTypes];
  const isMultiType = policy.wizardMode === 'multiple_item_types';

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
      <aside className="lg:col-span-3 holo-card rounded-2xl overflow-hidden">
        <div className="p-3.5 border-b border-slate-200/70 dark:border-slate-800/80 flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Custom Modules
          </h2>
          <button
            type="button"
            onClick={onStartNewGame}
            className="holo-btn-primary inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-xs font-semibold"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>New</span>
          </button>
        </div>

        <div className="divide-y divide-slate-200/60 dark:divide-slate-800/80 max-h-[360px] overflow-y-auto">
          {editableSourceModules.length === 0 ? (
            <div className="p-4 text-xs text-slate-500 dark:text-slate-400">
              No custom source modules saved yet. Complete Steps 1–3 to create your first multi-file game module.
            </div>
          ) : (
            editableSourceModules.map((mod) => (
              <button
                key={mod.id}
                type="button"
                onClick={() => onLoadModule(mod)}
                className={`w-full p-3 text-left transition-colors ${
                  editingId === mod.id
                    ? 'bg-indigo-500/12 dark:bg-sky-500/12'
                    : 'hover:bg-slate-100/60 dark:hover:bg-slate-800/40'
                }`}
              >
                <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                  {mod.name}
                </div>
                <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 truncate tabular-nums">
                  {getFrameworkInfo(mod.framework).name} ·{' '}
                  {mod.files?.length ?? 1} files ·{' '}
                  {mod.installed ? 'Installed' : 'Draft'}
                </div>
              </button>
            ))
          )}
        </div>

        <div className="p-3 border-t border-slate-200/70 dark:border-slate-800/80 flex flex-col gap-2">
          <label className="holo-btn-secondary inline-flex items-center justify-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer">
            <Upload className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Import Module JSON</span>
            <input
              type="file"
              accept=".json,application/json"
              onChange={onImportModuleJson}
              className="sr-only"
            />
          </label>
        </div>
      </aside>

      {ideStep === 'framework' ? (
        <section className="lg:col-span-9 holo-card rounded-2xl p-6 space-y-5">
          <div className="space-y-1">
            <div className="text-xs font-semibold text-indigo-600 dark:text-sky-400">
              Step 1 of 3
            </div>
            <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100">
              Select Web Framework
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              {isMultiType
                ? 'Choose a verified persistent session runtime. New drafts start empty until you create, import, or generate files.'
                : 'Choose the offline web runtime your multi-file game module will use. New drafts start empty until you create, import, or generate files.'}
            </p>
          </div>

          <GameFrameworkPicker
            frameworks={policy.frameworks}
            framework={framework}
            onSelectFramework={onSelectFramework}
          />

          <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-200/70 dark:border-slate-800/80">
            <button
              type="button"
              onClick={onProceedToTypes}
              className="holo-btn-primary inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold"
            >
              <span>Next: Select Study Item Support</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </section>
      ) : (
        <section className="lg:col-span-9 holo-card rounded-2xl p-6 space-y-5">
          <div className="space-y-1">
            <div className="text-xs font-semibold text-indigo-600 dark:text-sky-400">
              Step 2 of 3 · {activeFrameworkInfo.name}
            </div>
            <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100">
              {isMultiType ? 'Select Study Item Support' : 'Select Study Item Type'}
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              {policy.step2Subtitle}
            </p>
          </div>

          <StudyItemSupportPicker
            selectedTypes={selectedTypes}
            onSelectType={onSelectSupportedType}
          />

          <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-200/70 dark:border-slate-800/80">
            <button
              type="button"
              onClick={onBackToFramework}
              className="holo-btn-secondary inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              <span>Back to Framework</span>
            </button>

            <button
              type="button"
              onClick={onProceedToCode}
              className="holo-btn-primary inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold"
            >
              <span>
                Next: Code &amp; Live Test ({selectedTypes.map(getItemTypeLabel).join(', ')})
              </span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </section>
      )}
    </div>
  );
}
