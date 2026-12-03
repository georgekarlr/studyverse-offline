// 100% offline procedural Web Audio synthesizer for subtle learning & game feedback.

let audioCtx: AudioContext | null = null;

function getContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  if (!audioCtx) {
    audioCtx = new Ctx();
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

export function playFeedbackTone(
  kind: 'correct' | 'incorrect' | 'flip' | 'complete',
  enabled: boolean
): void {
  if (!enabled) return;
  const ctx = getContext();
  if (!ctx) return;

  const now = ctx.currentTime;
  const playNote = (freq: number, start: number, duration: number, type: OscillatorType = 'sine', gainVal = 0.08) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now + start);
    gain.gain.setValueAtTime(0.001, now + start);
    gain.gain.exponentialRampToValueAtTime(gainVal, now + start + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, now + start + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now + start);
    osc.stop(now + start + duration + 0.02);
  };

  switch (kind) {
    case 'correct':
      playNote(523.25, 0, 0.12, 'triangle', 0.07);
      playNote(659.25, 0.08, 0.18, 'triangle', 0.07);
      break;
    case 'incorrect':
      playNote(240, 0, 0.16, 'sine', 0.06);
      playNote(196, 0.1, 0.2, 'sine', 0.05);
      break;
    case 'flip':
      playNote(420, 0, 0.07, 'sine', 0.04);
      break;
    case 'complete':
      playNote(523.25, 0, 0.12, 'triangle', 0.07);
      playNote(659.25, 0.09, 0.12, 'triangle', 0.07);
      playNote(783.99, 0.18, 0.28, 'triangle', 0.08);
      break;
  }
}
