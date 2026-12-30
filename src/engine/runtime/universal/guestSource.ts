// Development transforms can add a function-name annotation. Keep the
// serialized function independent of any helpers in the host bundle.
export function guestSource(fn:Function) {
  const source=fn.toString();
  return source.includes('__name(') ? `((__name)=>${source})(value=>value)` : `(${source})`;
}
