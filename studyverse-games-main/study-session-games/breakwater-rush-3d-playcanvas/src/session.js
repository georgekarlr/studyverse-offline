// Only StudyVerse can advance the study cursor.
export function key(s) {
  return s.encounter.pass + '-' + s.index;
}
export function accepted(s) {
  return s.answer != null && !s.editing && !!s.feedback;
}
export function createBridge(ctx, onState, onError) {
  let pending = null,
    latest = null,
    closed = false,
    timer = 0;
  function clear() {
    clearTimeout(timer);
    pending = null;
  }
  function receive(s) {
    if (closed || !s || (latest && s.revision < latest.revision)) return;
    const before = latest;
    latest = s;
    const action = pending;
    if (action && (s.revision > action.rev || s.remainingSeconds === 0 || s.encounter.defeatPending)) {
      if (
        action.type !== 'submit' ||
        accepted(s) ||
        action.key !== key(s) ||
        s.remainingSeconds === 0 ||
        s.encounter.defeatPending
      )
        clear();
    }
    onState(s, before);
  }
  function issue(type, answer) {
    if (pending || closed) return false;
    const s = ctx.getState(),
      e = s.encounter;
    if (
      !latest ||
      s.revision !== latest.revision ||
      key(s) !== key(latest) ||
      e.paused ||
      e.defeatPending ||
      s.remainingSeconds === 0
    ) {
      receive(s);
      return false;
    }
    if (
      (type === 'submit' && (accepted(s) || e.limitReached)) ||
      (type === 'next' && !e.canAdvance) ||
      (type === 'finish' && !e.eligible)
    )
      return false;
    const token = { type, key: key(s), rev: s.revision };
    pending = token;
    function check() {
      if (closed || pending !== token) return;
      receive(ctx.getState());
      if (pending === token) {
        clear();
        onError(type);
      }
    }
    let ok = false;
    try {
      ok =
        type === 'submit'
          ? ctx.submit(answer, s.revision)
          : type === 'next'
            ? ctx.next(s.revision)
            : type === 'exit'
              ? ctx.requestExit(s.revision)
              : ctx.requestFinish(s.revision);
    } catch {
      ok = false;
    }
    if (pending === token) {
      if (ok) timer = setTimeout(check, 2500);
      else check();
    }
    return !!ok;
  }
  return {
    receive,
    issue,
    busy: () => !!pending,
    dispose() {
      closed = true;
      clear();
    },
  };
}
