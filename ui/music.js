'use strict';
let ac,
  bus,
  engine,
  rumble,
  noise,
  hiss,
  seq = 0,
  beatAt = 0;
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
