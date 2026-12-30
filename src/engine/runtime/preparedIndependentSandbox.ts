import { acceptsAssetBytes } from './universal/sandboxBootstrap';
import {gameFrameName} from '../../runtime/gameMode';
import {
  createCoalescedGameSaveCoordinator,
  encodeGameSaveState,
  GAME_SAVE_LIMITS,
} from './gameSaveCodec';
import type { GameSavePort, GameSaveWriteResult } from './gameSaveTypes';
import { INDEPENDENT_PROTOCOL_VERSION } from './independentProtocol';
import type {
  IndependentControllerOptions,
} from './independentTypes';
import type {
  IndependentSaveStatus,
  PublicIndependentState,
} from './independentTypes';
import { createIndependentController } from './independentController';
import {
  MAX_RUNTIME_CONSOLE_TEXT_LENGTH,
  MAX_RUNTIME_ERROR_MESSAGE_LENGTH,
  sanitizeRuntimeText,
} from './runtimeMessageGate';
import type { RuntimeConsoleLevel } from './runtimeTypes';
import { attachScopedAssetBroker, type AssetByteSource, type BindAssetStats } from './assets/scopedAssetBroker';
import { validateGuestDiagnosticPayload, type GuestGraphicsDiagnosticPayload } from './graphicsDiagnostics';

type MountPhase = 'loading' | 'starting' | 'active' | 'disposing' | 'disposed';

export interface PreparedIndependentSandboxOptions {
  readonly srcdoc: string;
  readonly token: string;
  readonly launchToken?: string | null;
  /** Managed player only: wait for an accepted save to settle on teardown. */
  readonly settleAcceptedSave?: boolean;
  readonly savePort: GameSavePort | null;
  readonly assetSource?: AssetByteSource;
  readonly independent: Omit<IndependentControllerOptions, 'token'>;
  readonly onState?: (state: PublicIndependentState) => void;
  readonly onStarted?: () => void;
  readonly onExitRequested?: () => void;
  readonly onSaveResult?: (result: GameSaveWriteResult) => void;
  readonly onCapabilityDenied?: (message: string) => void;
  readonly onError?: (message: string) => void;
  readonly onConsole?: (level: RuntimeConsoleLevel, text: string) => void;
  readonly onDiagnostic?: (payload: GuestGraphicsDiagnosticPayload) => void;
  readonly bindAssetStats?: BindAssetStats;
}

export interface MountedIndependentSandbox {
  readonly frame: HTMLIFrameElement;
  getMountPhase(): MountPhase;
  getState(): PublicIndependentState;
  getLatestGuestState(): unknown | null;
  requestHostExitConfirm(): boolean;
  cancelExitConfirm(): boolean;
  saveNow(stateOverride?: unknown): Promise<GameSaveWriteResult>;
  reloadFromSave(): Promise<boolean>;
  dispose(): Promise<void>;
}

export function mountPreparedIndependentSandbox(
  host: HTMLElement,
  options: PreparedIndependentSandboxOptions
): MountedIndependentSandbox {
  const { token, srcdoc } = options;
  if (!token || !srcdoc) {
    throw new Error('Missing prepared independent game document.');
  }

  const controller = createIndependentController({
    ...options.independent,
    token,
  });

  const frame = document.createElement('iframe');
  frame.setAttribute('sandbox', 'allow-scripts');
  frame.title = options.independent.moduleName;
  frame.style.cssText = 'display:block;width:100%;height:100%;min-height:280px;border:0';
  frame.name = gameFrameName(!!options.onDiagnostic);
  frame.srcdoc = srcdoc;

  let mountPhase: MountPhase = 'loading';
  let loads = 0;
  let consoleCount = 0;
  let currentRevision: number | null = options.independent.allowSave
    ? options.independent.initialSaveRevision
    : null;
  let latestGuestState: unknown | null = options.independent.allowSave
    ? structuredClone(options.independent.initialSavedState)
    : null;
  let disposal: Promise<void> | undefined;
  let resolveDisposal: (() => void) | undefined;
  let disposalTimeout: number | undefined;
  let startupTimeout: number | undefined;

  const post = (type: string, fields: Record<string, unknown> = {}) =>
    frame.contentWindow?.postMessage(
      { version: INDEPENDENT_PROTOCOL_VERSION, token, type, ...fields },
      '*'
    );

  const assetBroker = options.assetSource && acceptsAssetBytes(srcdoc)
    ? attachScopedAssetBroker({
        getExpectedWindow: () => frame.contentWindow,
        token,
        source: options.assetSource,
        isActive: () => mountPhase !== 'disposing' && mountPhase !== 'disposed',
        bindAssetStats: options.bindAssetStats,
        onManagedFailure: (_code,message)=>fail(message),
        onDiagnostic: (level, text) => {
          if (options.onConsole && consoleCount < 200) {
            consoleCount += 1;
            options.onConsole(
              level,
              sanitizeRuntimeText(text, MAX_RUNTIME_CONSOLE_TEXT_LENGTH)
            );
          }
        },
      })
    : null;

  function publish(state = controller.getPublicState()) {
    post('STUDYVERSE_INDEPENDENT_STATE', { state });
    options.onState?.(structuredClone(state));
  }

  const isClosing = () => mountPhase === 'disposing' || mountPhase === 'disposed';

  async function performSaveWrite(state: unknown): Promise<GameSaveWriteResult> {
    if (isClosing()) {
      return {
        ok: false,
        reason: 'stale_launch',
        error: 'Game session is closing.',
      };
    }
    if (!options.independent.allowSave || !options.savePort) {
      return {
        ok: false,
        reason: 'storage_error',
        error: 'Optional saves are disabled for this game session.',
      };
    }
    const encoded = encodeGameSaveState(state);
    if (!encoded.ok) {
      controller.setSaveStatus('error', { error: encoded.error });
      publish();
      return { ok: false, reason: 'invalid_state', error: encoded.error };
    }
    controller.setSaveStatus('saving', { error: null });
    publish();

    let result: GameSaveWriteResult;
    try {
      result = await options.savePort.write({
        scope: {
          moduleId: options.independent.moduleId,
          integrationType: 'independent',
        },
        expectedRevision: currentRevision,
        stateVersion: options.independent.stateVersion,
        state: encoded.cloned,
        expectedLaunchToken: options.launchToken ?? undefined,
      });
    } catch (error) {
      result = {
        ok: false,
        reason: 'storage_error',
        error: error instanceof Error ? error.message : 'Checkpoint storage failed.',
      };
    }

    if (isClosing()) {
      // Never publish state to a closing guest. A still-current managed host
      // may record the durable revision for recovery; stale handles ignore it.
      if(options.settleAcceptedSave&&result.ok)options.onSaveResult?.(result);
      return result;
    }

    if (result.ok) {
      currentRevision = result.record.revision;
      controller.setSaveStatus('saved', {
        revision: result.record.revision,
        savedState: result.record.state,
        error: null,
      });
    } else {
      controller.setSaveStatus('error', { error: result.error });
    }
    publish();
    options.onSaveResult?.(result);
    return result;
  }

  const coordinator = createCoalescedGameSaveCoordinator({
    minIntervalMs: GAME_SAVE_LIMITS.minGuestCheckpointIntervalMs,
    write: (state) => performSaveWrite(state),
  });

  function remove() {
    if (mountPhase === 'disposed') return;
    mountPhase = 'disposed';
    window.clearTimeout(startupTimeout);
    window.clearTimeout(disposalTimeout);
    assetBroker?.dispose();
    window.removeEventListener('message', receive);
    frame.removeEventListener('load', onLoad);
    coordinator.dispose();
    frame.remove();
    resolveDisposal?.();
  }

  function dispose(): Promise<void> {
    if (disposal) return disposal;
    if (mountPhase === 'disposed') return Promise.resolve();
    const notify = mountPhase === 'active' || mountPhase === 'starting';
    mountPhase = 'disposing';
    controller.dispose();
    coordinator.dispose();
    assetBroker?.dispose();
    window.clearTimeout(startupTimeout);
    const frameDisposed = new Promise<void>((resolve) => {
      resolveDisposal = resolve;
    });
    // Remove the iframe on the existing deadline; do not wait for storage
    // before stopping guest execution. Only subsequent launch waits for IO.
    disposal = options.settleAcceptedSave
      ? Promise.all([frameDisposed,coordinator.drainAccepted(),assetBroker?.drainDisposed()]).then(()=>undefined)
      : frameDisposed;
    if (notify) {
      frame.style.display = 'none';
      disposalTimeout = window.setTimeout(remove, 350);
      post('STUDYVERSE_INDEPENDENT_DISPOSE');
    } else {
      remove();
    }
    return disposal;
  }

  function fail(message: string) {
    if (mountPhase === 'disposing' || mountPhase === 'disposed') return;
    const clean = sanitizeRuntimeText(message, MAX_RUNTIME_ERROR_MESSAGE_LENGTH);
    void dispose();
    options.onError?.(clean);
  }

  function onLoad() {
    loads += 1;
    if (loads > 1 && mountPhase !== 'disposing' && mountPhase !== 'disposed') {
      fail('Independent game navigated away from its prepared document.');
    }
  }

  function receive(event: MessageEvent) {
    const d = event.data;
    if (
      event.origin !== 'null' ||
      !frame.contentWindow ||
      event.source !== frame.contentWindow ||
      !d ||
      typeof d !== 'object' ||
      Array.isArray(d) ||
      d.version !== INDEPENDENT_PROTOCOL_VERSION ||
      d.token !== token
    ) {
      return;
    }

    if (mountPhase === 'disposing') {
      if (d.type === 'STUDYVERSE_INDEPENDENT_DISPOSED' && Object.keys(d).length === 3) {
        remove();
      }
      return;
    }
    if (mountPhase === 'disposed') return;

    if (d.type === 'STUDYVERSE_INDEPENDENT_CONSOLE') {
      if (
        options.onConsole &&
        (mountPhase === 'starting' || mountPhase === 'active') &&
        consoleCount < 200 &&
        ['log', 'info', 'warn', 'error'].includes(String(d.level)) &&
        typeof d.text === 'string'
      ) {
        consoleCount += 1;
        options.onConsole(
          d.level as RuntimeConsoleLevel,
          sanitizeRuntimeText(d.text, MAX_RUNTIME_CONSOLE_TEXT_LENGTH)
        );
      }
      return;
    }

    if (d.type === 'STUDYVERSE_INDEPENDENT_DIAGNOSTIC') {
      if (options.onDiagnostic && (mountPhase === 'starting' || mountPhase === 'active')) {
        const validated = validateGuestDiagnosticPayload(d.payload);
        if (validated.ok) {
          options.onDiagnostic(validated.payload);
        }
      }
      return;
    }

    if (d.type === 'STUDYVERSE_INDEPENDENT_ERROR') {
      if (typeof d.message === 'string') {
        fail(d.message);
      }
      return;
    }

    if (d.type === 'STUDYVERSE_INDEPENDENT_READY' && mountPhase === 'loading' && Object.keys(d).length === 3) {
      mountPhase = 'starting';
      publish();
      return;
    }

    if (d.type === 'STUDYVERSE_INDEPENDENT_STARTED' && mountPhase === 'starting' && Object.keys(d).length === 3) {
      mountPhase = 'active';
      window.clearTimeout(startupTimeout);
      controller.markStarted();
      publish();
      options.onStarted?.();
      return;
    }

    if (mountPhase !== 'active') return;

    const decision = controller.handleMessage({
      source: event.source,
      expectedSource: frame.contentWindow,
      origin: event.origin,
      data: d,
    });
    if (!decision.accepted) {
      if (decision.reason === 'capability_denied') {
        options.onCapabilityDenied?.('Save checkpoints are disabled for this session.');
      } else if (decision.reason === 'invalid_state') {
        controller.setSaveStatus('error', { error: 'Checkpoint state must stay bounded (64 KiB max, JSON-safe).' });
        publish();
      }
      return;
    }

    if (decision.kind === 'checkpoint_requested') {
      const encoded = encodeGameSaveState(decision.checkpointState);
      if (!encoded.ok) {
        controller.setSaveStatus('error', { error: encoded.error });
        publish();
        return;
      }
      latestGuestState = structuredClone(encoded.cloned);
      controller.setSaveStatus('saving', { error: null });
      publish();
      void coordinator.requestSave(encoded.cloned);
      return;
    }

    publish(decision.state);

    if (decision.kind === 'exit_requested') {
      options.onExitRequested?.();
    }
  }

  window.addEventListener('message', receive);
  frame.addEventListener('load', onLoad);
  startupTimeout = window.setTimeout(() => fail('Independent game did not start.'), 10000);
  host.append(frame);

  return {
    frame,
    getMountPhase: () => mountPhase,
    getState: controller.getPublicState,
    getLatestGuestState: () => (latestGuestState !== null ? structuredClone(latestGuestState) : null),
    requestHostExitConfirm() {
      if (mountPhase !== 'active' || !controller.requestHostExitConfirm()) return false;
      publish();
      return true;
    },
    cancelExitConfirm() {
      if (mountPhase !== 'active' || !controller.cancelExitConfirm()) return false;
      publish();
      return true;
    },
    async saveNow(stateOverride) {
      if (!options.independent.allowSave || !options.savePort) {
        return {
          ok: false,
          reason: 'storage_error',
          error: 'Optional saves are disabled for this game session.',
        };
      }
      const candidate = stateOverride !== undefined ? stateOverride : latestGuestState;
      if (stateOverride !== undefined) latestGuestState = structuredClone(stateOverride);
      if (candidate === null) {
        return {
          ok: false,
          reason: 'invalid_state',
          error: 'No progress has been checkpointed yet. Play or create a checkpoint in the game first.',
        };
      }
      return coordinator.requestSave(candidate, { bypassRateLimit: true });
    },
    async reloadFromSave() {
      if (!options.independent.allowSave || !options.savePort) return false;
      if (coordinator.hasPending()) return false;
      const record = await options.savePort.read({
        moduleId: options.independent.moduleId,
        integrationType: 'independent',
      });
      if (!record) {
        currentRevision = null;
        latestGuestState = null;
        controller.setSaveStatus('new' as IndependentSaveStatus, {
          revision: null,
          savedState: null,
          error: null,
        });
        publish();
        return false;
      }
      if (record.stateVersion !== options.independent.stateVersion) {
        controller.setSaveStatus('error', {
          error: `Committed save schema v${record.stateVersion} does not match v${options.independent.stateVersion}.`,
        });
        publish();
        return false;
      }
      currentRevision = record.revision;
      latestGuestState = structuredClone(record.state);
      controller.setSaveStatus('saved', {
        revision: record.revision,
        savedState: record.state,
        error: null,
      });
      publish();
      return true;
    },
    dispose,
  };
}
