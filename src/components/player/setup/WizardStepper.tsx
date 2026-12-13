import React from 'react';
import { Check } from 'lucide-react';

export type WizardStepNumber = 1 | 2 | 3 | 4;

interface WizardStepperProps {
  currentStep: WizardStepNumber;
  stepValid: Record<WizardStepNumber, boolean>;
  onSelectStep: (step: WizardStepNumber) => void;
}

const STEPS: ReadonlyArray<{ num: WizardStepNumber; shortLabel: string; label: string }> = [
  { num: 1, shortLabel: 'Experience', label: '1. Experience' },
  { num: 2, shortLabel: 'Content', label: '2. Content' },
  { num: 3, shortLabel: 'Rules', label: '3. Rules' },
  { num: 4, shortLabel: 'Review', label: '4. Review & Launch' },
];

export function WizardStepper({ currentStep, stepValid, onSelectStep }: WizardStepperProps) {
  const canNavigateTo = (target: WizardStepNumber): boolean => {
    if (target <= currentStep) return true;
    for (let s = 1; s < target; s += 1) {
      if (!stepValid[s as WizardStepNumber]) return false;
    }
    return true;
  };

  return (
    <nav aria-label="Study session setup steps" className="px-3 sm:px-6 pt-3 pb-2 border-b border-slate-200/70 dark:border-slate-700/50 shrink-0">
      <ol className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 sm:gap-2.5">
        {STEPS.map((step) => {
          const active = step.num === currentStep;
          const completed = step.num < currentStep && stepValid[step.num];
          const reachable = canNavigateTo(step.num);

          return (
            <li key={step.num} className="min-w-0">
              <button
                type="button"
                disabled={!reachable}
                aria-current={active ? 'step' : undefined}
                onClick={() => reachable && onSelectStep(step.num)}
                className={`w-full min-h-[44px] rounded-xl border px-2 sm:px-3 py-1.5 text-left transition-colors flex items-center gap-1.5 sm:gap-2 focus-visible:outline-2 focus-visible:outline-sky-400 ${
                  active
                    ? 'border-sky-400/80 bg-indigo-500/15 text-indigo-800 dark:text-sky-200 font-semibold'
                    : completed
                    ? 'border-emerald-500/40 bg-emerald-500/10 text-slate-800 dark:text-slate-100 hover:border-sky-400/60'
                    : reachable
                    ? 'border-slate-200/80 dark:border-slate-700/60 text-slate-600 dark:text-slate-300 hover:border-indigo-400/60'
                    : 'border-slate-200/50 dark:border-slate-800/60 text-slate-400 dark:text-slate-500 opacity-60 cursor-not-allowed'
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md text-[11px] font-mono tabular-nums ${
                    active
                      ? 'bg-indigo-600 text-white dark:bg-sky-500 dark:text-slate-950'
                      : completed
                      ? 'bg-emerald-600 text-white'
                      : 'bg-slate-200/80 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  {completed ? <Check className="h-3.5 w-3.5" /> : step.num}
                </span>
                <span className="min-w-0 break-words text-xs">
                  <span className="sm:hidden">{step.shortLabel}</span>
                  <span className="hidden sm:inline">{step.label}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
