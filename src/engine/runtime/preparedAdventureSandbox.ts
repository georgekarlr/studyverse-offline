import {withAnswerKeyboard} from './answerKeyboard';
import { acceptsAssetBytes } from './universal/sandboxBootstrap';
import {gameFrameName} from '../../runtime/gameMode';
import {hasAppliedAdventureReceipt} from './adventureReceiptCheckpoint';
import type { ActivityCompletionReceipt, StudyItemType } from '../../types/study';
import {
  createCoalescedGameSaveCoordinator,
  encodeGameSaveState,
  GAME_SAVE_LIMITS,
} from './gameSaveCodec';
import type { GameSavePort, GameSaveWriteResult } from './gameSaveTypes';
import {
  ADVENTURE_PROTOCOL_VERSION,
  type AdventureSaveStatus,
  type PublicAdventureState,
} from './adventureProtocol';
import {
  createAdventureController,
  type AdventureActivityAttemptSnapshot,
  type AdventureActivityCompletionSnapshot,
  type AdventureControllerOptions,
} from './adventureController';
import { MAX_RUNTIME_CONSOLE_TEXT_LENGTH, MAX_RUNTIME_ERROR_MESSAGE_LENGTH, sanitizeRuntimeText } from './runtimeMessageGate';
import type { RuntimeConsoleLevel } from './runtimeTypes';
import { attachScopedAssetBroker, type AssetByteSource, type BindAssetStats } from './assets/scopedAssetBroker';
import { validateGuestDiagnosticPayload, type GuestGraphicsDiagnosticPayload } from './graphicsDiagnostics';

type MountPhase = 'loading' | 'starting' | 'active' | 'disposing' | 'disposed';

export interface PreparedAdventureSandboxOptions {
  readonly srcdoc: string;
  readonly token: string;
  readonly launchToken?: string | null;
  /** Managed player only: wait for an accepted save to settle on teardown. */
  readonly settleAcceptedSave?: boolean;
  readonly savePort: GameSavePort;
  readonly assetSource?: AssetByteSource;
  readonly adventure: Omit<AdventureControllerOptions, 'token'>;
  readonly onState?: (state: PublicAdventureState) => void;
  readonly onStarted?: () => void;
  readonly onActivityRequest?: (req: { preferredTypes?: readonly StudyItemType[]; topicLabel?: string }) => void;
  readonly onFinishRequested?: (attempts: readonly AdventureActivityAttemptSnapshot[]) => void;
  readonly onCancelRequested?: () => void;
  readonly onExitRequested?: () => void;
  readonly onAckReceipt?: (activityId: string, committedRevision:number) => Promise<boolean>;
  readonly onSaveResult?: (result: GameSaveWriteResult) => void;
  readonly onError?: (message: string) => void;
  readonly onConsole?: (level: RuntimeConsoleLevel, text: string) => void;
  readonly onDiagnostic?: (payload: GuestGraphicsDiagnosticPayload) => void;
  readonly bindAssetStats?: BindAssetStats;
}

export interface MountedAdventureSandbox {
  readonly frame: HTMLIFrameElement;
  getMountPhase(): MountPhase;
  getState(): PublicAdventureState;
  getLatestGuestState(): unknown | null;
  getActiveQueueEntry(): import('../../types/study').StudyQueueItem | null;
  getActiveActivityEvaluationPreview(): readonly AdventureActivityAttemptSnapshot[] | null;
  getPendingCompletionSnapshot(): AdventureActivityCompletionSnapshot | null;
  requestHostActivity(options?: { preferredTypes?: readonly StudyItemType[]; topicLabel?: string }): 'opened' | 'empty' | 'busy';
  approveActivityRequest(): 'opened' | 'empty' | 'invalid';
  declineActivityRequest(): boolean;
  submitHostAnswer(answer: unknown): { ok: true; state: PublicAdventureState } | { ok: false; error: string };
  navigateActivity(index: number): boolean;
  reopenActivityAnswer(): boolean;
  finishHostActivityToReview(): boolean;
  confirmFinishActivity(): AdventureActivityCompletionSnapshot | null;
  cancelActivity(): boolean;
  applyCompletionCommitted(receipt: ActivityCompletionReceipt): PublicAdventureState;
  abortPendingCompletionToWorld(): boolean;
  requestHostExitConfirm(): boolean;
  cancelExitConfirm(): boolean;
  saveNow(worldStateOverride?: unknown): Promise<GameSaveWriteResult>;
  reloadFromSave(): Promise<boolean>;
  dispose(): Promise<void>;
}

export function mountPreparedAdventureSandbox(
  host: HTMLElement,
  options: PreparedAdventureSandboxOptions
): MountedAdventureSandbox {
  const { token, srcdoc } = options;
  if (!token || !srcdoc) {
    throw new Error('Missing prepared adventure document.');
  }

  const controller = createAdventureController({
    ...options.adventure,
    token,
  });

  const frame = document.createElement('iframe');
  frame.setAttribute('sandbox', 'allow-scripts');
  frame.title = options.adventure.moduleName;
  frame.style.cssText = 'display:block;width:100%;height:100%;min-height:280px;border:0';
  frame.name = gameFrameName(!!options.onDiagnostic);
  frame.srcdoc = withAnswerKeyboard(srcdoc);

  let mountPhase: MountPhase = 'loading';
  let loads = 0;
  let consoleCount = 0;
  let currentRevision: number | null = options.adventure.initialSaveRevision;
  let latestGuestState: unknown | null = structuredClone(options.adventure.initialSavedState);
  const acknowledging=new Set<string>();
  let disposal: Promise<void> | undefined;
  let resolveDisposal: (() => void) | undefined;
  let disposalTimeout: number | undefined;
  let startupTimeout: number | undefined;

  const post = (type: string, fields: Record<string, unknown> = {}) =>
    frame.contentWindow?.postMessage(
      { version: ADVENTURE_PROTOCOL_VERSION, token, type, ...fields },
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
    post('STUDYVERSE_ADVENTURE_STATE', { state });
    options.onState?.(structuredClone(state));
  }

  async function performSaveWrite(state: unknown): Promise<GameSaveWriteResult> {
    if (mountPhase === 'disposing' || mountPhase === 'disposed') {
      return {
        ok: false,
        reason: 'stale_launch',
        error: 'Adventure session is closing.',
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

    let result:GameSaveWriteResult;
    try{result = await options.savePort.write({
      scope: {
        moduleId: options.adventure.moduleId,
        integrationType: 'study_adventure',
      },
      expectedRevision: currentRevision,
      stateVersion: options.adventure.stateVersion,
      state: encoded.cloned,
      expectedLaunchToken: options.launchToken ?? undefined,
    });}catch(error){result={ok:false,reason:'storage_error',error:error instanceof Error?error.message:'Checkpoint storage failed.'};}

    const isDisposedNow = () => mountPhase === 'disposed'||mountPhase==='disposing';
    if (isDisposedNow()) {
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
      post('STUDYVERSE_ADVENTURE_DISPOSE');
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
      fail('Adventure game navigated away from its prepared document.');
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
      d.version !== ADVENTURE_PROTOCOL_VERSION ||
      d.token !== token
    ) {
      return;
    }

    if (mountPhase === 'disposing') {
      if (d.type === 'STUDYVERSE_ADVENTURE_DISPOSED' && Object.keys(d).length === 3) {
        remove();
      }
      return;
    }
    if (mountPhase === 'disposed') return;

    if (d.type === 'STUDYVERSE_ADVENTURE_CONSOLE') {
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

    if (d.type === 'STUDYVERSE_ADVENTURE_DIAGNOSTIC') {
      if (options.onDiagnostic && (mountPhase === 'starting' || mountPhase === 'active')) {
        const validated = validateGuestDiagnosticPayload(d.payload);
        if (validated.ok) {
          options.onDiagnostic(validated.payload);
        }
      }
      return;
    }

    if (d.type === 'STUDYVERSE_ADVENTURE_ERROR') {
      if (typeof d.message === 'string') {
        fail(d.message);
      }
      return;
    }

    if (d.type === 'STUDYVERSE_ADVENTURE_READY' && mountPhase === 'loading' && Object.keys(d).length === 3) {
      mountPhase = 'starting';
      publish();
      return;
    }

    if (d.type === 'STUDYVERSE_ADVENTURE_STARTED' && mountPhase === 'starting' && Object.keys(d).length === 3) {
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
    if (!decision.accepted) return;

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

    if (decision.kind === 'ack_receipt' && decision.receiptActivityId) {
      const targetId = decision.receiptActivityId;
      const committed=controller.getPublicState();
      if(acknowledging.has(targetId)||committed.saveStatus!=='saved'||committed.saveRevision===null||
         !hasAppliedAdventureReceipt(committed.savedState,targetId)||!options.onAckReceipt)return;
      acknowledging.add(targetId);
      void (async()=>{
        try{
          const ok=await options.onAckReceipt!(targetId,committed.saveRevision!);
          if(mountPhase!=='active')return;
          if(ok){if(controller.markReceiptAcknowledged(targetId))publish();}
          else{controller.setSaveStatus('error',{error:'Reward delivery is still pending. Save a checkpoint and retry.'});publish();}
        }catch(error){
          if(mountPhase==='active'){controller.setSaveStatus('error',{error:error instanceof Error?error.message:'Reward acknowledgement failed; receipt retained.'});publish();}
        }finally{acknowledging.delete(targetId);}
      })();
      return;
    }

    publish(decision.state);

    if (decision.kind === 'activity_requested' && decision.activityRequest) {
      options.onActivityRequest?.(decision.activityRequest);
    } else if (decision.kind === 'finish_requested') {
      options.onFinishRequested?.(controller.getActiveActivityEvaluationPreview() ?? []);
    } else if (decision.kind === 'cancel_requested') {
      options.onCancelRequested?.();
    } else if (decision.kind === 'exit_requested') {
      options.onExitRequested?.();
    }
  }

  window.addEventListener('message', receive);
  frame.addEventListener('load', onLoad);
  startupTimeout = window.setTimeout(() => fail('Adventure game did not start.'), 10000);
  host.append(frame);

  return {
    frame,
    getMountPhase: () => mountPhase,
    getState: controller.getPublicState,
    getLatestGuestState: () => (latestGuestState !== null ? structuredClone(latestGuestState) : null),
    getActiveQueueEntry: controller.getActiveQueueEntry,
    getActiveActivityEvaluationPreview: controller.getActiveActivityEvaluationPreview,
    getPendingCompletionSnapshot: controller.getPendingCompletionSnapshot,
    requestHostActivity(reqOpts) {
      if (mountPhase !== 'active') return 'busy';
      const outcome = controller.requestHostActivity(reqOpts);
      if (outcome === 'opened') publish();
      return outcome;
    },
    approveActivityRequest() {
      if (mountPhase !== 'active') return 'invalid';
      const outcome = controller.approveActivityRequest();
      publish();
      return outcome;
    },
    declineActivityRequest() {
      if (mountPhase !== 'active') return false;
      const ok = controller.declineActivityRequest();
      if (ok) publish();
      return ok;
    },
    submitHostAnswer(answer) {
      if (mountPhase !== 'active') return { ok: false, error: 'Adventure is not active.' };
      const res = controller.submitHostAnswer(answer);
      if (res.ok) publish(res.state);
      return res;
    },
    navigateActivity(index) {
      if (mountPhase !== 'active' || !controller.navigateActivity(index)) return false;
      publish();
      return true;
    },
    reopenActivityAnswer() {
      if (mountPhase !== 'active' || !controller.reopenActivityAnswer()) return false;
      publish();
      return true;
    },
    finishHostActivityToReview() {
      if (mountPhase !== 'active' || !controller.finishHostActivityToReview()) return false;
      publish();
      return true;
    },
    confirmFinishActivity() {
      if (mountPhase !== 'active') return null;
      const snap = controller.confirmFinishActivity();
      if (snap) publish();
      return snap;
    },
    cancelActivity() {
      if (mountPhase !== 'active' || !controller.cancelActivity()) return false;
      publish();
      return true;
    },
    applyCompletionCommitted(receipt) {
      const next = controller.applyCompletionCommitted(receipt);
      publish(next);
      return next;
    },
    abortPendingCompletionToWorld() {
      const ok = controller.abortPendingCompletionToWorld();
      if (ok) publish();
      return ok;
    },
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
    async saveNow(worldStateOverride) {
      const candidate = worldStateOverride !== undefined ? worldStateOverride : latestGuestState;
      if(worldStateOverride!==undefined)latestGuestState=structuredClone(worldStateOverride);
      if (candidate === null) {
        return {
          ok: false,
          reason: 'invalid_state',
          error: 'No world state has been checkpointed yet. Play or create a checkpoint in the world first.',
        };
      }
      return coordinator.requestSave(candidate, { bypassRateLimit: true });
    },
    async reloadFromSave() {
      if(coordinator.hasPending())return false;
      const record = await options.savePort.read({
        moduleId: options.adventure.moduleId,
        integrationType: 'study_adventure',
      });
      if (!record) {
        currentRevision = null;
        latestGuestState = null;
        controller.setSaveStatus('new' as AdventureSaveStatus, {
          revision: null,
          savedState: null,
          error: null,
        });
        publish();
        return false;
      }
      if (record.stateVersion !== options.adventure.stateVersion) {
        controller.setSaveStatus('error', {
          error: `Committed save schema v${record.stateVersion} does not match v${options.adventure.stateVersion}.`,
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
