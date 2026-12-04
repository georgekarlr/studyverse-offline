import { CANONICAL_SEED_FIXTURE } from '../../data/seedStudySet';
import {
  ACTIVE_STUDY_ITEM_TYPES,
  isActiveStudyItemType,
  type GameFrameworkId,
  type GameModuleFile,
  type StudyItemType,
  type StudyQueueItem,
} from '../../types/study';
import { STARTER_ANSWER_CONTROLS } from '../starterAnswerControls';
import { isAdventureFrameworkSupported } from './adventureFrameworkPolicy';

export function validateAdventureSupportedTypes(value: unknown): StudyItemType[] {
  if (
    !Array.isArray(value) ||
    !value.length ||
    value.length > ACTIVE_STUDY_ITEM_TYPES.length ||
    !value.every(isActiveStudyItemType) ||
    new Set(value).size !== value.length
  ) {
    throw new Error('Choose one or more distinct active study item types.');
  }
  return ACTIVE_STUDY_ITEM_TYPES.filter((t) => value.includes(t));
}

export function createAdventureSampleQueue(types: readonly StudyItemType[]): StudyQueueItem[] {
  const selected = validateAdventureSupportedTypes(types);
  const items = selected.map((t) => {
    const sample = CANONICAL_SEED_FIXTURE.items.find((i) => i.item_type === t);
    if (!sample) {
      throw new Error(`Missing adventure sample item for ${t}.`);
    }
    return sample;
  });
  return items.map((data, index) => ({
    queueKey: 'adv-preview-' + index,
    studySetId: 'adventure-preview',
    studySetTitle: 'Adventure Sample Deck',
    included: true,
    moduleId: 'adventure-preview',
    item: {
      id: 'adv-preview-item-' + index,
      study_set_id: 'adventure-preview',
      position: index,
      item_type: data.item_type,
      data: structuredClone(data),
      created_at: '',
      updated_at: '',
    },
  }));
}

const SHARED_ANSWER_CONTROLS =
  STARTER_ANSWER_CONTROLS +
  `\nexport function mountAdventureAnswer(item, root, submit, previous) {
  const c = item.content;
  const button = (text, action) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = text;
    b.onclick = action;
    root.append(b);
    return b;
  };
  const heading = (text) => {
    const h = document.createElement('h3');
    h.textContent = text;
    root.append(h);
  };
  if (item.item_type === 'flashcard') {
    heading(c.front);
    const back = document.createElement('p');
    back.textContent = c.back;
    back.hidden = true;
    root.append(back);
    const done = button('Mark as Reviewed', () => submit({ kind: 'flashcard', reviewed: true }));
    done.disabled = true;
    button('Reveal Answer', () => {
      back.hidden = false;
      done.disabled = false;
    });
  } else if (item.item_type === 'multiple_choice') {
    heading(c.question);
    for (const o of c.options) {
      button(o.text, () => submit({ kind: 'single_choice', choiceId: o.id }));
    }
  } else if (item.item_type === 'multiple_select') {
    heading(c.question);
    const chosen = new Set(previous?.kind === 'multiple_select' ? previous.choiceIds : []);
    for (const o of c.options) {
      const label = document.createElement('label');
      const input = document.createElement('input');
      input.type = 'checkbox';
      input.checked = chosen.has(o.id);
      input.onchange = () => {
        if (input.checked) chosen.add(o.id);
        else chosen.delete(o.id);
      };
      label.append(input, document.createTextNode(o.text));
      root.append(label);
    }
    button('Submit Answer', () => {
      if (chosen.size) submit({ kind: 'multiple_select', choiceIds: [...chosen] });
    });
  } else {
    mountStudyAnswerControls(item, root, submit);
  }
}\n`;

const SHARED_WORLD_STATE_MODULE = `
export function defaultWorldState() {
  return {
    heroName: 'Scholar Explorer',
    region: 'Starlight Courtyard',
    steps: 0,
    stars: 0,
    completedUnits: 0,
    gradedUnits: 0,
    appliedReceiptIds: [],
    lastLog: 'Explore the courtyard or begin a study activity.'
  };
}

export function normalizeWorldState(raw) {
  const base = defaultWorldState();
  if (!raw || typeof raw !== 'object') return base;
  return {
    heroName: typeof raw.heroName === 'string' && raw.heroName ? raw.heroName.slice(0, 48) : base.heroName,
    region: typeof raw.region === 'string' && raw.region ? raw.region.slice(0, 64) : base.region,
    steps: Number.isSafeInteger(raw.steps) && raw.steps >= 0 ? raw.steps : 0,
    stars: Number.isSafeInteger(raw.stars) && raw.stars >= 0 ? raw.stars : 0,
    completedUnits: Number.isSafeInteger(raw.completedUnits) && raw.completedUnits >= 0 ? raw.completedUnits : 0,
    gradedUnits: Number.isSafeInteger(raw.gradedUnits) && raw.gradedUnits >= 0 ? raw.gradedUnits : 0,
    appliedReceiptIds: Array.isArray(raw.appliedReceiptIds)
      ? raw.appliedReceiptIds.filter(id => typeof id === 'string').slice(-64)
      : [],
    lastLog: typeof raw.lastLog === 'string' && raw.lastLog ? raw.lastLog.slice(0, 140) : base.lastLog
  };
}

export function applyPendingReceipts(world, pendingReceipts) {
  if (!Array.isArray(pendingReceipts) || !pendingReceipts.length) {
    return { world, appliedIds: [] };
  }
  const seen = new Set(world.appliedReceiptIds);
  const newlyApplied = [];
  let stars = world.stars;
  let completedUnits = world.completedUnits;
  let gradedUnits = world.gradedUnits;
  let lastLog = world.lastLog;
  // Process bounded batches; never evict an unacknowledged ID to fit a new batch.
  if(pendingReceipts.some(r=>seen.has(r.activityId)))return {world,appliedIds:[]};
  for (const r of pendingReceipts.slice(0,16)) {
    if (!r || typeof r.activityId !== 'string' || seen.has(r.activityId)) continue;
    seen.add(r.activityId);
    newlyApplied.push(r.activityId);
    const cu = Number(r.summary?.completionUnits || 0);
    const gu = Number(r.summary?.gradedUnits || 0);
    completedUnits += cu;
    gradedUnits += gu;
    stars += cu + gu;
    lastLog = 'Claimed +' + (cu + gu) + ' study stars from ' + r.summary.completedCount + ' items!';
  }
  if (!newlyApplied.length) {
    return { world, appliedIds: [] };
  }
  return {
    world: {
      ...world,
      stars,
      completedUnits,
      gradedUnits,
      appliedReceiptIds: [...seen].slice(-64),
      lastLog
    },
    appliedIds: newlyApplied
  };
}
`;

const VANILLA_MAIN = `import { mountAdventureAnswer } from './answer-controls.js';
import { normalizeWorldState, applyPendingReceipts } from './world-state.js';

const REGIONS = ['Starlight Courtyard', 'Archive Atrium', 'Observatory Bridge', 'Lantern Vault'];

export function renderAdventure(ctx) {
  const stage = document.createElement('section');
  stage.className = 'adv-stage';

  const header = document.createElement('header');
  header.className = 'adv-header';
  const title = document.createElement('h2');
  const stats = document.createElement('p');
  const log = document.createElement('p');
  log.setAttribute('role', 'status');
  header.append(title, stats, log);

  const worldActions = document.createElement('div');
  worldActions.className = 'adv-actions';
  const exploreBtn = document.createElement('button');
  exploreBtn.type = 'button';
  exploreBtn.textContent = 'Explore Next Region (+1 Step)';
  const saveBtn = document.createElement('button');
  saveBtn.type = 'button';
  saveBtn.textContent = 'Save Checkpoint';
  const studyBtn = document.createElement('button');
  studyBtn.type = 'button';
  studyBtn.textContent = 'Request Study Activity';
  worldActions.append(exploreBtn, saveBtn, studyBtn);

  const activityCard = document.createElement('div');
  activityCard.className = 'adv-activity';
  activityCard.hidden = true;

  stage.append(header, worldActions, activityCard);
  ctx.container.append(stage);

  let world = null;
  let lastActivitySig = '';
  let lastAckRevision = null;
  const sentAcks = new Set();

  function syncUi(state) {
    if (!world) {
      world = normalizeWorldState(state.savedState);
    }
    // The initial state is published before STARTED; do not send checkpoints
    // or acknowledgements until the host has accepted the world handshake.
    const { world: nextWorld, appliedIds } = state.phase === 'world'
      ? applyPendingReceipts(world, state.pendingReceipts) : { world, appliedIds: [] };
    if (appliedIds.length > 0) {
      world = nextWorld;
      ctx.requestSaveCheckpoint(world);
    }
    if (state.phase === 'world' && state.saveStatus === 'saved') {
      if(lastAckRevision!==state.saveRevision){lastAckRevision=state.saveRevision;sentAcks.clear();}
      for(const r of state.pendingReceipts){
        if(state.savedState?.appliedReceiptIds?.includes(r.activityId)&&!sentAcks.has(r.activityId)){
          sentAcks.add(r.activityId);ctx.acknowledgeReceipt(r.activityId);
        }
      }
    }

    title.textContent = world.region;
    stats.textContent =
      'Steps: ' + world.steps +
      ' · Stars: ' + world.stars +
      ' · Phase: ' + state.phase +
      ' · Save rev: ' + (state.saveRevision ?? 'New');
    log.textContent = world.lastLog;

    const busy = state.phase !== 'world';
    exploreBtn.disabled = busy;
    saveBtn.disabled = busy;
    studyBtn.disabled = busy;

    if (!state.activity) {
      activityCard.hidden = true;
      activityCard.replaceChildren();
      lastActivitySig = '';
      return;
    }

    activityCard.hidden = false;
    const act = state.activity;
    const sig = act.activityId + ':' + act.itemRevision + ':' + state.phase;
    if (sig === lastActivitySig) return;
    lastActivitySig = sig;
    activityCard.replaceChildren();

    const actHeading = document.createElement('h3');
    actHeading.textContent = 'Study Challenge (' + (act.currentIndex + 1) + '/' + act.total + ')';
    activityCard.append(actHeading);

    const feedback = document.createElement('p');
    feedback.setAttribute('role', 'status');
    feedback.textContent = act.feedback?.feedback || (act.answer && !act.editing ? 'Answer recorded.' : '');

    const controlsHost = document.createElement('div');
    controlsHost.className = 'adv-item-controls';
    if (!act.answer || act.editing) {
      mountAdventureAnswer(act.item, controlsHost, (answer) => {
        ctx.submitAnswer(act.activityId, act.itemRevision, answer);
      }, act.answer);
    }
    activityCard.append(controlsHost, feedback);

    const nav = document.createElement('div');
    nav.className = 'adv-actions';
    const prev = document.createElement('button');
    prev.type = 'button';
    prev.textContent = 'Previous';
    prev.disabled = act.currentIndex === 0;
    prev.onclick = () => ctx.previousItem(act.activityId, act.itemRevision);

    const next = document.createElement('button');
    next.type = 'button';
    next.textContent = 'Next';
    next.disabled = act.currentIndex >= act.total - 1;
    next.onclick = () => ctx.nextItem(act.activityId, act.itemRevision);

    const finish = document.createElement('button');
    finish.type = 'button';
    finish.textContent = 'Finish Activity';
    finish.onclick = () => ctx.requestFinishActivity(act.activityId, act.itemRevision);

    const cancel = document.createElement('button');
    cancel.type = 'button';
    cancel.textContent = 'Cancel';
    cancel.onclick = () => ctx.requestCancelActivity(act.activityId, act.itemRevision);

    nav.append(prev, next, finish, cancel);
    if (act.answer && !act.editing) {
      const edit = document.createElement('button');
      edit.type = 'button';
      edit.textContent = 'Edit Answer';
      edit.onclick = () => ctx.reopenAnswer(act.activityId, act.itemRevision);
      nav.append(edit);
    }
    activityCard.append(nav);
  }

  exploreBtn.onclick = () => {
    if (!world) return;
    const nextSteps = world.steps + 1;
    const nextRegion = REGIONS[nextSteps % REGIONS.length];
    world = { ...world, steps: nextSteps, region: nextRegion, lastLog: 'Explored ' + nextRegion + '.' };
    syncUi(ctx.getState());
  };

  saveBtn.onclick = () => {
    if (!world) return;
    world = { ...world, lastLog: 'Checkpoint requested at step ' + world.steps + '.' };
    ctx.requestSaveCheckpoint(world);
    syncUi(ctx.getState());
  };

  studyBtn.onclick = () => {
    ctx.requestActivity({ topicLabel: world?.region || 'Courtyard' });
  };

  const unsubscribe = ctx.subscribe(syncUi);
  return () => {
    unsubscribe();
    stage.remove();
  };
}
`;

const REACT_MAIN = `import React, { useEffect, useRef, useState } from 'react';
import { mountAdventureAnswer } from './answer-controls.js';
import { normalizeWorldState, applyPendingReceipts } from './world-state.js';

const REGIONS = ['Starlight Courtyard', 'Archive Atrium', 'Observatory Bridge', 'Lantern Vault'];

export function AdventureGame({ state, actions }) {
  const [world, setWorld] = useState(() => normalizeWorldState(state.savedState));
  const worldRef=useRef(world);
  const pendingAckRef = useRef({revision:null,ids:new Set()});
  const panelRef = useRef(null);

  useEffect(() => {
    if (state.phase !== 'world') return;
    const { world: nextWorld, appliedIds } = applyPendingReceipts(worldRef.current, state.pendingReceipts);
    if (appliedIds.length > 0) {
      worldRef.current=nextWorld;setWorld(nextWorld);
      actions.requestSaveCheckpoint(nextWorld);
    }
    if (state.saveStatus === 'saved') {
      const ack=pendingAckRef.current;
      if(ack.revision!==state.saveRevision){ack.revision=state.saveRevision;ack.ids.clear();}
      for(const r of state.pendingReceipts){
        if(state.savedState?.appliedReceiptIds?.includes(r.activityId)&&!ack.ids.has(r.activityId)){
          ack.ids.add(r.activityId);actions.acknowledgeReceipt(r.activityId);
        }
      }
    }
  }, [state.phase, state.pendingReceipts, state.saveStatus, state.saveRevision]);

  const act = state.activity;
  useEffect(() => {
    const node = panelRef.current;
    if (!node) return;
    node.replaceChildren();
    if (act && (!act.answer || act.editing)) {
      mountAdventureAnswer(act.item, node, (answer) => {
        actions.submitAnswer(act.activityId, act.itemRevision, answer);
      }, act.answer);
    }
    return () => node.replaceChildren();
  }, [act?.activityId, act?.itemRevision, act?.editing]);

  const busy = state.phase !== 'world';
  return (
    <section className="adv-stage">
      <header className="adv-header">
        <h2>{world.region}</h2>
        <p>
          Steps: {world.steps} · Stars: {world.stars} · Phase: {state.phase} · Save rev:{' '}
          {state.saveRevision ?? 'New'}
        </p>
        <p role="status">{world.lastLog}</p>
      </header>
      <div className="adv-actions">
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            const nextSteps = world.steps + 1;
            const nextRegion = REGIONS[nextSteps % REGIONS.length];
            const next={ ...world, steps: nextSteps, region: nextRegion, lastLog: 'Explored ' + nextRegion + '.' };worldRef.current=next;setWorld(next);
          }}
        >
          Explore Next Region (+1 Step)
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            const stamped = { ...world, lastLog: 'Checkpoint requested at step ' + world.steps + '.' };
            worldRef.current=stamped;setWorld(stamped);
            actions.requestSaveCheckpoint(stamped);
          }}
        >
          Save Checkpoint
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => actions.requestActivity({ topicLabel: world.region })}
        >
          Request Study Activity
        </button>
      </div>
      {act && (
        <div className="adv-activity">
          <h3>Study Challenge ({act.currentIndex + 1}/{act.total})</h3>
          <div ref={panelRef} className="adv-item-controls" />
          <p role="status">{act.feedback?.feedback || (act.answer && !act.editing ? 'Answer recorded.' : '')}</p>
          <div className="adv-actions">
            <button
              type="button"
              disabled={act.currentIndex === 0}
              onClick={() => actions.previousItem(act.activityId, act.itemRevision)}
            >
              Previous
            </button>
            <button
              type="button"
              disabled={act.currentIndex >= act.total - 1}
              onClick={() => actions.nextItem(act.activityId, act.itemRevision)}
            >
              Next
            </button>
            {act.answer && !act.editing && (
              <button
                type="button"
                onClick={() => actions.reopenAnswer(act.activityId, act.itemRevision)}
              >
                Edit Answer
              </button>
            )}
            <button
              type="button"
              onClick={() => actions.requestFinishActivity(act.activityId, act.itemRevision)}
            >
              Finish Activity
            </button>
            <button
              type="button"
              onClick={() => actions.requestCancelActivity(act.activityId, act.itemRevision)}
            >
              Cancel
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
`;

const CANVAS_MAIN = VANILLA_MAIN.replace(
  '  let world = null;',
  `  let world = null;
  let avatarX = 40;
  const stopDrawing = ctx.onFrame((dt) => {
    const { width, height } = ctx.getViewport();
    const g = ctx.g;
    g.clearRect(0, 0, width, height);
    g.fillStyle = '#0f172a';
    g.fillRect(0, 0, width, height);
    g.fillStyle = '#1e293b';
    g.fillRect(16, 16, Math.max(40, width - 32), Math.max(40, height - 32));
    const targetX = world ? Math.min(Math.max(40, width - 48), 40 + (world.steps % 8) * 32) : 40;
    avatarX += (targetX - avatarX) * Math.min(1, dt * 8);
    g.fillStyle = '#818cf8';
    g.beginPath();
    g.arc(avatarX, height / 2, 16, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#f8fafc';
    g.font = '14px system-ui';
    g.fillText((world?.region || 'Overworld') + ' · ★ ' + (world?.stars || 0), 28, 40);
  });`
).replace('unsubscribe();\n    stage.remove();', 'stopDrawing();\n    unsubscribe();\n    stage.remove();');

const WEB_COMPONENTS_MAIN = `import { renderAdventure } from './adventure-world.js';
import css from './styles.css';

export class StudyAdventureElement extends HTMLElement {
  connectedCallback() {
    if (this.cleanup) return;
    const root = this.shadowRoot || this.attachShadow({ mode: 'open' });
    const style = document.createElement('style');
    style.textContent = ':host{display:block;color:inherit;font:inherit}' + css;
    const stage = document.createElement('div');
    root.replaceChildren(style, stage);
    const stop = renderAdventure({ ...this.ctx, container: stage });
    this.cleanup = () => {
      stop();
      root.replaceChildren();
    };
  }

  disconnectedCallback() {
    const cleanup = this.cleanup;
    this.cleanup = null;
    cleanup?.();
  }
}
`;

const ADVENTURE_CSS = `.adv-stage{padding:16px;display:grid;gap:12px}
.adv-header h2,.adv-header p,.adv-activity h3,.adv-activity p{margin:0}
.adv-header{display:grid;gap:4px;padding:12px;border-radius:12px;background:#1e293b;border:1px solid #334155}
.adv-actions{display:flex;flex-wrap:wrap;gap:8px}
.adv-actions button,.adv-item-controls button{min-height:42px;padding:8px 14px;border:1px solid #64748b;border-radius:8px;background:#312e81;color:#fff;cursor:pointer}
.adv-actions button:disabled{opacity:.5;cursor:not-allowed}
.adv-activity{display:grid;gap:10px;padding:12px;border-radius:12px;background:#0f172a;border:1px solid #4f46e5}
.adv-item-controls{display:grid;gap:8px}
.adv-item-controls label{display:flex;align-items:center;gap:8px}`;

export function createAdventureStarter(
  types: readonly StudyItemType[],
  framework: GameFrameworkId = 'vanilla'
): { entryFile: string; files: GameModuleFile[]; stateVersion: number } {
  validateAdventureSupportedTypes(types);
  if (!isAdventureFrameworkSupported(framework)) {
    throw new Error('Unsupported adventure starter framework.');
  }

  if (framework === 'react') {
    return {
      entryFile: 'src/AdventureGame.jsx',
      stateVersion: 1,
      files: [
        { path: 'src/AdventureGame.jsx', content: REACT_MAIN },
        { path: 'src/world-state.js', content: SHARED_WORLD_STATE_MODULE },
        { path: 'src/answer-controls.js', content: SHARED_ANSWER_CONTROLS },
        { path: 'src/styles.css', content: ADVENTURE_CSS },
      ],
    };
  }

  if (framework === 'web_components') {
    return {
      entryFile: 'src/StudyAdventureElement.js',
      stateVersion: 1,
      files: [
        { path: 'src/StudyAdventureElement.js', content: WEB_COMPONENTS_MAIN },
        { path: 'src/adventure-world.js', content: VANILLA_MAIN },
        { path: 'src/world-state.js', content: SHARED_WORLD_STATE_MODULE },
        { path: 'src/answer-controls.js', content: SHARED_ANSWER_CONTROLS },
        { path: 'src/styles.css', content: ADVENTURE_CSS },
      ],
    };
  }

  if (framework === 'canvas2d') {
    return {
      entryFile: 'src/main.js',
      stateVersion: 1,
      files: [
        { path: 'src/main.js', content: CANVAS_MAIN },
        { path: 'src/world-state.js', content: SHARED_WORLD_STATE_MODULE },
        { path: 'src/answer-controls.js', content: SHARED_ANSWER_CONTROLS },
        { path: 'src/styles.css', content: ADVENTURE_CSS },
      ],
    };
  }

  return {
    entryFile: 'src/main.js',
    stateVersion: 1,
    files: [
      { path: 'src/main.js', content: VANILLA_MAIN },
      { path: 'src/world-state.js', content: SHARED_WORLD_STATE_MODULE },
      { path: 'src/answer-controls.js', content: SHARED_ANSWER_CONTROLS },
      { path: 'src/styles.css', content: ADVENTURE_CSS },
    ],
  };
}
