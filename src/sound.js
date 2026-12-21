// The score uses the audio clock so plucks and percussion stay in time during a slow frame.
const arrangements = {
  reef: { root: 50, bpm: 106, hook: [0, 4, 7, 9, 7, 4, 2, 4], swing: 0.14 },
  crystal: { root: 54, bpm: 98, hook: [7, 11, 14, 9, 7, 4, 2, 7], swing: 0.04 },
  ice: { root: 53, bpm: 93, hook: [12, 7, 14, 11, 7, 4, 9, 7], swing: 0.11 },
  garden: { root: 48, bpm: 114, hook: [4, 7, 9, 12, 9, 7, 4, 2], swing: 0.2 },
  city: { root: 45, bpm: 119, hook: [3, 7, 10, 12, 10, 7, 6, 3], swing: 0.17 },
  station: { root: 47, bpm: 113, hook: [12, 16, 19, 23, 21, 19, 16, 14], swing: 0.07 },
  tomb: { root: 50, bpm: 102, hook: [0, 1, 5, 7, 8, 7, 5, 1], swing: 0.12,
    chords: [[0,3,7,14],[-4,0,3,7],[-5,0,2,7],[-7,1,4,10]] },
  cube: { root: 41, bpm: 128, hook: [0, 1, 6, 3, 0, 7, 6, 1], swing: .03,
    chords: [[0,3,6,12],[-1,1,6,10],[-4,0,3,8],[-6,-1,1,6]] },
};
const harmony = [
  [0, 4, 7, 11],
  [-3, 0, 4, 7],
  [-5, 0, 4, 7],
  [-7, -3, 0, 2],
];
const hz = (midi) => 440 * 2 ** ((midi - 69) / 12);
const storageKey = "orbitSnakeMix";
const defaults = { music: 42, effects: 75 };
function preferences() {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey));
    return Object.fromEntries(
      Object.entries(defaults).map(([key, value]) => [
        key,
        Number.isFinite(saved?.[key])
          ? Math.max(0, Math.min(100, saved[key]))
          : value,
      ]),
    );
  } catch {
    return { ...defaults };
  }
}

export function createSound() {
  const mix = preferences();
  let ctx,
    music,
    effects,
    groove,
    noise,
    timer,
    nextBeat = 0,
    step = 0;
  let playing = false,
    map = "reef",
    intensity = 0;
  const level = (key) => (mix[key] / 100) ** 1.5;
  let pendingCue = null;
  let lastDefeat = -Infinity;
  function flushCue() {
    if (!pendingCue || !ctx || ctx.state !== "running" || !mix.effects) return;
    const { kind, chainStep } = pendingCue;
    pendingCue = null;
    playCue(kind, chainStep);
  }
  function unlock() {
    const Audio = window.AudioContext || window.webkitAudioContext;
    if (!Audio) return;
    if (!ctx) {
      ctx = new Audio({ latencyHint: "interactive" });
      ctx.onstatechange = () => { transport(); flushCue(); };
      const limiter = ctx.createDynamicsCompressor();
      limiter.threshold.value = -13;
      limiter.ratio.value = 5;
      limiter.connect(ctx.destination);
      music = ctx.createGain();
      effects = ctx.createGain();
      groove = ctx.createGain();
      groove.connect(music);
      music.connect(limiter);
      effects.connect(limiter);
      music.gain.value = level("music");
      effects.gain.value = level("effects");
      noise = ctx.createBuffer(
        1,
        Math.ceil(ctx.sampleRate * 0.24),
        ctx.sampleRate,
      );
      const samples = noise.getChannelData(0);
      for (let i = 0; i < samples.length; i++)
        samples[i] = Math.random() * 2 - 1;
    }
    if (ctx.state !== "running")
      ctx
        .resume()
        .then(() => { transport(); flushCue(); })
        .catch(() => {});
    transport();
  }
  for (const event of ["pointerup", "keydown", "click"])
    document.addEventListener(
      event,
      () => {
        if (!ctx || ctx.state !== "running") unlock();
      },
      { capture: true },
    );
  function envelope(bus, time, duration, volume, attack = 0.006) {
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.exponentialRampToValueAtTime(volume, time + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + duration);
    gain.connect(bus);
    return gain;
  }
  function note(
    bus,
    time,
    midi,
    duration,
    volume,
    type = "sine",
    slide = 0,
    attack = 0.006,
  ) {
    const osc = ctx.createOscillator(),
      gain = envelope(bus, time, duration, volume, attack);
    osc.type = type;
    osc.frequency.setValueAtTime(hz(midi), time);
    if (slide)
      osc.frequency.exponentialRampToValueAtTime(
        hz(midi + slide),
        time + duration * 0.8,
      );
    osc.connect(gain);
    osc.start(time);
    osc.stop(time + duration + 0.015);
    osc.onended = () => {
      osc.disconnect();
      gain.disconnect();
    };
  }
  function brush(bus, time, duration, volume, cutoff) {
    const source = ctx.createBufferSource(),
      filter = ctx.createBiquadFilter();
    const gain = envelope(bus, time, duration, volume, 0.002);
    source.buffer = noise;
    filter.type = "highpass";
    filter.frequency.value = cutoff;
    source.connect(filter);
    filter.connect(gain);
    source.start(time);
    source.stop(time + duration);
    source.onended = () => {
      source.disconnect();
      filter.disconnect();
      gain.disconnect();
    };
  }
  function barStep(time) {
    const { root, hook, swing, chords = harmony } = arrangements[map];
    const bar = Math.floor(step / 8) % 8,
      eighth = step % 8,
      chord = chords[bar % 4];
    const off = time + (eighth % 2 ? swing * 0.12 : 0);
    if (eighth === 0 || eighth === 4) {
      note(groove, time, 45, 0.19, 0.26, "sine", -18);
      note(
        groove,
        time + 0.018,
        root + chord[0] - 12 + (eighth === 4 ? 7 : 0),
        0.42,
        0.19,
        "triangle",
      );
    }
    if (eighth === 0 || eighth === 5)
      for (const interval of chord.slice(1)) {
        note(groove, off, root + interval, 0.72, 0.048, "sine", 0, 0.024);
      }
    if (eighth === 2 || eighth === 6) brush(groove, time, 0.105, 0.095, 1500);
    if (eighth % 2 || intensity >= 2) brush(groove, off, 0.045, 0.055, 5900);
    if ([0, 3, 5].includes(eighth) || (eighth === 7 && bar % 2)) {
      const pitch = root + 12 + hook[(eighth + bar * 3) % 8];
      note(groove, off, pitch, 0.34, 0.12, "triangle");
      note(groove, off + 0.11, pitch + 12, 0.2, 0.022);
    }
    if (intensity && eighth === 7)
      note(groove, off, root + chord[0], 0.14, 0.085, "triangle");
    step = (step + 1) % 64;
  }
  function schedule() {
    if (ctx.state !== "running") return;
    const now = ctx.currentTime;
    if (nextBeat < now) nextBeat = now + 0.02;
    while (nextBeat < now + 0.16) {
      barStep(nextBeat);
      nextBeat += 30 / (arrangements[map].bpm + intensity * 4);
    }
  }
  function transport() {
    if (!ctx) return;
    const on =
      playing && !document.hidden && mix.music > 0 && ctx.state === "running";
    if (on && !timer) {
      groove.gain.setTargetAtTime(1, ctx.currentTime, 0.035);
      nextBeat = ctx.currentTime + 0.035;
      schedule();
      timer = setInterval(schedule, 55);
    } else if (!on && timer) {
      clearInterval(timer);
      timer = null;
      groove.gain.setTargetAtTime(0, ctx.currentTime, 0.025);
    }
  }
  document.addEventListener("visibilitychange", () => {
    transport();
    if (document.hidden) ctx?.suspend().catch(() => {});
    else if (ctx)
      ctx
        .resume()
        .then(() => { transport(); flushCue(); })
        .catch(() => {});
  });
  function cue(kind, chainStep = 0) {
    if (!ctx || document.hidden || !mix.effects) return;
    // ctx.resume() is async: a cue fired by the very first click would be
    // dropped until the context reaches "running". Park it and replay on state.
    if (ctx.state !== "running") {
      pendingCue = { kind, chainStep };
      return;
    }
    playCue(kind, chainStep);
  }
  function playCue(kind, chainStep) {
    const t = ctx.currentTime + 0.05 + (kind === "stage" ? 0.28 : 0),
      root = arrangements[map].root;
    const play = (offset, pitch, length, volume, type = "sine", slide = 0) =>
      note(effects, t + offset, root + pitch, length, volume, type, slide);
    if (["apple", "pear", "mandarin"].includes(kind)) {
      const lift = [0, 2, 4, 7][chainStep];
      const pitch = { apple: 19, pear: 16, mandarin: 21 }[kind] + lift;
      brush(effects, t, 0.052, 0.19, 1900);
      play(0, 1, 0.1, 0.28, "sine", -10);
      play(0.045, pitch, 0.17, 0.23, "triangle", 2);
      play(0.12, pitch + 5, 0.27, 0.18);
      // A softer second note follows the visible swell down the body.
      play(0.23, 12 + lift, 0.25, 0.15, "sine", 7);
    } else if (kind === "collision") {
      brush(effects, t, 0.21, 0.25, 480);
      play(0, 0, 0.28, 0.34, "triangle", -18);
    } else if (kind === "bomb-arm") {
      play(0, 12, .075, .12, "triangle");
      play(.07, 19, .13, .13, "sine");
    } else if (kind === "bomb-tick") {
      play(0, chainStep===1 ? 24 : 17, .09, .13, "triangle", -1);
    } else if (kind === "portal-cast" || kind === "portal-link") {
      play(0,10,.13,.19,"triangle",7);
      play(.05,22,.25,.14,"sine",4);
      if (kind==="portal-link") play(.12,29,.28,.13,"sine",-4);
    } else if (kind === "portal-impact") {
      brush(effects,t,.12,.12,1700);
      play(0,17,.19,.16,"sine",-9);
    } else if (kind === "portal-pass") {
      brush(effects,t,.16,.13,1450);
      play(0,6,.21,.23,"sine",-11);
      play(.037,17,.20,.18,"triangle",14);
      play(.12,24,.27,.16,"sine",-4);
    } else if (kind === "bomb-blast") {
      brush(effects,t,.21,.31,390);
      brush(effects,t+.025,.21,.16,1550);
      play(0,-4,.39,.39,"sine",-21);
      play(.014,7,.19,.2,"triangle",-16);
      play(.16,17,.34,.082,"sine",-7);
    } else if (kind === "snow-bell") {
      play(0,24,.33,.16);
      play(.11,19,.31,.16,"triangle");
      play(.24,24,.31,.11);
    } else if (kind === "snow-impact") {
      brush(effects,t,.16,.22,1050);
      brush(effects,t+.025,.19,.13,2600);
      play(0,3,.12,.21,"sine",-10);
    } else if (kind === "slipstream") {
      play(0,8,.26,.12,"sine",12);
      play(.07,19,.32,.13,"triangle",5);
      brush(effects,t,.26,.13,2100);
    } else if (kind === "station-zap") {
      play(0,22,.19,.13,"triangle",-13);
      play(.018,10,.19,.17,"sawtooth",-19);
      brush(effects,t,.15,.21,3500);
    } else if (kind === "sun-shaft") {
      brush(effects,t,.37,.15,1760);
      play(0,10,.29,.11,"sine",9);
      play(.115,17,.46,.11,"triangle",4);
    } else if (kind === "sun-ward") {
      play(0,12,.52,.19,"triangle",1.3);
      play(.16,19,.42,.12,"sine");
      brush(effects,t+.12,.30,.13,1950);
    } else if (kind === "cube-warning") {
      play(0,16,.36,.19,"triangle",-4);
      play(.28,16,.39,.22,"triangle",-5);
    } else if (kind === "cube-closing") {
      play(0,-3,.77,.26,"sawtooth",-9);
      play(0,-17,1.05,.27,"sine",-7);
      brush(effects,t,.22,.25,1300);
    } else if (kind === "cat-hiss") {
      brush(effects,t,.28,.23,3400);
      brush(effects,t+.065,.24,.13,1800);
    } else if (kind === "letter") {
      const pitch=[17,19,24,26][chainStep] ?? 17;
      play(0,pitch,.19,.23,"triangle");
      play(.072,pitch+12,.22,.097);
    } else if (kind === "letter-retry") {
      play(0,15,.14,.12,"triangle",-2);
      play(.11,8,.22,.12);
    } else if (kind === "rift-chain") {
      // The chime climbs the stack, so a hot chain sounds like it is filling up.
      const pitch = 10 + Math.round(12 * Math.min(1, chainStep / 55));
      play(0, pitch, .2, .17, "triangle");
      play(.055, pitch + 7, .24, .09);
    } else if (kind === "crumble") {
      // Stone breaking: a broad grit wash over a low slab sliding down in pitch,
      // then two dull chunks landing. Nothing about it says "power-up".
      brush(effects, t, .34, .26, 620);
      brush(effects, t + .05, .3, .12, 1750);
      play(0, 5, .42, .3, "sine", -19);
      play(.13, -2, .3, .17, "triangle", -9);
      play(.27, 3, .13, .12, "sine", -5);
    } else if (kind === "cake") {
      // The largest single number in the game, so it gets the widest phrase: a
      // rising major run with the octave doubled on top.
      [12, 16, 19, 24, 28, 31].forEach((pitch, i) =>
        play(i * .062, pitch, .34, i === 5 ? .2 : .15, "triangle"));
      play(.4, 36, .58, .12);
    } else if (kind === "charred") {
      // A hot thing cooling: sizzle first, then a note sagging away from it.
      brush(effects, t, .26, .17, 2900);
      play(0, 21, .26, .13, "sawtooth", -14);
      play(.1, 9, .34, .17, "sine", -6);
    } else if (kind === "slide") {
      // The tube's own voice: a wash of grit rising under a note that bends away
      // from the wall, which is what being fired through the rock sounds like.
      brush(effects, t, .5, .2, 900);
      brush(effects, t + .1, .42, .13, 2600);
      play(0, 4, .52, .15, "sawtooth", 19);
      play(.34, 17, .3, .12, "triangle", 7);
    } else if (kind === "enemy-defeat" && t - lastDefeat > .08) {
      lastDefeat = t;
      brush(effects, t, .16, .23, map === "reef" ? 820 : 1570);
      play(0, -4, .19, .29, "sine", -14);
      play(.027, 12, .10, .13, "triangle", -7);
      play(.071, 19, .18, .15, "triangle", 2);
      play(.126, 24, .26, .11, "sine", 2);
    } else {
      const phrase = {
        magnet: [0, 7, 19],
        double: [12, 16, 19, 24],
        sprint: [7, 12, 16, 22, 28],
        stage: [7, 12, 16, 19],
        starfruit: [19, 26, 23, 31],
        superfruit: [12, 19, 24, 28, 36],
        win: [12, 16, 19, 24, 28],
        unlock: [14, 19, 23, 26],
        finish: [19, 16, 12],
        start: [0, 7, 12],
      }[kind];
      phrase?.forEach((pitch, i) =>
        play(i * 0.085, pitch, 0.26, i === 0 ? 0.2 : 0.16, "triangle"),
      );
    }
  }
  return {
    mix,
    unlock,
    cue,
    ready: () => !!ctx && ctx.state === "running",
    scene(active, habitat, difficulty) {
      if (playing === active && map === habitat && intensity === difficulty)
        return;
      if (map !== habitat) step = 0;
      playing = active;
      map = habitat;
      intensity = difficulty;
      transport();
    },
    volume(key, value) {
      mix[key] = value;
      try {
        localStorage.setItem(storageKey, JSON.stringify(mix));
      } catch {}
      if (ctx)
        (key === "music" ? music : effects).gain.setTargetAtTime(
          level(key),
          ctx.currentTime,
          0.025,
        );
      transport();
    },
  };
}
