// Tiny WebAudio sound effects: no files, just short synthesised blips.

let ctx = null;
let on = true;

export function setSound(value) {
  on = Boolean(value);
}

export function soundOn() {
  return on;
}

function ac() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

// Each tone is [frequency, duration, wave, volume]; they play one after another.
const TONES = {
  click: [[520, 0.05, 'sine', 0.05]],
  chop: [[190, 0.11, 'triangle', 0.1], [120, 0.15, 'sine', 0.07]],
  mine: [[140, 0.12, 'square', 0.06], [90, 0.16, 'triangle', 0.06]],
  harvest: [[640, 0.08, 'sine', 0.06], [860, 0.1, 'sine', 0.05]],
  build: [[300, 0.1, 'triangle', 0.09], [450, 0.14, 'triangle', 0.07]],
  coin: [[880, 0.07, 'sine', 0.05], [1180, 0.09, 'sine', 0.045]],
  level: [[520, 0.1, 'sine', 0.07], [660, 0.1, 'sine', 0.07], [880, 0.18, 'sine', 0.07]],
  error: [[170, 0.12, 'sawtooth', 0.045]],
};

export function sfx(name) {
  if (!on) return;
  const c = ac();
  if (!c) return;
  const list = TONES[name] || TONES.click;
  let at = c.currentTime;
  for (const [freq, dur, type, vol] of list) {
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, at);
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(vol, at + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    osc.connect(gain).connect(c.destination);
    osc.start(at);
    osc.stop(at + dur + 0.03);
    at += dur * 0.6;
  }
}
