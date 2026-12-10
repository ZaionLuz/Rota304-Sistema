/** Bipe curto via WebAudio (sem arquivo de áudio). */
let ctx: AudioContext | null = null;
export function beep(times = 2) {
  try {
    ctx ??= new AudioContext();
    for (let i = 0; i < times; i++) {
      const o = ctx.createOscillator(),
        g = ctx.createGain();
      o.type = 'square';
      o.frequency.value = 880 + i * 220;
      g.gain.setValueAtTime(0.0001, ctx.currentTime + i * 0.25);
      g.gain.exponentialRampToValueAtTime(0.25, ctx.currentTime + i * 0.25 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + i * 0.25 + 0.2);
      o.connect(g).connect(ctx.destination);
      o.start(ctx.currentTime + i * 0.25);
      o.stop(ctx.currentTime + i * 0.25 + 0.22);
    }
  } catch {
    /* navegador sem áudio */
  }
}
export const unlockAudio = () => {
  ctx ??= new AudioContext();
  void ctx.resume();
};
