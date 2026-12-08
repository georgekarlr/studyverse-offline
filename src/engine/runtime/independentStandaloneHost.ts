import { installStandalonePresentation } from './standalonePresentation';
import {
  mountPreparedIndependentSandbox,
  type MountedIndependentSandbox,
} from './preparedIndependentSandbox';
import {
  instantiateIndependentGuest,
  type IndependentStandaloneConfig,
} from './independentRunnableContract';
import { InMemoryGameSaveStore } from '../../persistence/inMemoryGameSaveStore';
import type { PublicIndependentState } from './independentTypes';

/** Trusted disposable standalone host for Independent games. No account, SQLite, or study data. */
export function startStandaloneIndependent() {
  const menu = installStandalonePresentation();
  const config = JSON.parse(
    document.getElementById('sv-independent-config')!.textContent!
  ) as IndependentStandaloneConfig;
  const byId = <T extends HTMLElement>(id: string) => document.getElementById('sv-ind-' + id) as T;
  const stage = byId('stage');
  const status = byId('status');
  const feedback = byId('feedback');
  const allowSaveInput = byId<HTMLInputElement>('allow-save');
  const buttons = Object.fromEntries(
    ['save', 'reload', 'reset'].map((key) => [key, byId<HTMLButtonElement>(key)])
  );
  const scope = { moduleId: 'independent-preview', integrationType: 'independent' as const };
  let saves = new InMemoryGameSaveStore();
  let runtime: MountedIndependentSandbox | null = null;
  let state: PublicIndependentState | null = null;
  let active = false;
  let busy = false;
  let generation = 0;

  function refresh() {
    const phase = state?.phase;
    for (const b of Object.values(buttons)) b.disabled = true;
    buttons.reload.disabled = busy;
    buttons.reset.disabled = busy;
    allowSaveInput.disabled = busy;
    if (!active || busy) return;
    buttons.save.disabled = phase !== 'playing' || !allowSaveInput.checked;
  }

  function update(s: PublicIndependentState) {
    state = s;
    status.textContent =
      'Game · ' +
      s.phase.replaceAll('_', ' ') +
      ' · ' +
      (!s.allowSave ? 'Saves disabled' : 'Save ' + (s.saveRevision ?? 'New') + ' · ' + s.saveStatus);
    if (s.saveError) feedback.textContent = s.saveError;
    refresh();
  }

  async function start(reset = false) {
    if (busy) return;
    menu.close();
    busy = true;
    active = false;
    const run = ++generation;
    refresh();
    try {
      await runtime?.dispose();
      runtime = null;
      state = null;
      if (reset) {
        saves = new InMemoryGameSaveStore();
      }
      const allowSave = allowSaveInput.checked;
      saves.registerModule(
        scope.moduleId,
        scope.integrationType,
        config.manifest.state_version,
        null
      );
      const saved = allowSave ? await saves.read(scope) : null;
      const token = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) =>
        b.toString(16).padStart(2, '0')
      ).join('');
      runtime = mountPreparedIndependentSandbox(stage, {
        srcdoc: instantiateIndependentGuest(config.guestDocument, token),
        token,
        savePort: allowSave ? saves : null,
        independent: {
          moduleId: scope.moduleId,
          moduleName: config.manifest.name,
          allowSave,
          stateVersion: config.manifest.state_version,
          resumedFromSave: Boolean(saved),
          initialSavedState: saved?.state ?? null,
          initialSaveRevision: saved?.revision ?? null,
        },
        onState: (s) => {
          if (run === generation) update(s);
        },
        onStarted: () => {
          if (run === generation) {
            active = true;
            refresh();
          }
        },
        onCapabilityDenied: (msg) => {
          if (run === generation) feedback.textContent = msg;
        },
        onExitRequested: () => {
          runtime?.cancelExitConfirm();
        },
        onError: (e) => {
          if (run === generation) {
            active = false;
            feedback.textContent = e;
            refresh();
            menu.open();
          }
        },
      });
    } catch (e) {
      feedback.textContent = e instanceof Error ? e.message : String(e);
      menu.open();
    } finally {
      busy = false;
      refresh();
    }
  }

  buttons.save.onclick = async () => {
    if (busy || !runtime) return;
    busy = true;
    refresh();
    try {
      const result = await runtime.saveNow();
      feedback.textContent = result.ok ? 'Sample checkpoint saved.' : result.error;
    } catch (e) {
      feedback.textContent = String(e);
    } finally {
      busy = false;
      refresh();
    }
  };

  buttons.reload.onclick = () => {
    if (window.confirm('Reload the last sample checkpoint?')) void start();
  };

  buttons.reset.onclick = () => {
    if (window.confirm('Reset this disposable sample game save?')) void start(true);
  };

  allowSaveInput.onchange = () => {
    void start();
  };

  window.addEventListener(
    'pagehide',
    () => {
      generation++;
      void runtime?.dispose();
    },
    { once: true }
  );

  void start();
}
