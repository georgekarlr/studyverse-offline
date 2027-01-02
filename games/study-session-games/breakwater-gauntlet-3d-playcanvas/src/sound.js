import { Sound, SoundInstance } from 'playcanvas';

// Short one-shot cues. Generate the buffers once on an explicit audio gesture.
export function createSound(application) {
  let manager, clips;
  const voices = new Set();
  function release(voice) {
    voices.delete(voice);
  }
  function enable() {
    try {
      manager = application()?.soundManager;
      const ctx = manager?.context;
      if (!ctx) return false;
      if (!clips) {
        clips = {};
        for (const [id, f, seconds] of [
          ['jump', 490, 0.09],
          ['land', 130, 0.08],
          ['launch', 640, 0.26],
          ['hit', 90, 0.18],
          ['fall', 0, 0.35],
          ['checkpoint', 710, 0.15],
          ['clear', 880, 0.25],
          ['strike', 158, 0.1],
          ['dodge', 0, 0.12],
          ['heal', 654, 0.28],
          ['fire', 0, 0.24],
          ['warn', 260, 0.12],
        ]) {
          const clip = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * seconds), ctx.sampleRate),
            samples = clip.getChannelData(0);
          for (let i = 0; i < samples.length; i++) {
            const q = i / samples.length;
            samples[i] =
              (f
                ? Math.sin(((6.28318 * f * i) / ctx.sampleRate) * (1 + 0.16 * q))
                : Math.random() * 2 - 1) *
              0.12 *
              Math.sin(Math.PI * q) *
              (1 - q);
          }
          clips[id] = new Sound(clip);
        }
      }
      ctx.resume().catch(() => {});
      return true;
    } catch {
      return false;
    }
  }
  return {
    enable,
    play(id) {
      if (!clips?.[id] || voices.size >= 6 || manager.context.state !== 'running') return;
      const voice = new SoundInstance(manager, clips[id], { onStop: release });
      if (voice.play()) voices.add(voice);
    },
    dispose() {
      for (const voice of voices) voice.stop();
      voices.clear();
      manager = null;
      clips = null;
    },
  };
}
