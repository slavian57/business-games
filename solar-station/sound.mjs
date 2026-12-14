const Context = window.AudioContext ?? window.webkitAudioContext;
const colors = [[329.63, 493.88], [392, 587.33], [440, 659.25], [493.88, 739.99], [587.33, 880]];
const scoreUrl = new URL('./flight-score.wav', import.meta.url);

export function soundboard(button, reducedMotion) {
  let audio;
  let track;
  let resume;
  let noise;
  let scoreBuffer;
  let flightMusic;
  let enabled = Boolean(Context);
  let generation = 0;
  const voices = new Set();
  button.hidden = !enabled;

  function unlock() {
    if (!enabled) return;
    try {
      if (!audio) {
        audio = new Context();
        track = audio.createGain();
        track.gain.value = .58;
        const limiter = audio.createDynamicsCompressor();
        limiter.threshold.value = -17;
        limiter.ratio.value = 4;
        track.connect(limiter).connect(audio.destination);
      }
      if (audio.state !== 'running') resume = audio.resume().catch(() => {});
      if (!reducedMotion.matches) loadScore();
    } catch {
      enabled = false;
      button.hidden = true;
    }
  }

  function voice(node, when, attack, duration, volume, through = node) {
    const env = audio.createGain();
    env.gain.setValueAtTime(.0001, when);
    env.gain.exponentialRampToValueAtTime(volume, when + attack);
    env.gain.exponentialRampToValueAtTime(.0001, when + duration);
    through.connect(env).connect(track);
    node.start(when);
    node.stop(when + duration);
    voices.add(node);
    node.onended = () => voices.delete(node);
  }

  function tone(frequency, start, duration, volume, shape = 'sine', bend = frequency) {
    const oscillator = audio.createOscillator();
    oscillator.type = shape;
    oscillator.frequency.setValueAtTime(frequency, start);
    oscillator.frequency.exponentialRampToValueAtTime(bend, start + duration);
    voice(oscillator, start, .019, duration, volume);
  }

  function engine(when) {
    if (!noise) {
      noise = audio.createBuffer(1, Math.floor(audio.sampleRate * 3.2), audio.sampleRate);
      const sample = noise.getChannelData(0);
      let rumble = 0;
      for (let i = 0; i < sample.length; i += 1) {
        const spark = Math.random() * 2 - 1;
        rumble = rumble * .9 + spark * .1;
        sample[i] = .68 * rumble + .32 * spark;
      }
    }
    const jet = audio.createBufferSource();
    jet.buffer = noise;
    const filter = audio.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(165, when);
    filter.frequency.exponentialRampToValueAtTime(1800, when + 1.03);
    filter.frequency.exponentialRampToValueAtTime(340, when + 3.1);
    jet.connect(filter);
    voice(jet, when, .68, 3.16, .43, filter);
    tone(41, when, 2.85, .087, 'triangle', 88);
    tone(64, when + .21, 2.7, .049, 'sine', 105);
  }

  function loadScore() {
    scoreBuffer ??= fetch(scoreUrl).then(response => {
      if (!response.ok) throw new Error('Flight score unavailable');
      return response.arrayBuffer();
    }).then(data => audio.decodeAudioData(data)).catch(() => {
      scoreBuffer = undefined;
    });
    return scoreBuffer;
  }

  function score(when) {
    const round = generation;
    loadScore().then(buffer => {
      const start = Math.max(when, audio.currentTime);
      const offset = start - when;
      if (round !== generation || !buffer || offset >= buffer.duration) return;
      const music = audio.createBufferSource();
      const volume = audio.createGain();
      volume.gain.setValueAtTime(0, start);
      volume.gain.linearRampToValueAtTime(.76, start + .08);
      music.buffer = buffer;
      music.connect(volume).connect(track);
      music.onended = () => {
        if (flightMusic?.music === music) flightMusic = undefined;
        volume.disconnect();
      };
      flightMusic = { music, volume };
      music.start(start, offset);
    });
  }

  function play(action) {
    const round = generation;
    function schedule() {
      if (enabled && round === generation && audio?.state === 'running') action(audio.currentTime + .025);
    }
    if (audio?.state === 'running') schedule();
    else resume?.then(schedule);
  }

  button.addEventListener('click', () => {
    enabled = !enabled;
    if (enabled) unlock();
    if (track) track.gain.setTargetAtTime(enabled ? .58 : 0, audio.currentTime, .02);
    button.setAttribute('aria-pressed', String(enabled));
    button.querySelector('span').textContent = enabled ? 'Звук вкл.' : 'Звук выкл.';
  });

  return {
    unlock,
    pulse(hops, duration) {
      play(now => {
        tone(148, now, .24, .085, 'triangle', 420);
        hops.forEach((time, index) => {
          tone(277.18 * 2 ** (index / 6), now + time * duration, .22, .047);
        });
      });
    },
    reject() {
      play(now => {
        tone(217, now, .24, .087, 'sine', 120);
        tone(163, now + .065, .25, .055, 'triangle', 93);
      });
    },
    charge(index) {
      play(now => {
        const [base, upper] = colors[index];
        tone(base / 2, now, .46, .10, 'triangle');
        tone(base, now, .52, .073);
        tone(upper, now + .09, .66, .10);
        tone(upper * 2, now + .11, .33, .025);
      });
    },
    launch(cinematic) {
      play(now => {
        engine(now + .42);
        if (cinematic) {
          score(now);
          return;
        }
        [196, 293.66, 392, 493.88, 587.33, 784, 987.77].forEach((frequency, index) => {
          tone(frequency, now + .4 + index * .124, .96, .067, index < 3 ? 'triangle' : 'sine');
        });
      });
    },
    stop() {
      generation += 1;
      voices.forEach(node => node.stop());
      voices.clear();
      if (flightMusic) {
        const { music, volume } = flightMusic;
        const now = audio.currentTime;
        volume.gain.cancelScheduledValues(now);
        volume.gain.setTargetAtTime(0, now, .012);
        music.stop(now + .075);
        flightMusic = undefined;
      }
    },
  };
}
