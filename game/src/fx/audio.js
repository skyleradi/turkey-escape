// Sound, synthesised at run time with the Web Audio API. The game ships no audio files: every
// footstep, gobble, bark and sting below is built from oscillators and filtered noise.
//
// The graph is one master gain with two buses under it, effects and music, and a convolution send
// that gives the outdoors its tail. Voices are short-lived nodes scheduled on the context clock, so
// nothing is polled and nothing leaks: each source stops itself.
export function createAudio() {
  const state = {
    ctx: null,
    master: null,
    effects: null,
    music: null,
    send: null,
    noise: null,
    ready: false,
    muted: false,
    volume: 0.7,
    musicVolume: 0.35,
  };

  // The looping beds, kept so update() can ride their gains against the world.
  const beds = { wind: null, windGain: null, water: null, waterGain: null };

  // A slow generative figure: which scale degree comes next, and when.
  let beat = 0;
  let beatTimer = 0;

  /**
   * Two seconds of brown noise. Integrating white noise tilts the spectrum down, which is what makes
   * it read as wind or water rather than as static, and it is cheap to build once and loop forever.
   */
  function buildNoise() {
    const frames = state.ctx.sampleRate * 2;
    const buffer = state.ctx.createBuffer(1, frames, state.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let walk = 0;
    for (let i = 0; i < frames; i += 1) {
      walk = (walk + 0.02 * (Math.random() * 2 - 1)) / 1.02;
      data[i] = walk * 3.5;
    }
    return buffer;
  }

  /** A decaying noise impulse: the valley's own reverb tail, generated rather than loaded. */
  function buildImpulse(seconds) {
    const frames = Math.floor(state.ctx.sampleRate * seconds);
    const impulse = state.ctx.createBuffer(2, frames, state.ctx.sampleRate);
    for (let channel = 0; channel < 2; channel += 1) {
      const data = impulse.getChannelData(channel);
      for (let i = 0; i < frames; i += 1) {
        data[i] = (Math.random() * 2 - 1) * (1 - i / frames) ** 2.6;
      }
    }
    return impulse;
  }

  function init() {
    if (state.ctx) return true;
    const Ctor = window.AudioContext || window.webkitAudioContext;
    if (!Ctor) return false;

    state.ctx = new Ctor();

    state.master = state.ctx.createGain();
    state.master.gain.value = state.muted ? 0 : state.volume;
    state.master.connect(state.ctx.destination);

    state.effects = state.ctx.createGain();
    state.effects.gain.value = 0.9;
    state.effects.connect(state.master);

    state.music = state.ctx.createGain();
    state.music.gain.value = state.musicVolume;
    state.music.connect(state.master);

    const reverb = state.ctx.createConvolver();
    reverb.buffer = buildImpulse(1.8);
    state.send = state.ctx.createGain();
    state.send.gain.value = 0.24;
    state.send.connect(reverb);
    reverb.connect(state.master);

    state.noise = buildNoise();
    state.ready = true;
    return true;
  }

  function resume() {
    if (!state.ctx) init();
    if (state.ctx && state.ctx.state === 'suspended') state.ctx.resume();
  }

  /** Route a finished voice into the effects bus, optionally panned and optionally sent to reverb. */
  function place(node, pan, send) {
    let tail = node;
    if (state.ctx.createStereoPanner) {
      const panner = state.ctx.createStereoPanner();
      panner.pan.value = Math.max(-1, Math.min(1, pan));
      tail.connect(panner);
      tail = panner;
    }
    tail.connect(state.effects);

    if (send > 0) {
      const tap = state.ctx.createGain();
      tap.gain.value = send;
      tail.connect(tap);
      tap.connect(state.send);
    }
  }

  /**
   * A pitched voice with an exponential envelope. `endFreq` glides the pitch, which is how a gobble
   * wobbles and a fall whistle drops.
   */
  function tone(spec) {
    if (!state.ctx || state.muted) return;

    const {
      freq = 440, endFreq = null, type = 'sine', dur = 0.16, gain = 0.2,
      attack = 0.005, decay = null, pan = 0, send = 0.1, when = 0,
    } = spec;

    const at = state.ctx.currentTime + when;
    const release = decay ?? dur;

    const osc = state.ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, at);
    if (endFreq !== null) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), at + dur);
    }

    // Exponential ramps cannot touch zero, so the envelope rides between two small floors.
    const env = state.ctx.createGain();
    env.gain.setValueAtTime(0.0001, at);
    env.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), at + attack);
    env.gain.exponentialRampToValueAtTime(0.0001, at + release);

    osc.connect(env);
    place(env, pan, send);
    osc.start(at);
    osc.stop(at + release + 0.05);
  }

  /** A filtered noise burst: grit underfoot, a wing flap, a scrape, a splash. */
  function hiss(spec) {
    if (!state.ctx || state.muted || !state.noise) return;

    const {
      dur = 0.12, gain = 0.18, filter = 'bandpass', freq = 900, q = 1.2,
      pan = 0, send = 0.08, when = 0, sweepTo = null,
    } = spec;

    const at = state.ctx.currentTime + when;

    const source = state.ctx.createBufferSource();
    source.buffer = state.noise;
    source.loop = true;

    const band = state.ctx.createBiquadFilter();
    band.type = filter;
    band.frequency.setValueAtTime(freq, at);
    if (sweepTo) band.frequency.exponentialRampToValueAtTime(Math.max(60, sweepTo), at + dur);
    band.Q.value = q;

    const env = state.ctx.createGain();
    env.gain.setValueAtTime(0.0001, at);
    env.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), at + 0.008);
    env.gain.exponentialRampToValueAtTime(0.0001, at + dur);

    source.connect(band);
    band.connect(env);
    place(env, pan, send);
    source.start(at);
    source.stop(at + dur + 0.05);
  }

  /** A short run of notes, evenly spaced: the shape most of the jingles share. */
  function arpeggio(freqs, spec) {
    freqs.forEach((freq, i) => tone({ ...spec, freq, when: (spec.when ?? 0) + i * (spec.step ?? 0.16) }));
  }

  /** A run of noise bursts, for digging, building and anything with repeated impacts. */
  function knocks(count, spec) {
    const { rise = 0, step = 0.11, ...rest } = spec;
    for (let i = 0; i < count; i += 1) {
      hiss({ ...rest, freq: spec.freq + i * rise, when: i * step });
    }
  }

  // One entry per name the game asks for. Each is a recipe over the two builders above, which keeps
  // the sound design legible: you can read what a bark is made of.
  const VOICES = {
    step: (pan) => hiss({ dur: 0.07, gain: 0.055, freq: 620, q: 0.9, pan, send: 0.05 }),
    stepRun: (pan) => hiss({ dur: 0.06, gain: 0.085, freq: 780, q: 0.8, pan, send: 0.05 }),
    stepSneak: (pan) => hiss({ dur: 0.09, gain: 0.03, freq: 420, q: 1.1, pan, send: 0.03 }),

    jump: () => {
      hiss({ dur: 0.16, gain: 0.1, freq: 900, sweepTo: 420, q: 0.8 });
      tone({ freq: 320, endFreq: 520, type: 'triangle', dur: 0.14, gain: 0.07 });
    },
    land: () => {
      hiss({ dur: 0.14, gain: 0.13, freq: 340, q: 0.7 });
      tone({ freq: 120, endFreq: 70, type: 'sine', dur: 0.18, gain: 0.11 });
    },

    // A gobble is a fast pulse train that slides down, with breath over the top.
    gobble: () => {
      for (let i = 0; i < 7; i += 1) {
        tone({ freq: 380 + i * 26, endFreq: 300 + i * 18, type: 'sawtooth', dur: 0.05, gain: 0.075, when: i * 0.038, send: 0.2 });
      }
      hiss({ dur: 0.3, gain: 0.05, freq: 1400, q: 2.2, send: 0.2 });
    },

    hurt: () => {
      tone({ freq: 260, endFreq: 110, type: 'square', dur: 0.24, gain: 0.16 });
      hiss({ dur: 0.2, gain: 0.12, freq: 500, q: 0.6 });
    },
    pickup: () => {
      tone({ freq: 720, endFreq: 1080, type: 'triangle', dur: 0.1, gain: 0.1 });
      tone({ freq: 1080, type: 'sine', dur: 0.14, gain: 0.06, when: 0.06 });
    },
    craft: () => {
      arpeggio([420, 600, 780], { type: 'triangle', dur: 0.09, gain: 0.075, step: 0.07 });
      hiss({ dur: 0.22, gain: 0.05, freq: 1600, q: 1.4 });
    },
    gate: () => {
      hiss({ dur: 0.55, gain: 0.1, freq: 320, sweepTo: 900, q: 3.2, send: 0.3 });
      tone({ freq: 180, endFreq: 240, type: 'sawtooth', dur: 0.4, gain: 0.05, send: 0.3 });
    },
    hide: () => hiss({ dur: 0.24, gain: 0.07, freq: 700, sweepTo: 300, q: 1.6 }),
    trap: () => {
      hiss({ dur: 0.1, gain: 0.2, freq: 2400, q: 2.4 });
      tone({ freq: 900, endFreq: 200, type: 'square', dur: 0.16, gain: 0.14 });
    },
    // A blade leaving a hand: a short airy whoosh with a metallic edge on the front of it.
    throw: () => {
      hiss({ dur: 0.26, gain: 0.13, freq: 900, sweepTo: 2600, q: 1.1, send: 0.28 });
      tone({ freq: 1500, endFreq: 620, type: 'triangle', dur: 0.12, gain: 0.055, send: 0.2 });
    },
    // Steel into wood: a hard transient and a short ring.
    stick: () => {
      hiss({ dur: 0.05, gain: 0.16, freq: 3200, q: 3.0 });
      tone({ freq: 620, endFreq: 240, type: 'square', dur: 0.1, gain: 0.09 });
      tone({ freq: 1900, endFreq: 1400, type: 'sine', dur: 0.22, gain: 0.04, send: 0.3 });
    },
    // The oven: a low roar that rises with the heat.
    oven: () => {
      hiss({ dur: 0.9, gain: 0.07, freq: 260, sweepTo: 700, q: 0.7, send: 0.4 });
      tone({ freq: 70, endFreq: 96, type: 'sawtooth', dur: 0.7, gain: 0.05, send: 0.3 });
    },

    // Two barks, the second a beat behind: one alone reads as a click.
    bark: (pan) => {
      for (let i = 0; i < 2; i += 1) {
        tone({ freq: 300, endFreq: 150, type: 'sawtooth', dur: 0.1, gain: 0.13, pan, when: i * 0.16, send: 0.25 });
        hiss({ dur: 0.11, gain: 0.11, freq: 1100, q: 1.8, pan, when: i * 0.16, send: 0.25 });
      }
    },
    alert: () => {
      tone({ freq: 880, endFreq: 1320, type: 'square', dur: 0.1, gain: 0.1 });
      tone({ freq: 1320, type: 'square', dur: 0.12, gain: 0.08, when: 0.1 });
    },

    // The run sting: a minor third held under a noise swell.
    chase: () => {
      tone({ freq: 220, endFreq: 196, type: 'sawtooth', dur: 0.5, gain: 0.13, send: 0.4 });
      tone({ freq: 330, endFreq: 294, type: 'sawtooth', dur: 0.5, gain: 0.09, when: 0.02, send: 0.4 });
      hiss({ dur: 0.7, gain: 0.05, freq: 180, q: 0.8, send: 0.4 });
    },

    build: () => knocks(4, { dur: 0.1, gain: 0.1, freq: 520, rise: 90, q: 1.4, step: 0.11 }),
    dig: () => knocks(5, { dur: 0.14, gain: 0.09, freq: 300, q: 0.9, step: 0.14 }),
    truck: () => {
      tone({ freq: 80, endFreq: 140, type: 'sawtooth', dur: 0.9, gain: 0.14 });
      hiss({ dur: 0.8, gain: 0.08, freq: 240, q: 0.7 });
    },

    win: () => arpeggio([523.25, 659.25, 783.99, 1046.5], { type: 'triangle', dur: 0.5, gain: 0.11, step: 0.16, send: 0.5 }),
    lose: () => arpeggio([392, 329.63, 261.63, 196], { type: 'sawtooth', dur: 0.55, gain: 0.1, step: 0.2, send: 0.5 }),

    click: () => tone({ freq: 620, type: 'square', dur: 0.04, gain: 0.05 }),
    quest: () => {
      tone({ freq: 660, type: 'triangle', dur: 0.16, gain: 0.08 });
      tone({ freq: 990, type: 'triangle', dur: 0.22, gain: 0.07, when: 0.12, send: 0.3 });
    },
    thunder: () => hiss({ dur: 1.6, gain: 0.16, freq: 120, q: 0.4, send: 0.7 }),
  };

  function play(name, pan = 0) {
    if (!state.ready || state.muted) return;
    const voice = VOICES[name];
    if (voice) voice(pan);
  }

  /** Start the two looping beds. Called once, when the run begins. */
  function startAmbience() {
    if (!state.ctx || beds.wind) return;

    beds.wind = state.ctx.createBufferSource();
    beds.wind.buffer = state.noise;
    beds.wind.loop = true;
    const windFilter = state.ctx.createBiquadFilter();
    windFilter.type = 'lowpass';
    windFilter.frequency.value = 620;
    beds.windGain = state.ctx.createGain();
    beds.windGain.gain.value = 0.05;
    beds.wind.connect(windFilter);
    windFilter.connect(beds.windGain);
    beds.windGain.connect(state.effects);
    beds.wind.start();

    beds.water = state.ctx.createBufferSource();
    beds.water.buffer = state.noise;
    beds.water.loop = true;
    const waterFilter = state.ctx.createBiquadFilter();
    waterFilter.type = 'bandpass';
    waterFilter.frequency.value = 1500;
    waterFilter.Q.value = 0.7;
    beds.waterGain = state.ctx.createGain();
    beds.waterGain.gain.value = 0;
    beds.water.connect(waterFilter);
    waterFilter.connect(beds.waterGain);
    beds.waterGain.connect(state.effects);
    beds.water.start();
  }

  /**
   * Ride the beds against the world and keep a sparse figure going underneath. The figure tightens
   * and drops a fourth when something is chasing, which is the only dynamic music in the game.
   */
  function update(dt, where = {}) {
    if (!state.ctx || !state.ready) return;

    const { waterProximity = 0, exposed = 0.5, danger = 0, paused = false } = where;

    if (beds.windGain) {
      beds.windGain.gain.setTargetAtTime(paused ? 0.02 : 0.035 + exposed * 0.06, state.ctx.currentTime, 0.6);
    }
    if (beds.waterGain) {
      beds.waterGain.gain.setTargetAtTime(paused ? 0 : waterProximity * 0.14, state.ctx.currentTime, 0.4);
    }

    if (paused) return;

    beatTimer -= dt;
    if (beatTimer > 0) return;

    const tense = danger > 0.5;
    beatTimer = tense ? 0.9 : 1.7;
    beat = (beat + 1) % 8;

    // A minor pentatonic, so any two notes that land together still agree.
    const degrees = [0, 3, 5, 7, 10, 12, 10, 7];
    const root = tense ? 146.83 : 130.81;
    const freq = root * 2 ** (degrees[beat] / 12);
    const level = tense ? 0.05 : 0.032;

    tone({ freq, type: 'sine', dur: 2.2, gain: level, attack: 0.35, decay: 2.4, send: 0.6 });
    if (beat % 4 === 0) {
      tone({ freq: freq * 0.5, type: 'triangle', dur: 2.6, gain: level * 0.7, attack: 0.5, decay: 2.8, send: 0.6 });
    }
  }

  function setVolume(value) {
    state.volume = Math.max(0, Math.min(1, value));
    if (state.master) state.master.gain.setTargetAtTime(state.muted ? 0 : state.volume, state.ctx.currentTime, 0.05);
  }

  function setMusicVolume(value) {
    state.musicVolume = Math.max(0, Math.min(1, value));
    if (state.music) state.music.gain.setTargetAtTime(state.musicVolume, state.ctx.currentTime, 0.05);
  }

  function setMuted(value) {
    state.muted = value;
    if (state.master) state.master.gain.setTargetAtTime(state.muted ? 0 : state.volume, state.ctx.currentTime, 0.05);
  }

  return {
    init,
    resume,
    play,
    update,
    startAmbience,
    setVolume,
    setMusicVolume,
    setMuted,
    get muted() { return state.muted; },
    get volume() { return state.volume; },
    get ready() { return state.ready; },
  };
}
