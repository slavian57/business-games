let context;
let master;
let texture;
let lastRail = -Infinity;
const background = document.getElementById("background-music");

function init() {
  const Audio = globalThis.AudioContext ?? globalThis.webkitAudioContext;
  if (!Audio) return false;
  context = new Audio();
  master = context.createGain();
  master.gain.value = 0;
  master.connect(context.destination);
  const musicGain = context.createGain();
  musicGain.gain.value = .36;
  context.createMediaElementSource(background).connect(musicGain).connect(master);
  texture = context.createBuffer(1, context.sampleRate, context.sampleRate);
  const samples = texture.getChannelData(0);
  for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
  return true;
}

function tone(frequency, start, duration, volume, destination = master, type = "sine") {
  const source = context.createOscillator();
  const envelope = context.createGain();
  source.type = type;
  source.frequency.value = frequency;
  envelope.gain.setValueAtTime(0.0001, start);
  envelope.gain.exponentialRampToValueAtTime(volume, start + Math.min(.09, duration / 3));
  envelope.gain.exponentialRampToValueAtTime(0.0001, start + duration);
  source.connect(envelope).connect(destination);
  source.start(start);
  source.stop(start + duration);
}

export function updateSound(enabled, volume, withMusic) {
  if (!context && (!enabled || !init())) return;
  if (enabled) context.resume().catch(() => {});
  master.gain.setTargetAtTime(enabled ? volume / 100 : 0, context.currentTime, .075);
  if (enabled && withMusic) {
    if (background.paused) background.play().catch(() => {});
  } else {
    background.pause();
  }
}

export function cue(name, line = "A") {
  if (!context || context.state !== "running") return;
  const now = context.currentTime;
  const pitch = { A: 1, B: .84, C: 1.12 }[line] ?? 1;
  if (name === "rail") {
    if (now - lastRail < .18) return;
    lastRail = now;
    const source = context.createBufferSource();
    const filter = context.createBiquadFilter();
    const envelope = context.createGain();
    const duration = .21 + Math.random() * .28;
    source.buffer = texture;
    source.playbackRate.value = pitch * (.75 + Math.random() * .4);
    filter.type = "bandpass";
    filter.Q.value = 1.2;
    filter.frequency.setValueAtTime(220 * pitch, now);
    filter.frequency.linearRampToValueAtTime(510 * pitch, now + duration);
    envelope.gain.setValueAtTime(.0001, now);
    envelope.gain.exponentialRampToValueAtTime(.23, now + .065);
    envelope.gain.exponentialRampToValueAtTime(.0001, now + duration);
    source.connect(filter).connect(envelope).connect(master);
    source.start(now, Math.random() * .35);
    source.stop(now + duration);
  } else if (name === "ready") {
    tone(523.25 * pitch, now, .33, .09);
    tone(659.25 * pitch, now + .09, .3, .045);
  } else if (name === "wait") {
    tone(244 * pitch, now, .24, .085, master, "triangle");
  } else if (name === "miss") {
    tone(177 * pitch, now, .3, .07, master, "triangle");
    tone(148 * pitch, now + .12, .28, .045);
  } else if (name === "result") {
    [261.6, 329.6, 392, 523.25].forEach((note, index) => tone(note, now + .11 * index, .8, .08));
  }
}
