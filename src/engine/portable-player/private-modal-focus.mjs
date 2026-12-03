// Source: studyverse-hyperdrive-worker b13e5eae02368da0200a31b91ea78362bd0f11fb / private-game-runtime/player/private-modal-focus.mjs
/**
 * Browser-owned keyboard focus containment for a creator-private dialog.
 * Called ONLY by the separate-origin trusted frame on actual native key events.
 * It never sends the event to authored JavaScript or leaves the validated view.
 */
const MAX_MODALS = 8;
const MAX_MODAL_FOCUSABLE = 64;

function visibleWithinView(node, view) {
  // [hidden] is a safely validated markup attribute, but CSS can also hide
  // an ancestor. This is a native trusted-frame geometry check, never an
  // API given to the guest VM.
  return view.contains(node) && !node.closest('[hidden]') &&
    node.getClientRects().length > 0;
}

function focusNative(element) {
  element.focus({preventScroll: true});
}

/**
 * Returns true only when this handler consumed the Tab event.
 * Let native Tab progress between ordinary controls; intervene strictly at
 * the two boundaries, from a newly opened modal, or from outside its scope.
 */
export function containPrivateModalTab(view, event) {
  if (!event.isTrusted || event.key !== 'Tab' ||
      event.altKey || event.ctrlKey || event.metaKey) return false;

  const allModals = view.querySelectorAll('[role="dialog"][aria-modal="true"]');
  if (allModals.length === 0 || allModals.length > MAX_MODALS) return false;
  const activeModals = [...allModals].filter(node => visibleWithinView(node, view));
  if (activeModals.length !== 1) return false;

  const modal = activeModals[0];
  // Only pre-existing allowlisted controls qualify. No anchor, input, form,
  // custom focusability, synthetic tab event, or authored selector evaluation.
  const candidates = modal.querySelectorAll('button,[tabindex="0"]');
  if (candidates.length === 0 || candidates.length > MAX_MODAL_FOCUSABLE)
    return false;
  const focusable = [...candidates].filter(node =>
    node.tabIndex >= 0 && !node.disabled && visibleWithinView(node, view));
  if (focusable.length === 0) return false;

  const first = focusable[0];
  const last = focusable[focusable.length - 1];
  const focused = modal.getRootNode().activeElement;
  const focusOutside = !modal.contains(focused) || focused === modal;
  if (focusOutside || (event.shiftKey && focused === first) ||
      (!event.shiftKey && focused === last)) {
    event.preventDefault();
    focusNative(event.shiftKey ? last : first);
    return true;
  }
  return false;
}
