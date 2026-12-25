import React from 'react';
import {Gamepad2} from 'lucide-react';
import {setGameMode} from '../../runtime/gameMode';
import {supportsScreenLock,useGameModeOptions} from './useGameMode';

export function GameModeSetting() {
  const mode=useGameModeOptions();
  const canLock=supportsScreenLock();
  const checkbox='size-5 shrink-0 accent-indigo-600';
  const row='flex min-h-11 items-center justify-between gap-4 text-sm font-medium';
  const hint='block mt-1 text-xs font-normal leading-relaxed text-slate-600 dark:text-slate-300';
  return (
    <section aria-labelledby="game-mode-heading" className="space-y-3 border-t border-slate-200/70 pt-4 dark:border-slate-700/50">
      <label className={row}>
        <span>
          <span id="game-mode-heading" className="flex items-center gap-2 font-semibold"><Gamepad2 size={18} aria-hidden="true"/>Game Mode</span>
          <span className={hint}>Pause background update checks and decorative animations during play. Automatic graphics can reduce effects when frames slow down.</span>
        </span>
        <input type="checkbox" aria-label="Game Mode" className={checkbox} checked={mode.enabled} onChange={e=>setGameMode({enabled:e.target.checked})}/>
      </label>
      {mode.enabled && <div className="space-y-3 rounded-xl border border-slate-400/25 bg-slate-500/5 p-4">
        <label className={row}>
          <span>Keep screen awake during games<span className={hint}>{canLock?'The screen can sleep again when you leave the game. Battery settings may override this.':'This browser controls when the screen sleeps.'}</span></span>
          <input type="checkbox" aria-label="Keep screen awake during games" className={checkbox} disabled={!canLock}
            checked={canLock&&mode.awake} onChange={e=>setGameMode({awake:e.target.checked})}/>
        </label>
        <label className={row}>
          <span>Prepare shaders before play<span className={hint}>Supported games can take longer to load to reduce pauses when effects first appear.</span></span>
          <input type="checkbox" aria-label="Prepare shaders before play" className={checkbox} checked={mode.prewarm} onChange={e=>setGameMode({prewarm:e.target.checked})}/>
        </label>
        <label className={row+' flex-wrap'}>
          <span className="min-w-44 flex-1">GPU preference<span className={hint}>A request for compatible games on the next launch. High performance can use more battery.</span></span>
          <select aria-label="GPU preference" className="min-h-11 max-w-full rounded-lg border border-slate-400/40 bg-white px-3 dark:bg-slate-900" value={mode.power}
            onChange={e=>setGameMode({power:e.target.value==='high-performance'?'high-performance':e.target.value==='low-power'?'low-power':'default'})}>
            <option value="default">Automatic</option><option value="low-power">Save power</option><option value="high-performance">High performance</option>
          </select>
        </label>
      </div>}
      <p className={hint}>Applies to this browser on this device. Use Graphics in the game menu for individual game settings.</p>
    </section>
  );
}
