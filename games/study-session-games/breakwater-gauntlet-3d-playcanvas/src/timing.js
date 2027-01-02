// Fixed-size samples. Allocate and sort copies only on the paused controls screen.
export function createTimings() {
  const frames = new Float32Array(8192),
    inputs = new Float32Array(256);
  let last = 0,
    count = 0,
    jumps = 0,
    stamp = 0;
  function quantile(a, f) {
    return a[Math.ceil(a.length * f) - 1].toFixed(1);
  }
  return {
    resetClock() {
      last = stamp = 0;
    },
    sample(now) {
      if (last) frames[count++ % frames.length] = now - last;
      last = now;
    },
    jump(time) {
      stamp = time;
    },
    submitted() {
      if (!stamp) return;
      inputs[jumps++ % inputs.length] = Math.max(0, performance.now() - stamp);
      stamp = 0;
    },
    summary() {
      if (!count) return '';
      const f = frames.slice(0, Math.min(count, frames.length)).sort();
      const j = inputs.slice(0, Math.min(jumps, inputs.length)).sort();
      const avg = f.reduce((sum, value) => sum + value, 0) / f.length;
      return (
        Math.round(1000 / avg) +
        ' FPS · ' +
        f.length +
        ' frames\nInterval p50 / p95 / p99    ' +
        quantile(f, 0.5) +
        ' / ' +
        quantile(f, 0.95) +
        ' / ' +
        quantile(f, 0.99) +
        ' ms\nWorst    ' +
        quantile(f, 1) +
        ' ms · Over 50 ms    ' +
        f.reduce((n, ms) => n + Number(ms > 50), 0) +
        (j.length
          ? '\nJump to render submission p95    ' + quantile(j, 0.95) + ' ms (' + j.length + ')'
          : '')
      );
    },
  };
}
