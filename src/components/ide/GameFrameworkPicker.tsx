import React from 'react';
import {Check} from 'lucide-react';
import type {GameFrameworkInfo} from '../../engine/frameworkCompiler';
import type {GameFrameworkId} from '../../types/study';

/** Category policy supplies verified runtime contracts; presentation is shared. */
export function GameFrameworkPicker({frameworks,framework,onSelectFramework}:{frameworks:readonly GameFrameworkInfo[];framework:GameFrameworkId;onSelectFramework:(id:GameFrameworkId)=>void}){
  return (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {frameworks.map((fw) => {
              const selected = framework === fw.id;
              return (
                <button
                  key={fw.id}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => onSelectFramework(fw.id)}
                  className={`holo-card-interactive rounded-2xl p-5 text-left flex flex-col justify-between gap-3 ${
                    selected
                      ? '!border-indigo-500 ring-2 ring-sky-400/30 bg-indigo-500/8 dark:bg-sky-500/10'
                      : ''
                  }`}
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-base font-semibold text-slate-900 dark:text-slate-100">
                        {fw.name}
                      </span>
                      {selected && (
                        <Check
                          className="h-4 w-4 text-indigo-600 dark:text-sky-400 shrink-0"
                          aria-hidden="true"
                        />
                      )}
                    </div>
                    <div className="text-xs font-medium text-indigo-600 dark:text-sky-400">
                      {fw.tagline}
                    </div>
                    <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                      {fw.description}
                    </p>
                  </div>

                  <code className="block rounded-xl bg-slate-950/90 border border-slate-800/80 px-3 py-2 font-mono text-[11px] text-sky-200 truncate">
                    {fw.entrySignature}
                  </code>
                </button>
              );
            })}
          </div>
  );
}
