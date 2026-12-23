'use strict';
// Pictures are WebP files in ui/art. Only what the open screen needs is
// loaded first; a course brings its own set when it is chosen. In the app
// view fetch is blocked, so everything comes in through Image elements, and
// WebGL may only read them when crossOrigin is set before src.
const assets = (() => {
  const pics = {},
    jobs = {},
    local = location.protocol === 'file:',
    embedded = () => typeof vtFiles !== 'undefined',
    solid = (name) => /^car-\d-m$/.test(name);
  const url = (name) => (embedded() ? vtFiles[name] : 'art/' + name + '.webp');
  const BODIES = [['car6', 'car6n'], ['bodya', 'bodyan'], ['bodyb', 'bodybn'], ['bodyc', 'bodycn']],
    WORLDS = [['signs', 'koi', 'trees', 'facades', 'shops'], ['trees', 'town', 'cliff'], ['hull']],
    MOODS = {
      night: 'seoulfar', neon: 'seoulfar', dawn: 'seouldawn',
      day: 'skyfar', morning: 'skyfar', sunset: 'skydusk',
      earth: 'earth', halo: 'earth', giant: 'giant',
    };
  function once(name) {
    return new Promise((yes, no) => {
      const i = new Image();
      if (!local && !embedded()) i.crossOrigin = 'anonymous';
      i.decoding = 'async';
      i.onload = () => {
        // A car model comes as a picture and leaves as numbers, see gl-cars.js
        const done = () => (solid(name) ? GLCars.unpack(i).then((m) => Promise.all(Object.values(m.info.relief || {}).map((n) => load(n.replace(/\.\w+$/, '')))).then(() => yes((pics[name] = m))), no) : yes((pics[name] = i)));
        i.decode ? i.decode().then(done, done) : done();
      };
      i.onerror = no;
      i.src = url(name);
    });
  }
  // Resolves to null when a picture cannot be had. The game goes on without.
  function load(name) {
    return (jobs[name] =
      jobs[name] ||
      once(name)
        .catch(() => new Promise((y) => setTimeout(y, 700)).then(() => once(name)))
        .catch(() => {
          delete jobs[name];
          // Without its model a car is drawn from its six pictures
          return solid(name) ? Promise.all(BODIES.flatMap((v, b) => (body[b][0] === name ? v.map(load) : []))).then(() => null) : null;
        }));
  }
  const bodyOf = (load_, wing) => {
    const b = rigs[load_[0]]?.body || 0;
    return b === 0 && wing ? 1 : b;
  };
  const place = (t) => [MOODS[courses[t].mood], ...WORLDS[courses[t].world]],
    // Models: drawn body 0 is model 0 with its big wing, 1 the same without
    body = [0, 0, 1, 2].map((n) => ['car-' + n + '-m']);
  function forCourse(t, cars = []) {
    const list = [...place(t), ...body[0]];
    for (const v of cars) list.push(...body[bodyOf(v.load, v.m && v.m.parts[4] != null)]);
    return [...new Set(list)];
  }
  return {
    pics,
    url,
    load,
    folder: () => local && !embedded(),
    BODIES,
    MOODS,
    body,
    bodyOf,
    place,
    forCourse,
    ready: (list) => list.every((n) => pics[n]),
    all: (list, tell) => {
      let n = 0;
      return Promise.all(list.map((k) => load(k).then((i) => (tell && tell(++n / list.length), i))));
    },
  };
})();
