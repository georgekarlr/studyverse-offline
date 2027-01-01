import { installStandalonePresentation } from './standalonePresentation';
import { INDEPENDENT_PROTOCOL_VERSION } from './independentProtocol';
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
import { createLaunchGenerationCoordinator } from './launchGeneration';
import { sanitizePlayerRuntimeMessage } from './graphicsDiagnostics';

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
  const launches = createLaunchGenerationCoordinator();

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
    menu.close();
    busy = true;
    active = false;
    const handle = launches.beginLaunch();
    refresh();
    try {
      await handle.previousDisposed;
      if (!handle.isCurrent()) return;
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
      if (!handle.isCurrent()) return;
      const token = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) =>
        b.toString(16).padStart(2, '0')
      ).join('');
      const mounted = mountPreparedIndependentSandbox(stage, {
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
          if (handle.isCurrent()) update(s);
        },
        onStarted: () => {
          if (handle.isCurrent()) {
            active = true;
            refresh();
          }
        },
        onCapabilityDenied: (msg) => {
          if (handle.isCurrent()) feedback.textContent = msg;
        },
        onExitRequested: () => {
          runtime?.cancelExitConfirm();
        },
        onError: (e) => {
          if (handle.isCurrent()) {
            active = false;
            feedback.textContent = sanitizePlayerRuntimeMessage(e);
            refresh();
            menu.open();
          }
        },
      });
      const disconnect=menu.bind(mounted.frame,token,INDEPENDENT_PROTOCOL_VERSION);
      handle.onCleanup(async () => {
        disconnect();
        if (runtime === mounted) runtime = null;
        await mounted.dispose();
      });
      if (!handle.isCurrent()) {
        await handle.dispose();
        return;
      }
      runtime = mounted;
    } catch (e) {
      if (handle.isCurrent()) {
        feedback.textContent = sanitizePlayerRuntimeMessage(e instanceof Error ? e.message : String(e));
        menu.open();
      }
    } finally {
      if (handle.isCurrent()) {
        busy = false;
        refresh();
      }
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

  const onPageHide = (event: PageTransitionEvent) => {
    if (event.persisted) return;
    window.removeEventListener('pagehide', onPageHide);
    void launches.disposeAll();
  };
  window.addEventListener('pagehide', onPageHide);

  void start();
}
