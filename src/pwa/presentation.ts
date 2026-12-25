// Keep a window launched fullscreen distinct from a transient DOM fullscreen
// request. Never attempt to exit fullscreen owned by the OS or another element.
type ExtendedDocument = Document & {
  webkitFullscreenElement?: Element | null;
  webkitFullscreenEnabled?: boolean;
  webkitExitFullscreen?: () => void | Promise<void>;
};
type ExtendedElement = HTMLElement & {webkitRequestFullscreen?: () => void | Promise<void>};

export function fullscreenElement(d: ExtendedDocument = document) {
  return d.fullscreenElement ?? d.webkitFullscreenElement ?? null;
}

export function canPresent(d: ExtendedDocument = document) {
  const root = d.documentElement as ExtendedElement;
  return (d.fullscreenEnabled === true && typeof root.requestFullscreen === 'function' && typeof d.exitFullscreen === 'function') ||
    (d.webkitFullscreenEnabled === true && typeof root.webkitRequestFullscreen === 'function' && typeof d.webkitExitFullscreen === 'function');
}

export async function present(element: ExtendedElement) {
  const d = element.ownerDocument;
  if (d.fullscreenEnabled && typeof element.requestFullscreen === 'function' && typeof d.exitFullscreen==='function') {
    await element.requestFullscreen({navigationUI:'hide'});
  } else if (element.webkitRequestFullscreen) await element.webkitRequestFullscreen();
  else throw Error('Fullscreen unavailable');
}

export async function leavePresentation(d: ExtendedDocument = document) {
  if (d.fullscreenElement) await d.exitFullscreen();
  else if (d.webkitFullscreenElement) await d.webkitExitFullscreen?.();
}

export function systemFullscreen() {
  return typeof window !== 'undefined' && !fullscreenElement() &&
    !!window.matchMedia?.('(display-mode: fullscreen)').matches;
}

export function watchPresentation(change: () => void) {
  const events = ['fullscreenchange','fullscreenerror','webkitfullscreenchange','webkitfullscreenerror'];
  const display = window.matchMedia?.('(display-mode: fullscreen)');
  events.forEach(name => document.addEventListener(name,change));
  display?.addEventListener?.('change',change);
  return () => {
    events.forEach(name => document.removeEventListener(name,change));
    display?.removeEventListener?.('change',change);
  };
}
