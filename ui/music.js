'use strict';
let ac,
  bus,
  engine,
  rumble,
  noise,
  hiss,
  tyres,
  seq = 0,
  beatAt = 0;
// What the tyres sound like. One noise source feeds a few filters whose gains
// follow speed, water and slip; only a puddle starts something of its own.
function tyreSound(ac, noise, out) {
  const layer = (kind, f, q, pan, to = out) => {
    const b = ac.createBiquadFilter(),
      a = ac.createGain();
    b.type = kind;
    b.frequency.value = f;
    b.Q.value = q;
    a.gain.value = 0;
    noise.connect(b);
    b.connect(a);
    if (pan != null && ac.createStereoPanner) {
      const p = ac.createStereoPanner();
      p.pan.value = pan;
      a.connect(p);
      p.connect(to);
    } else a.connect(to);
    return { b, a };
  };
  const voice = (kind, f) => {
    const o = ac.createOscillator(),
      a = ac.createGain();
    o.type = kind;
    o.frequency.value = f;
    a.gain.value = 0;
    o.connect(a);
    a.connect(out);
    o.start();
    return { o, a };
  };
  // The hiss of a wet road comes from both sides, the drumming from below
  const wetL = layer('bandpass', 3300, 0.55, -0.5),
    wetR = layer('bandpass', 4100, 0.55, 0.5),
    floor = layer('bandpass', 125, 1.3),
    roar = layer('bandpass', 420, 0.5),
    crackle = layer('highpass', 5200, 0.7),
    squeal = [voice('triangle', 870), voice('triangle', 1130)],
    hum = [voice('sine', 74), voice('sine', 111.6)],
    // The nearest rival, heard on the side where it drives
    side = ac.createStereoPanner ? ac.createStereoPanner() : ac.createGain(),
    pass = layer('bandpass', 2400, 0.5, null, side),
    tread = layer('bandpass', 620, 2.4, null, side);
  side.connect(out);
  let was = 0,
    quiet = 0;
  // One wheel dives into a puddle: a short rush that falls in pitch
  const whoosh = (t, loud, side) => {
    if (t < quiet) return;
    quiet = t + 0.12;
    const { b, a } = layer('bandpass', 1500, 0.6, side * 0.55),
      low = layer('lowpass', 190, 0.8, side * 0.3);
    b.frequency.setValueAtTime(2600, t);
    b.frequency.exponentialRampToValueAtTime(420, t + 0.42);
    a.gain.setValueAtTime(0.0001, t);
    a.gain.exponentialRampToValueAtTime(0.2 * loud, t + 0.035);
    a.gain.exponentialRampToValueAtTime(0.0001, t + 0.5);
    low.a.gain.setValueAtTime(0.0001, t);
    low.a.gain.exponentialRampToValueAtTime(0.55 * loud, t + 0.02);
    low.a.gain.exponentialRampToValueAtTime(0.0001, t + 0.24);
    const rest = () => {
      for (const v of [b, low.b]) {
        try {
          noise.disconnect(v);
        } catch {}
        v.disconnect();
      }
    };
    if (ac.length === undefined) setTimeout(rest, 700);
  };
  // s: { world, v in m/s, drift 0..1, deep: water in mm left and right, kerb,
  // by: the nearest rival: metres ahead, to the right, m/s faster, its m/s }
  return (s, t) => {
    const set = (p, v, k = 0.05) => p.setTargetAtTime(v, t, k),
      on = s ? 1 : 0,
      v = on && !s.air ? s.v / 83 : 0,
      drift = on && !s.air ? s.drift : 0,
      wet = on && s.world === 0;
    const film = (d) => d / (d + 1.2),
      [l, r] = wet ? s.deep : [0, 0],
      push = Math.min(1.35, v) ** 1.5;
    set(wetL.a.gain, wet ? push * film(l) * (0.08 + 0.01 * drift) : 0, 0.03);
    set(wetR.a.gain, wet ? push * film(r) * (0.08 + 0.01 * drift) : 0, 0.03);
    if (wet) {
      set(wetL.b.frequency, 2500 + 1500 * Math.min(1.4, v) - 700 * film(l));
      set(wetR.b.frequency, 2900 + 1700 * Math.min(1.4, v) - 700 * film(r));
    }
    // Water beats against the floor in gusts
    const deep = Math.max(l, r),
      gust = 0.55 + 0.45 * Math.sin(t * 61) * Math.sin(t * 23.7);
    set(floor.a.gain, wet ? push * Math.min(1, deep / 9) * 0.34 * gust : s && s.kerb && v ? 0.3 * Math.min(1, v) * gust : 0, 0.018);
    if (wet && deep > 5 && was < 4 && v > 0.25) whoosh(t, Math.min(1, v) * Math.min(1, deep / 11), l > r + 1 ? -1 : r > l + 1 ? 1 : 0);
    was = deep;
    const dry = on && s.world === 1;
    set(roar.a.gain, dry ? Math.min(1.3, v) * 0.05 : 0);
    set(roar.b.frequency, 300 + 260 * Math.min(1.4, v));
    // Rubber sings when it slides
    const cry = dry ? Math.max(0, drift - 0.18) * Math.min(1, v * 1.6) : 0;
    squeal.forEach((q, i) => {
      set(q.a.gain, cry * [0.015, 0.011][i] * (0.75 + 0.25 * Math.sin(t * (31 + i * 9))), 0.04);
      set(q.o.frequency, [870, 1130][i] * (0.92 + 0.12 * Math.min(1, v)) + Math.sin(t * (17 + i * 5)) * 16, 0.02);
    });
    const rail = on && s.world === 2;
    hum.forEach((q, i) => {
      set(q.a.gain, rail ? (0.006 + 0.008 * Math.min(1, v)) * [1, 0.6][i] * (1 + drift) : 0);
      set(q.o.frequency, [74, 111.6][i] * (1 + 0.22 * Math.min(1.4, v)));
    });
    // Passing: louder the closer, and the pitch falls as it goes by. The step is
    // larger than in nature, for the cars differ by a few metres a second only
    const by = on && s.by,
      far = by ? Math.hypot(by.z, by.x, 1.5) : 99,
      loud = by && far < 40 ? Math.min(1.2, by.v / 83) / (1 + (far / 5.5) ** 2) : 0,
      pitch = by ? 1 - 0.3 * Math.tanh((by.z * by.dv) / far / 7) : 1,
      damp = on && s.world === 0;
    set(pass.a.gain, loud * (damp ? 0.11 : rail ? 0.06 : 0.075), 0.06);
    set(tread.a.gain, loud * (rail ? 0.34 : 0.17), 0.06);
    if (loud) {
      set(pass.b.frequency, (damp ? 2500 : 1300) * pitch, 0.06);
      set(tread.b.frequency, (rail ? 420 : 640) * pitch, 0.06);
      if (side.pan) set(side.pan, Math.max(-0.8, Math.min(0.8, by.x / Math.max(3, far))), 0.06);
    }
    set(crackle.a.gain, rail && drift > 0.15 && Math.sin(t * 143) * Math.sin(t * 57.3) > 0.1 ? 0.05 * drift : 0, 0.006);
  };
}
function unlock() {
  if (!window.AudioContext) return;
  if (!ac) {
    ac = new AudioContext();
    bus = ac.createGain();
    bus.gain.value = 0.42;
    bus.connect(ac.destination);
    engine = ac.createOscillator();
    engine.type = 'triangle';
    rumble = ac.createGain();
    rumble.gain.value = 0;
    engine.connect(rumble);
    rumble.connect(bus);
    engine.start();
    let buf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
    const ar = buf.getChannelData(0);
    for (let i = 0; i < ar.length; i++) ar[i] = Math.random() * 2 - 1;
    noise = ac.createBufferSource();
    noise.buffer = buf;
    noise.loop = true;
    let lp = ac.createBiquadFilter();
    lp.frequency.value = 3000;
    hiss = ac.createGain();
    hiss.gain.value = 0;
    noise.connect(lp);
    lp.connect(hiss);
    hiss.connect(bus);
    tyres = tyreSound(ac, noise, bus);
    noise.start();
  }
  if (ac.state === 'suspended') ac.resume();
}
function tone(f, d, v = 0.1, kind = 'sine', to = f, delay = 0) {
  if (!ac || !opts.sound) return;
  let o = ac.createOscillator(),
    a = ac.createGain(),
    t = ac.currentTime + delay;
  o.type = kind;
  o.frequency.value = f;
  o.frequency.exponentialRampToValueAtTime(to, t + d);
  a.gain.setValueAtTime(0.0001, t);
  a.gain.exponentialRampToValueAtTime(v, t + 0.007);
  a.gain.exponentialRampToValueAtTime(0.0001, t + d);
  o.connect(a);
  a.connect(bus);
  o.start(t);
  o.stop(t + d + 0.01);
}
function motor(c, g) {
  if (!ac) return;
  let t = ac.currentTime,
    run = c && opts.sound && !c.done;
  rumble.gain.setTargetAtTime(run ? 0.052 : 0, t, 0.06);
  hiss.gain.setTargetAtTime(
    run ? Math.abs(c.drift) * 0.085 + c.boost * 0.036 + c.v * 0.000035 : 0,
    t,
    0.035,
  );
  let by = null;
  if (run)
    for (const o of g.cars) {
      const z = o.z - c.z,
        x = o.x - c.x + ((o.lane || 0) - (c.lane || 0)) * 14;
      if (o === c || o.done || o.air || Math.abs(z) > 40) continue;
      if (!by || Math.hypot(z, x) < Math.hypot(by.z, by.x)) by = { z, x, dv: (o.v - c.v) / 3.6, v: o.v / 3.6 };
    }
  tyres(
    run && {
      by,
      world: courses[g.t].world,
      v: c.v / 3.6,
      air: c.air,
      drift: Math.abs(c.drift),
      kerb: Math.abs(c.x) > 6.4,
      deep: [-1.18, 1.18].map((x) => vtWet.depth(g.t, c.z, c.x + x)),
    },
    t,
  );
  if (!run) return;
  engine.frequency.setTargetAtTime(56 + c.v * 0.41 + (c.v % 71) * 0.78 + c.boost * 58, t, 0.038);
  if (g.time >= 0 && opts.music && t >= beatAt) {
    let s = seq++ % 64,
      w = courses[g.t].world,
      // The four courses of a world share its tune in different keys
      b = [49, 55, 41.2, 36.71][Math.floor(s / 16)] * [1, 1.125, 1.498][w] * [1, 1.122, 0.891, 1.189][Math.floor(g.t / 3)];
    beatAt = t + 60 / ([134, 130, 148][w] + [0, 6, -5, 9][Math.floor(g.t / 3)]) / 4;
    if (s % 4 === 0) tone(128, 0.21, 0.28, 'sine', 34);
    if (s % 2 === 0) tone(b * (s % 8 === 6 ? 2 : 1), 0.185, 0.15, 'triangle');
    if (s % 4 === 2) tone(4740, 0.045, 0.023, 'square', 2240);
    if (s % 3 === 0 || s % 8 === 3) {
      let lead = b * [4, 6, 8, 9, 12, 9, 8, 6][s % 8];
      tone(lead, 0.26, 0.066, 'triangle');
      tone(lead, 0.32, 0.025, 'sine', lead, 0.18);
    }
  }
}
