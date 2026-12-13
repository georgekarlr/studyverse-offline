import React from 'react';
import { Code2, FolderOpen, Play } from 'lucide-react';

export type IdePane = 'files' | 'editor' | 'preview';

/** Narrow-workspace navigation. Panels stay mounted; CSS only changes visibility. */
export function IdePaneSwitcher({pane,onChange}:{pane:IdePane;onChange:(pane:IdePane)=>void}) {
  return (
    <div className="ide-pane-switcher holo-card rounded-xl p-1" role="group" aria-label="IDE workspace pane">
      {([{id:'files',label:'Files',Icon:FolderOpen},{id:'editor',label:'Editor',Icon:Code2},{id:'preview',label:'Live Test',Icon:Play}] as const).map(({id,label,Icon})=>(
        <button key={id} type="button" aria-pressed={pane===id} onClick={()=>onChange(id)}
          className={'flex min-h-11 min-w-0 items-center justify-center gap-1.5 rounded-lg px-1 text-xs font-semibold '+(pane===id?'holo-btn-primary':'text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800/70')}>
          <Icon className="h-4 w-4 shrink-0" aria-hidden="true"/><span>{label}</span>
        </button>
      ))}
    </div>
  );
}
