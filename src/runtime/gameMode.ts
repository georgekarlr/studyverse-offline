// Only non-sensitive device preferences. No player, account, game or save data.
export type GameModeOptions = {
  enabled: boolean;
  awake: boolean;
  prewarm: boolean;
  power: 'default' | 'low-power' | 'high-performance';
};
const defaults: GameModeOptions = {enabled:true,awake:true,prewarm:true,power:'default'};
const key = 'studyverse.game-mode.v1';
function readOptions(): GameModeOptions {
  try {
    const data=JSON.parse(localStorage.getItem(key) || '{}');
    return {
      enabled:data.enabled!==false,awake:data.awake!==false,prewarm:data.prewarm!==false,
      power:data.power==='low-power'||data.power==='high-performance'?data.power:'default'
    };
  } catch { return defaults; }
}
let options=readOptions();
const listeners=new Set<()=>void>();
export const getGameMode = () => options;
export function subscribeGameMode(listener:()=>void) {
  listeners.add(listener);
  return () => {listeners.delete(listener);};
}
export function setGameMode(change:Partial<GameModeOptions>) {
  options={...options,...change};
  try { localStorage.setItem(key,JSON.stringify(options)); } catch { /* Keep session settings. */ }
  for(const listener of listeners) listener();
}

// The sandbox may construct its renderer before the first graphics message.
// Pass only enumerated hints at frame creation, never change signed game HTML.
export function gameFrameName(diagnostics = true) {
  const launch = options.enabled ? 'sv-game:'+options.power+':'+(options.prewarm?'warm':'cold') : '';
  // The same exported guest can be mounted in a monitored player later.
  return diagnostics ? launch : (launch || 'sv-game:off') + ':quiet';
}

let players=0;
export const gameModeActive = () => players>0;
export function beginGameMode() {
  if (++players===1) {
    document.documentElement.classList.add('sv-game-mode');
    window.dispatchEvent(new Event('sv-game-mode-start'));
  }
  return () => {
    if (--players===0) {
      document.documentElement.classList.remove('sv-game-mode');
      window.dispatchEvent(new Event('sv-game-mode-end'));
    }
  };
}
