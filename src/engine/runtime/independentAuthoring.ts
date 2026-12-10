import type { GameFrameworkId, GameModuleFile, StudyItemType } from '../../types/study';
import { isIndependentFrameworkSupported } from './independentFrameworkPolicy';

export function validateIndependentSupportedTypes(value: unknown): StudyItemType[] {
  if (!Array.isArray(value) || value.length !== 0) {
    throw new Error('Independent games run outside study sessions and cannot declare supported study item types.');
  }
  return [];
}

const SHARED_GAME_STATE_MODULE = `
export function defaultIndependentState() {
  return {
    title: 'Orb Collector',
    level: 1,
    score: 0,
    moves: 0,
    streak: 0,
    statusMessage: 'Collect orbs to build your streak. Optional checkpoints save when enabled.'
  };
}

export function normalizeIndependentState(raw) {
  const base = defaultIndependentState();
  if (!raw || typeof raw !== 'object') return base;
  return {
    title: typeof raw.title === 'string' && raw.title ? raw.title.slice(0, 48) : base.title,
    level: Number.isSafeInteger(raw.level) && raw.level >= 1 ? raw.level : 1,
    score: Number.isSafeInteger(raw.score) && raw.score >= 0 ? raw.score : 0,
    moves: Number.isSafeInteger(raw.moves) && raw.moves >= 0 ? raw.moves : 0,
    streak: Number.isSafeInteger(raw.streak) && raw.streak >= 0 ? raw.streak : 0,
    statusMessage:
      typeof raw.statusMessage === 'string' && raw.statusMessage
        ? raw.statusMessage.slice(0, 140)
        : base.statusMessage
  };
}
`;

const VANILLA_MAIN = `import { normalizeIndependentState } from './game-state.js';

export function renderIndependent(ctx) {
  const stage = document.createElement('section');
  stage.className = 'ind-stage';

  const header = document.createElement('header');
  header.className = 'ind-header';
  const title = document.createElement('h2');
  const stats = document.createElement('p');
  const status = document.createElement('p');
  status.setAttribute('role', 'status');
  header.append(title, stats, status);

  const arena = document.createElement('div');
  arena.className = 'ind-arena';
  const orbBtn = document.createElement('button');
  orbBtn.type = 'button';
  orbBtn.className = 'ind-orb';
  orbBtn.textContent = 'Collect Starlight Orb (+10)';
  arena.append(orbBtn);

  const controls = document.createElement('div');
  controls.className = 'ind-actions';
  const levelBtn = document.createElement('button');
  levelBtn.type = 'button';
  levelBtn.textContent = 'Advance Sector (+Level)';
  const saveBtn = document.createElement('button');
  saveBtn.type = 'button';
  saveBtn.textContent = 'Save Checkpoint';
  const exitBtn = document.createElement('button');
  exitBtn.type = 'button';
  exitBtn.textContent = 'Request Exit';
  controls.append(levelBtn, saveBtn, exitBtn);

  stage.append(header, arena, controls);
  ctx.container.append(stage);

  let game = null;

  function syncUi(state) {
    if (!state) return;
    if (!game) {
      game = normalizeIndependentState(state.savedState);
    }
    title.textContent = game.title + ' · Sector ' + game.level;
    const saveText = !state.allowSave
      ? 'Saves off'
      : 'Save: ' + state.saveStatus + (state.saveRevision !== null ? ' (rev ' + state.saveRevision + ')' : '');
    stats.textContent = 'Score: ' + game.score + ' · Moves: ' + game.moves + ' · ' + saveText;
    status.textContent = state.saveError ? state.saveError : game.statusMessage;

    const busy = state.phase !== 'playing';
    orbBtn.disabled = busy;
    levelBtn.disabled = busy;
    saveBtn.disabled = busy || !state.allowSave;
    saveBtn.hidden = !state.allowSave;
    exitBtn.disabled = busy;
  }

  orbBtn.onclick = () => {
    if (!game) return;
    const nextStreak = game.streak + 1;
    const bonus = nextStreak >= 3 ? 15 : 10;
    game = {
      ...game,
      moves: game.moves + 1,
      streak: nextStreak,
      score: game.score + bonus,
      statusMessage: 'Collected orb #' + (game.moves + 1) + ' (+' + bonus + ' pts).'
    };
    syncUi(ctx.getState());
  };

  levelBtn.onclick = () => {
    if (!game) return;
    game = {
      ...game,
      level: game.level + 1,
      moves: game.moves + 1,
      statusMessage: 'Entered Sector ' + (game.level + 1) + '.'
    };
    syncUi(ctx.getState());
  };

  saveBtn.onclick = () => {
    if (!game) return;
    game = { ...game, statusMessage: 'Checkpoint requested at score ' + game.score + '.' };
    ctx.requestSaveCheckpoint(game);
    syncUi(ctx.getState());
  };

  exitBtn.onclick = () => {
    ctx.requestExit();
  };

  const unsubscribe = ctx.subscribe(syncUi);
  return () => {
    unsubscribe();
    stage.remove();
  };
}
`;

const INDEPENDENT_CSS = `.ind-stage{min-height:100%;padding:16px;display:grid;gap:12px;align-content:start}
.ind-header h2,.ind-header p{margin:0}
.ind-header{display:grid;gap:4px;padding:12px;border-radius:12px;background:#1e293b;border:1px solid #334155}
.ind-arena{display:flex;align-items:center;justify-content:center;padding:18px;border-radius:12px;background:#0f172a;border:1px solid #38bdf8}
.ind-orb{min-height:46px;padding:10px 18px;border:1px solid #38bdf8;border-radius:999px;background:#0284c7;color:#fff;font-weight:600;cursor:pointer}
.ind-actions{display:flex;flex-wrap:wrap;gap:8px}
.ind-actions button{min-height:42px;padding:8px 14px;border:1px solid #64748b;border-radius:8px;background:#312e81;color:#fff;cursor:pointer}
.ind-actions button:disabled,.ind-orb:disabled{opacity:.5;cursor:not-allowed}`;

export function createIndependentStarter(
  framework: GameFrameworkId = 'vanilla'
): { entryFile: string; files: GameModuleFile[]; stateVersion: number } {
  if (!isIndependentFrameworkSupported(framework)) {
    throw new Error('Unsupported independent game starter framework.');
  }

  return {
    entryFile: 'src/main.js',
    stateVersion: 1,
    files: [
      { path: 'src/main.js', content: VANILLA_MAIN },
      { path: 'src/game-state.js', content: SHARED_GAME_STATE_MODULE },
      { path: 'src/styles.css', content: INDEPENDENT_CSS },
    ],
  };
}
