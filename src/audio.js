// Tiny WebAudio sound effects and a slow synthesised theme: no files at all.

let ctx = null;
let on = true;
let music = null;
let musicAt = 0;
let musicStep = 0;

export function setSound(value) {
  on = Boolean(value);
  if (!on) stopMusic();
}

export function soundOn() {
  return on;
}

function ac() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    try {
      ctx = new AC();
    } catch (e) {
      ctx = null; // no audio device: the game simply stays silent
      return null;
    }
  }
  if (ctx.state === 'suspended') {
    // resume() can reject when the device is busy: silence, never an error.
    const p = ctx.resume();
    if (p && p.catch) p.catch(() => {});
  }
  return ctx;
}

// Each tone is [frequency, duration, wave, volume]; they play one after another.
const TONES = {
  click: [[520, 0.05, 'sine', 0.05]],
  chop: [[190, 0.11, 'triangle', 0.1], [120, 0.15, 'sine', 0.07]],
  mine: [[140, 0.12, 'square', 0.06], [90, 0.16, 'triangle', 0.06]],
  harvest: [[640, 0.08, 'sine', 0.06], [860, 0.1, 'sine', 0.05]],
  plant: [[420, 0.08, 'sine', 0.05], [560, 0.1, 'sine', 0.045]],
  build: [[300, 0.1, 'triangle', 0.09], [450, 0.14, 'triangle', 0.07]],
  sell: [[330, 0.1, 'triangle', 0.08], [200, 0.14, 'sine', 0.06]],
  coin: [[880, 0.07, 'sine', 0.05], [1180, 0.09, 'sine', 0.045]],
  level: [[520, 0.1, 'sine', 0.07], [660, 0.1, 'sine', 0.07], [880, 0.18, 'sine', 0.07]],
  error: [[170, 0.12, 'sawtooth', 0.045]],
};

export function sfx(name) {
  if (!on) return;
  const c = ac();
  if (!c) return;
  const list = TONES[name] || TONES.click;
  try {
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
  } catch (e) {
    // A muted or busy device must never break a tap.
  }
}

// A slow pad, one chord every few seconds: the farm's own theme, no audio file.
// Four chords in a quiet loop, filtered soft, so they sit under the game's sounds.
const CHORDS = [
  [261.63, 329.63, 392.0],
  [293.66, 349.23, 440.0],
  [220.0, 261.63, 329.63],
  [196.0, 246.94, 293.66],
];

export function startMusic() {
  if (music || !on) return;
  const c = ac();
  if (!c) return;
  try {
    const master = c.createGain();
    master.gain.setValueAtTime(0.0001, c.currentTime);
    master.connect(c.destination);
    master.gain.exponentialRampToValueAtTime(0.05, c.currentTime + 5);
    const filter = c.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 1400;
    filter.connect(master);
    music = { master, filter };
    musicAt = c.currentTime;
    musicStep = 0;
  } catch (e) {
    music = null; // a missing audio device only costs the theme
  }
}

export function stopMusic() {
  if (!music || !ctx) return;
  const g = music.master.gain;
  g.cancelScheduledValues(ctx.currentTime);
  g.setValueAtTime(0.0001, ctx.currentTime);
  music = null;
}

// Called from the frame: schedules the next chord when the last one is due.
export function tickMusic() {
  if (!music) return;
  const c = ac();
  if (!c || c.currentTime + 0.4 < musicAt) return;
  const chord = CHORDS[musicStep % CHORDS.length];
  musicStep++;
  const at = Math.max(c.currentTime, musicAt);
  try {
    for (const freq of chord) {
      const osc = c.createOscillator();
      const gain = c.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, at);
      gain.gain.setValueAtTime(0.0001, at);
      gain.gain.exponentialRampToValueAtTime(0.5, at + 1.4);
      gain.gain.exponentialRampToValueAtTime(0.0001, at + 4.4);
      osc.connect(gain).connect(music.filter);
      osc.start(at);
      osc.stop(at + 4.6);
    }
  } catch (e) {
    music = null; // the theme stops, the game never does
  }
  musicAt = at + 4.2;
}
