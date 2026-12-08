// Document-wide presentation only; no study or game ownership.
export type DeviceFullscreenMode = 'windowed' | 'app' | 'other';
type FullscreenPort = {
  mode: () => DeviceFullscreenMode;
  supported: () => boolean;
  enter: () => Promise<void>;
  exit: () => Promise<void>;
  listen: (change: () => void) => () => void;
};
type FullscreenState = { mode: DeviceFullscreenMode; supported: boolean; pending: boolean; notice: string };

export function createDeviceFullscreenController(port: FullscreenPort) {
  let state: FullscreenState = {mode:port.mode(), supported:port.supported(), pending:false, notice:''};
  const listeners = new Set<() => void>();
  let stop: (() => void) | null = null;
  function update(patch: Partial<FullscreenState>) {
    const next = {...state,...patch};
    if (Object.keys(patch).every(key => next[key as keyof FullscreenState] === state[key as keyof FullscreenState])) return;
    state = next;
    for (const listener of listeners) listener();
  }
  function refresh() {
    update({mode:port.mode(),supported:port.supported()});
  }
  async function toggle() {
    if (state.pending) return;
    refresh();
    if (state.mode === 'other') {
      update({notice:'Exit the active game or preview fullscreen using its own controls first.'});
      return;
    }
    if (state.mode !== 'app' && !state.supported) {
      update({notice:'Device fullscreen is unavailable in this browser. Continue using the available screen.'});
      return;
    }
    const leaving = state.mode === 'app';
    update({pending:true,notice:''});
    try {
      // Invoke before any await: browser fullscreen requires a trusted gesture.
      if (leaving) await port.exit();
      else await port.enter();
      refresh();
      if (leaving ? state.mode === 'app' : state.mode !== 'app') {
        update({notice:'The browser did not change fullscreen mode.'});
      }
    } catch {
      update({notice:leaving
        ? 'Could not exit fullscreen. Use your browser or device fullscreen exit control.'
        : 'Device fullscreen was unavailable or declined. The app still works normally.'});
    } finally {
      update({mode:port.mode(),supported:port.supported(),pending:false});
    }
  }
  return {
    getSnapshot: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      if (!stop) stop = port.listen(refresh);
      refresh();
      return () => {
        listeners.delete(listener);
        if (!listeners.size) {stop?.();stop=null;}
      };
    },
    toggle,
  };
}

/** Runtime feature detection: DOM typings declare these methods even on browsers
 * that omit them. Check actual function types rather than function truthiness. */
export function supportsDeviceFullscreen(d: { fullscreenEnabled?: unknown; documentElement?: { requestFullscreen?: unknown } | null; exitFullscreen?: unknown } | null): boolean {
  return d?.fullscreenEnabled === true &&
    typeof d.documentElement?.requestFullscreen === 'function' &&
    typeof d.exitFullscreen === 'function';
}

const doc = () => typeof document === 'undefined' ? null : document;
export const deviceFullscreenController = createDeviceFullscreenController({
  mode: () => {
    const d = doc();
    return !d?.fullscreenElement ? 'windowed' : d.fullscreenElement === d.documentElement ? 'app' : 'other';
  },
  supported: () => {
    const d = doc();
    return supportsDeviceFullscreen(d);
  },
  enter: async () => {
    const d = doc();
    if (!d || !supportsDeviceFullscreen(d)) throw Error('Unavailable');
    await d.documentElement.requestFullscreen({navigationUI:'hide'});
  },
  exit: async () => {
    const d = doc();
    // Never take ownership of a game or other element's fullscreen session.
    if (d && d.fullscreenElement === d.documentElement && typeof d.exitFullscreen === 'function') await d.exitFullscreen();
  },
  listen: change => {
    const d = doc();
    d?.addEventListener('fullscreenchange',change);
    d?.addEventListener('fullscreenerror',change);
    return () => {
      d?.removeEventListener('fullscreenchange',change);
      d?.removeEventListener('fullscreenerror',change);
    };
  },
});
