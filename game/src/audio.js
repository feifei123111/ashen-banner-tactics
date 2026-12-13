// Ashen Banner — synthesized sound. No audio files: every effect is a few oscillators
// and a noise burst shaped by an envelope, so the game ships silent until first input.

let ctx = null;
let muted = false;

export function setMuted(value) { muted = value; }
export function isMuted() { return muted; }

function audio() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

function tone(freq, dur, { type = 'sine', gain = 0.12, slide = 0, delay = 0 } = {}) {
  const ac = audio();
  if (!ac || muted) return;
  const t0 = ac.currentTime + delay;
  const osc = ac.createOscillator();
  const amp = ac.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t0 + dur);
  amp.gain.setValueAtTime(gain, t0);
  amp.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(amp).connect(ac.destination);
  osc.start(t0);
  osc.stop(t0 + dur + 0.02);
}

function noise(dur, { gain = 0.1, delay = 0, low = 400, high = 3000 } = {}) {
  const ac = audio();
  if (!ac || muted) return;
  const t0 = ac.currentTime + delay;
  const len = Math.max(1, Math.floor(ac.sampleRate * dur));
  const buffer = ac.createBuffer(1, len, ac.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = ac.createBufferSource();
  src.buffer = buffer;
  const filter = ac.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.setValueAtTime((low + high) / 2, t0);
  filter.Q.value = 0.8;
  const amp = ac.createGain();
  amp.gain.setValueAtTime(gain, t0);
  amp.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  src.connect(filter).connect(amp).connect(ac.destination);
  src.start(t0);
}

// One named effect per game event; main.js calls sfx('sword') and never touches WebAudio.
export function sfx(name) {
  switch (name) {
    case 'select': tone(660, 0.07, { type: 'triangle', gain: 0.06 }); break;
    case 'move': noise(0.09, { gain: 0.05, low: 200, high: 900 }); break;
    case 'step': tone(180, 0.05, { type: 'triangle', gain: 0.04 }); break;
    case 'sword': noise(0.16, { gain: 0.14, low: 1200, high: 5200 }); tone(220, 0.12, { type: 'sawtooth', gain: 0.05, slide: -140 }); break;
    case 'bow': tone(900, 0.14, { type: 'triangle', gain: 0.08, slide: -520 }); noise(0.1, { gain: 0.06, low: 2000, high: 6000 }); break;
    case 'magic': tone(320, 0.34, { type: 'sawtooth', gain: 0.07, slide: 640 }); noise(0.3, { gain: 0.1, low: 300, high: 2400 }); break;
    case 'heal': [523, 659, 784].forEach((f, i) => tone(f, 0.22, { type: 'sine', gain: 0.08, delay: i * 0.09 })); break;
    case 'hurt': tone(140, 0.18, { type: 'square', gain: 0.08, slide: -60 }); break;
    case 'miss': noise(0.12, { gain: 0.07, low: 2400, high: 7000 }); break;
    case 'crit': tone(1180, 0.2, { type: 'square', gain: 0.09, slide: -500 }); noise(0.2, { gain: 0.16, low: 900, high: 6000 }); break;
    case 'death': tone(300, 0.5, { type: 'triangle', gain: 0.1, slide: -240 }); break;
    case 'levelup': [392, 523, 659, 784].forEach((f, i) => tone(f, 0.26, { type: 'triangle', gain: 0.09, delay: i * 0.1 })); break;
    case 'turn': tone(440, 0.1, { type: 'triangle', gain: 0.05 }); tone(587, 0.12, { type: 'triangle', gain: 0.05, delay: 0.09 }); break;
    case 'victory': [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.42, { type: 'triangle', gain: 0.1, delay: i * 0.16 })); break;
    case 'defeat': [392, 330, 262, 196].forEach((f, i) => tone(f, 0.5, { type: 'triangle', gain: 0.1, delay: i * 0.2 })); break;
    case 'banner': tone(784, 0.16, { type: 'triangle', gain: 0.09 }); tone(1046, 0.24, { type: 'triangle', gain: 0.09, delay: 0.12 }); break;
    default: break;
  }
}
