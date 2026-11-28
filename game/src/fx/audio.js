// Audio: everything is synthesised with the Web Audio API, so the game ships no sound files and
// still has footsteps, a turkey gobble, wind, water, a dog bark, a gate creak and a chase sting.
// One graph: a master gain, a music bus, an effects bus, and a reverb send for the outdoors.
export function createAudio() {
  let ctx = null;
  let master = null;
  let fxBus = null;
  let musicBus = null;
  let reverb = null;
  let reverbSend = null;
  let noiseBuffer = null;
  let started = false;
  let muted = false;
  let volume = 0.7;
  let musicVolume = 0.35;
  // Looping ambience, started once and modulated by where the player is.
  let wind = null;
  let windGain = null;
  let water = null;
  let waterGain = null;
  let musicTimer = 0;
  let musicStep = 0;

  function makeNoise() {
    const length = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < length; i += 1) {
      // Brown-ish noise: cheaper on the ears than white, and reads as wind.
      const white = Math.random() * 2 - 1;
      last = (last + 0.02 * white) / 1.02;
      data[i] = last * 3.5;
    }
    return buffer;
  }

  function init() {
    if (ctx) return true;
    const Ctor = window.AudioContext || window.webkitAudioContext;
    if (!Ctor) return false;
    ctx = new Ctor();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : volume;
    master.connect(ctx.destination);

    fxBus = ctx.createGain();
    fxBus.gain.value = 0.9;
    fxBus.connect(master);

    musicBus = ctx.createGain();
    musicBus.gain.value = musicVolume;
    musicBus.connect(master);

    // A small convolution reverb built from decaying noise: the valley's own tail.
    const seconds = 1.8;
    const len = Math.floor(ctx.sampleRate * seconds);
    const impulse = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let channel = 0; channel < 2; channel += 1) {
      const data = impulse.getChannelData(channel);
      for (let i = 0; i < len; i += 1) {
        data[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 2.6;
      }
    }
    reverb = ctx.createConvolver();
    reverb.buffer = impulse;
    reverbSend = ctx.createGain();
    reverbSend.gain.value = 0.24;
    reverbSend.connect(reverb);
    reverb.connect(master);

    noiseBuffer = makeNoise();
    started = true;
    return true;
  }

  function resume() {
    if (!ctx) init();
    if (ctx && ctx.state === 'suspended') ctx.resume();
  }

  /** A tone with an envelope. The workhorse: footsteps, clicks, bells, stings. */
  function tone(options) {
    if (!ctx || muted) return;
    const {
      freq = 440, endFreq = null, type = 'sine', dur = 0.16, gain = 0.2,
      attack = 0.005, decay = null, pan = 0, send = 0.1, when = 0,
    } = options;
    const t0 = ctx.currentTime + when;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (endFreq !== null) osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t0 + dur);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t0);
    env.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t0 + attack);
    env.gain.exponentialRampToValueAtTime(0.0001, t0 + (decay ?? dur));

    const panner = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    if (panner) { panner.pan.value = Math.max(-1, Math.min(1, pan)); osc.connect(env).connect(panner); panner.connect(fxBus); }
    else { osc.connect(env).connect(fxBus); }
    if (send > 0 && reverbSend) {
      const s = ctx.createGain();
      s.gain.value = send;
      env.connect(s).connect(reverbSend);
    }
    osc.start(t0);
    osc.stop(t0 + (decay ?? dur) + 0.05);
  }

  /** A filtered noise burst: footsteps on dirt, a wing flap, a splash, a gate scrape. */
  function noise(options) {
    if (!ctx || muted || !noiseBuffer) return;
    const {
      dur = 0.12, gain = 0.18, filter = 'bandpass', freq = 900, q = 1.2,
      pan = 0, send = 0.08, when = 0, sweepTo = null,
    } = options;
    const t0 = ctx.currentTime + when;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer;
    src.loop = true;
    const biquad = ctx.createBiquadFilter();
    biquad.type = filter;
    biquad.frequency.setValueAtTime(freq, t0);
    if (sweepTo) biquad.frequency.exponentialRampToValueAtTime(Math.max(60, sweepTo), t0 + dur);
    biquad.Q.value = q;
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t0);
    env.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t0 + 0.008);
    env.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    const panner = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    src.connect(biquad).connect(env);
    if (panner) { panner.pan.value = Math.max(-1, Math.min(1, pan)); env.connect(panner); panner.connect(fxBus); }
    else env.connect(fxBus);
    if (send > 0 && reverbSend) {
      const s = ctx.createGain();
      s.gain.value = send;
      env.connect(s).connect(reverbSend);
    }
    src.start(t0);
    src.stop(t0 + dur + 0.05);
  }

  // ---- The named sounds the game asks for.
  const SFX = {
    step: (pan = 0) => noise({ dur: 0.07, gain: 0.055, freq: 620, q: 0.9, pan, send: 0.05 }),
    stepRun: (pan = 0) => noise({ dur: 0.06, gain: 0.085, freq: 780, q: 0.8, pan, send: 0.05 }),
    stepSneak: (pan = 0) => noise({ dur: 0.09, gain: 0.03, freq: 420, q: 1.1, pan, send: 0.03 }),
    jump: () => { noise({ dur: 0.16, gain: 0.1, freq: 900, sweepTo: 420, q: 0.8 }); tone({ freq: 320, endFreq: 520, type: 'triangle', dur: 0.14, gain: 0.07 }); },
    land: () => { noise({ dur: 0.14, gain: 0.13, freq: 340, q: 0.7 }); tone({ freq: 120, endFreq: 70, type: 'sine', dur: 0.18, gain: 0.11 }); },
    gobble: () => {
      // A turkey gobble: a fast, wobbling pulse train.
      for (let i = 0; i < 7; i += 1) {
        tone({ freq: 380 + i * 26, endFreq: 300 + i * 18, type: 'sawtooth', dur: 0.05, gain: 0.075, when: i * 0.038, send: 0.2 });
      }
      noise({ dur: 0.3, gain: 0.05, freq: 1400, q: 2.2, send: 0.2 });
    },
    hurt: () => { tone({ freq: 260, endFreq: 110, type: 'square', dur: 0.24, gain: 0.16 }); noise({ dur: 0.2, gain: 0.12, freq: 500, q: 0.6 }); },
    pickup: () => { tone({ freq: 720, endFreq: 1080, type: 'triangle', dur: 0.1, gain: 0.1 }); tone({ freq: 1080, type: 'sine', dur: 0.14, gain: 0.06, when: 0.06 }); },
    craft: () => { for (let i = 0; i < 3; i += 1) tone({ freq: 420 + i * 180, type: 'triangle', dur: 0.09, gain: 0.075, when: i * 0.07 }); noise({ dur: 0.22, gain: 0.05, freq: 1600, q: 1.4 }); },
    gate: () => { noise({ dur: 0.55, gain: 0.1, freq: 320, sweepTo: 900, q: 3.2, send: 0.3 }); tone({ freq: 180, endFreq: 240, type: 'sawtooth', dur: 0.4, gain: 0.05, send: 0.3 }); },
    hide: () => noise({ dur: 0.24, gain: 0.07, freq: 700, sweepTo: 300, q: 1.6 }),
    trap: () => { noise({ dur: 0.1, gain: 0.2, freq: 2400, q: 2.4 }); tone({ freq: 900, endFreq: 200, type: 'square', dur: 0.16, gain: 0.14 }); },
    bark: (pan = 0) => {
      for (let i = 0; i < 2; i += 1) {
        tone({ freq: 300, endFreq: 150, type: 'sawtooth', dur: 0.1, gain: 0.13, pan, when: i * 0.16, send: 0.25 });
        noise({ dur: 0.11, gain: 0.11, freq: 1100, q: 1.8, pan, when: i * 0.16, send: 0.25 });
      }
    },
    alert: () => { tone({ freq: 880, endFreq: 1320, type: 'square', dur: 0.1, gain: 0.1 }); tone({ freq: 1320, type: 'square', dur: 0.12, gain: 0.08, when: 0.1 }); },
    chase: () => {
      // A two-note sting that says "run".
      tone({ freq: 220, endFreq: 196, type: 'sawtooth', dur: 0.5, gain: 0.13, send: 0.4 });
      tone({ freq: 330, endFreq: 294, type: 'sawtooth', dur: 0.5, gain: 0.09, when: 0.02, send: 0.4 });
      noise({ dur: 0.7, gain: 0.05, freq: 180, q: 0.8, send: 0.4 });
    },
    build: () => { for (let i = 0; i < 4; i += 1) noise({ dur: 0.1, gain: 0.1, freq: 520 + i * 90, q: 1.4, when: i * 0.11 }); },
    dig: () => { for (let i = 0; i < 5; i += 1) noise({ dur: 0.14, gain: 0.09, freq: 300, q: 0.9, when: i * 0.14 }); },
    truck: () => { tone({ freq: 80, endFreq: 140, type: 'sawtooth', dur: 0.9, gain: 0.14 }); noise({ dur: 0.8, gain: 0.08, freq: 240, q: 0.7 }); },
    win: () => {
      const notes = [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((f, i) => tone({ freq: f, type: 'triangle', dur: 0.5, gain: 0.11, when: i * 0.16, send: 0.5 }));
    },
    lose: () => {
      const notes = [392, 329.63, 261.63, 196];
      notes.forEach((f, i) => tone({ freq: f, type: 'sawtooth', dur: 0.55, gain: 0.1, when: i * 0.2, send: 0.5 }));
    },
    click: () => tone({ freq: 620, type: 'square', dur: 0.04, gain: 0.05 }),
    quest: () => { tone({ freq: 660, type: 'triangle', dur: 0.16, gain: 0.08 }); tone({ freq: 990, type: 'triangle', dur: 0.22, gain: 0.07, when: 0.12, send: 0.3 }); },
    thunder: () => { noise({ dur: 1.6, gain: 0.16, freq: 120, q: 0.4, send: 0.7 }); },
  };

  function play(name, pan = 0) {
    if (!started || muted) return;
    const fn = SFX[name];
    if (fn) fn(pan);
  }

  /** Start the looping ambience. Called once the game begins. */
  function startAmbience() {
    if (!ctx || wind) return;
    wind = ctx.createBufferSource();
    wind.buffer = noiseBuffer;
    wind.loop = true;
    const windFilter = ctx.createBiquadFilter();
    windFilter.type = 'lowpass';
    windFilter.frequency.value = 620;
    windGain = ctx.createGain();
    windGain.gain.value = 0.05;
    wind.connect(windFilter).connect(windGain).connect(fxBus);
    wind.start();

    water = ctx.createBufferSource();
    water.buffer = noiseBuffer;
    water.loop = true;
    const waterFilter = ctx.createBiquadFilter();
    waterFilter.type = 'bandpass';
    waterFilter.frequency.value = 1500;
    waterFilter.Q.value = 0.7;
    waterGain = ctx.createGain();
    waterGain.gain.value = 0;
    water.connect(waterFilter).connect(waterGain).connect(fxBus);
    water.start();
  }

  /**
   * Update the ambience against the world: wind rises with altitude and openness, water with
   * proximity to the race, and a slow generative score plays under it.
   */
  function update(dt, context = {}) {
    if (!ctx || !started) return;
    const { waterProximity = 0, exposed = 0.5, danger = 0, paused = false } = context;
    if (windGain) {
      const target = paused ? 0.02 : 0.035 + exposed * 0.06;
      windGain.gain.setTargetAtTime(target, ctx.currentTime, 0.6);
    }
    if (waterGain) {
      waterGain.gain.setTargetAtTime(paused ? 0 : waterProximity * 0.14, ctx.currentTime, 0.4);
    }
    // A sparse, slow minor-key figure. Sixteen steps, one every 1.6 seconds, quiet.
    if (!paused) {
      musicTimer -= dt;
      if (musicTimer <= 0) {
        musicTimer = danger > 0.5 ? 0.9 : 1.7;
        musicStep = (musicStep + 1) % 16;
        const scale = [0, 3, 5, 7, 10, 12, 10, 7];
        const root = danger > 0.5 ? 146.83 : 130.81;
        const semitone = scale[musicStep % scale.length];
        const freq = root * 2 ** (semitone / 12);
        const gain = danger > 0.5 ? 0.05 : 0.032;
        tone({ freq, type: 'sine', dur: 2.2, gain, attack: 0.35, decay: 2.4, send: 0.6, when: 0 });
        if (musicStep % 4 === 0) tone({ freq: freq * 0.5, type: 'triangle', dur: 2.6, gain: gain * 0.7, attack: 0.5, decay: 2.8, send: 0.6 });
      }
    }
  }

  function setVolume(value) {
    volume = Math.max(0, Math.min(1, value));
    if (master) master.gain.setTargetAtTime(muted ? 0 : volume, ctx.currentTime, 0.05);
  }

  function setMusicVolume(value) {
    musicVolume = Math.max(0, Math.min(1, value));
    if (musicBus) musicBus.gain.setTargetAtTime(musicVolume, ctx.currentTime, 0.05);
  }

  function setMuted(value) {
    muted = value;
    if (master) master.gain.setTargetAtTime(muted ? 0 : volume, ctx.currentTime, 0.05);
  }

  return {
    init, resume, play, update, startAmbience, setVolume, setMusicVolume, setMuted,
    get muted() { return muted; },
    get volume() { return volume; },
    get ready() { return started; },
  };
}
