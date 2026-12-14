// Emberfall Tactics — tiny WebAudio synth: hits, heals, misses, fanfares. No audio files.

let ctx = null;
let enabled = true;

export function setSound(on) { enabled = on; }
export function soundOn() { return enabled; }

function ensure() {
  // Browsers warn if an AudioContext starts before a user gesture; stay silent until then.
  if (navigator.userActivation && !navigator.userActivation.hasBeenActive) return null;
  if (!ctx) {
    try { ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch { ctx = null; }
  }
  if (ctx && ctx.state === 'suspended') ctx.resume();
  return ctx;
}

function tone(freq, dur, type = 'sine', gain = 0.12, slideTo = null, delay = 0) {
  if (!enabled) return;
  const ac = ensure();
  if (!ac) return;
  const t0 = ac.currentTime + delay;
  const osc = ac.createOscillator();
  const g = ac.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
  g.gain.setValueAtTime(gain, t0);
  g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
  osc.connect(g).connect(ac.destination);
  osc.start(t0); osc.stop(t0 + dur + 0.02);
}

export const sfx = {
  select: () => tone(660, 0.07, 'triangle', 0.06),
  move: () => tone(330, 0.1, 'triangle', 0.05, 440),
  hit: () => { tone(180, 0.16, 'sawtooth', 0.11, 70); tone(90, 0.2, 'square', 0.07, 50); },
  crit: () => { tone(880, 0.12, 'sawtooth', 0.1, 1400); tone(140, 0.22, 'sawtooth', 0.12, 60, 0.05); },
  miss: () => tone(520, 0.14, 'sine', 0.07, 260),
  heal: () => { tone(523, 0.16, 'sine', 0.09); tone(784, 0.22, 'sine', 0.09, null, 0.1); },
  skill: () => { tone(440, 0.14, 'triangle', 0.1, 880); tone(1320, 0.18, 'sine', 0.07, null, 0.08); },
  death: () => tone(300, 0.4, 'sawtooth', 0.09, 60),
  turn: () => { tone(392, 0.14, 'triangle', 0.09); tone(587, 0.2, 'triangle', 0.09, null, 0.12); },
  enemyTurn: () => { tone(220, 0.18, 'sawtooth', 0.07); tone(185, 0.26, 'sawtooth', 0.07, null, 0.14); },
  victory: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.32, 'triangle', 0.11, null, i * 0.15)),
  defeat: () => [392, 330, 262, 196].forEach((f, i) => tone(f, 0.36, 'triangle', 0.1, null, i * 0.18)),
};
