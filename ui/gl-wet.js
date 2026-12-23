'use strict';
// Water for the eye and the ear: how deep it stands on the road, what the tyres
// throw up, the tracks they leave, drops on the lens and the sounds that go
// with it. On dry courses the same machinery makes smoke, dust, sea spray and
// the glow of the magnetic track. Nothing in here changes how a car drives.
//
// Thrown water is not simulated step by step. Every particle has a fixed place
// in a list and is born again and again; the vertex shader works out from the
// clock when that was, looks up where the wheel was at that moment and what it
// did there (a small table of the last two seconds), and knows in one formula
// where drag, wind and weight have carried the drop since. So thousands of
// drops cost no script time, and none of them starts beside the tyre.
const vtWet = (() => {
  const TAU2 = Math.PI * 2,
    clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)),
    smooth = (a, b, x) => {
      const k = clamp((x - a) / (b - a));
      return k * k * (3 - 2 * k);
    },
    random = (seed) => {
      let a = seed >>> 0;
      return () => {
        a = (a + 0x6d2b79f5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      };
    };

  // ---- how deep the water stands -------------------------------------------
  // One picture per lap: 2048 steps along the road, 64 across its 16 metres.
  // Red holds the square root of the depth (255 = 25 mm). The road shader and
  // the script read the same numbers, so spray rises where a puddle is seen.
  const PW = 2048,
    PH = 64,
    DEEP = 25,
    ponds = [];
  // How much the rain has left: rain now, water in the ruts, puddles; and how
  // dense the spray looks (a bright sky lights every drop of it)
  const SOAK = { night: [1, 1, 1, 1], neon: [1.35, 1.25, 1.2, 1], dawn: [0.26, 0.22, 0.42, 0.26] };
  function pond(t) {
    if (ponds[t]) return ponds[t];
    const C = courses[t];
    if (C.world !== 0) return null;
    const L = C.len,
      rnd = random(8123 + t * 97),
      [film, ruts, pools] = SOAK[C.mood] || SOAK.night,
      // Noise that closes at the end of the lap: one row of it across the road
      noise = (step, wide) => {
        const n = Math.max(4, Math.round(L / step)),
          m = Math.ceil(16 / wide) + 3,
          g = Float32Array.from({ length: n * m }, rnd),
          at = new Float32Array(PH),
          ease = (a) => a * a * (3 - 2 * a);
        return (s) => {
          const u = (mod(s, L) / L) * n,
            i = Math.floor(u) % n,
            a = ease(u - Math.floor(u)),
            p = i * m,
            q = ((i + 1) % n) * m;
          for (let j = 0; j < PH; j++) {
            const v = (((j + 0.5) / PH) * 16) / wide,
              k = Math.floor(v),
              b = ease(v - k),
              lo = g[p + k] + (g[q + k] - g[p + k]) * a,
              hi = g[p + k + 1] + (g[q + k + 1] - g[p + k + 1]) * a;
            at[j] = lo + (hi - lo) * b;
          }
          return at;
        };
      },
      coarse1 = noise(26, 3.4),
      fine1 = noise(9, 1.7),
      long1 = noise(38, 40),
      long2 = noise(17, 40);
    // Hollows of the road: a few long pools across one or two lanes
    const big = [],
      bridges = vtWorld.layout(t).bridge || [],
      sag = (s) => height(t, s - 24) + height(t, s + 24) - 2 * height(t, s);
    for (let i = 0, n = Math.round(L / 300); i < n; i++) {
      let best = null;
      for (let j = 0; j < 9; j++) {
        const s = ((i + 0.12 + 0.76 * rnd()) * L) / n;
        if (s < 110 || s > L - 40 || vtWorld.tunnel(t, s) || vtWorld.tunnel(t, s + 30) || vtWorld.tunnel(t, s - 30) || pad(t, s) != null || pad(t, s + 16) != null) continue;
        if (bridges.some((b) => Math.abs(b - s) < 16)) continue;
        const w = sag(s) + rnd() * 0.1;
        if (!best || w > best[0]) best = [w, s];
      }
      if (best) big.push([best[1], clamp(Math.sign(roll(t, best[1])) * 2.6 + (rnd() - 0.5) * 6, -5, 5), 8 + rnd() * 7, 1.7 + rnd() * 1.5, 0.8 + rnd() * 0.4]);
    }
    const data = new Uint8Array(PW * PH),
      T = C.tunnel,
      cross = Array.from({ length: PH }, (_, j) => {
        const x = ((j + 0.5) / PH) * 16 - 8,
          c = Math.abs(Math.abs(mod(x + 8, 4) - 2) - 0.92);
        // Two ruts in each lane, the gutter below the barrier
        return { x, rut: Math.exp(-c * c * 9), edge: smooth(6.3, 7.6, Math.abs(x)) };
      });
    for (let i = 0; i < PW; i++) {
      const s = ((i + 0.5) / PW) * L,
        lean = clamp(roll(t, s) * 9, -1, 1),
        r1 = smooth(0.3, 0.75, long1(s)[0]),
        r2 = smooth(0.35, 0.8, long2(s)[0]),
        n1 = coarse1(s),
        n2 = fine1(s),
        here = big.filter((b) => Math.abs(s - b[0]) < b[2] * 1.3);
      // Under a roof the road is dry but for what the cars carry in
      let open = 1;
      if (T && s > T[0] - 3 && s < T[1] + 3) open = Math.max(1 - smooth(T[0] - 3, T[0] + 5, s), smooth(T[1] - 5, T[1] + 3, s));
      const carried = T && !open ? Math.max(Math.exp(-(s - T[0]) / 26), 0.2 * Math.exp(-(T[1] - s) / 12)) : 0;
      for (const b of bridges) open = Math.min(open, 0.22 + 0.78 * smooth(1.6, 3.2, Math.abs(s - b)));
      for (let j = 0; j < PH; j++) {
        const { x, rut, edge } = cross[j],
          n = n2[j],
          low = 1 + 0.9 * lean * (x / 8);
        let d = 0.75 * film * low * (0.7 + 0.6 * n);
        d += 3.1 * ruts * rut * (0.25 + 0.75 * (x > 0 ? r1 : r2)) * low;
        if (edge) d += 7.5 * pools * edge * (0.3 + 0.7 * n2[(j + 12) % PH]) * clamp(0.55 + lean * Math.sign(x) * 0.6, 0.15, 1.2);
        d += 9 * pools * smooth(0.6, 0.86, n1[j] * 0.72 + n * 0.28 + lean * x * 0.012);
        for (const [z, bx, l, w, k] of here) {
          const u = (s - z) / l,
            v = (x - bx) / w,
            r = u * u + v * v + (n - 0.5) * 0.8;
          if (r < 1.2) d = Math.max(d, 15 * pools * k * smooth(1.15, 0.35, r));
        }
        d = d * open + carried * 2.4 * rut;
        data[j * PW + i] = Math.round(Math.sqrt(clamp(d / DEEP)) * 255);
      }
    }
    return (ponds[t] = { data, big, L });
  }
  // Water in millimetres at a place of the road; x without the forked lanes
  function depth(t, s, x) {
    const p = pond(t);
    if (!p || Math.abs(x) > 8) return 0;
    const u = (mod(s, p.L) / p.L) * PW - 0.5,
      v = clamp(((x + 8) / 16) * PH - 0.5, 0, PH - 1.001),
      i = Math.floor(u),
      j = Math.floor(v),
      a = u - i,
      b = v - j,
      q = (m, n) => p.data[n * PW + ((m + PW) % PW)],
      r = ((q(i, j) * (1 - a) + q(i + 1, j) * a) * (1 - b) + (q(i, j + 1) * (1 - a) + q(i + 1, j + 1) * a) * b) / 255;
    return r * r * DEEP;
  }

  // ---- pictures of thrown water ---------------------------------------------
  // Eight tiles of 256: four bursts, four bundles of streaks. Water in the air
  // is grain, not cloth: red is the haze of the finest drops, green the drops
  // that can be told apart, blue and alpha the slope of the thickness.
  // Drawn tile by tile, so that a menu can do it without a hold-up
  function* tiles(N) {
    const
      H = N / 2,
      rnd = random(20261),
      R = (a, b) => a + rnd() * (b - a),
      W = N * 4,
      out = new Uint8Array(W * N * 2 * 4),
      grid = Float32Array.from({ length: 64 * 64 }, rnd),
      noise = (x, y) => {
        const i = Math.floor(x),
          j = Math.floor(y);
        let a = x - i,
          b = y - j;
        a *= a * (3 - 2 * a);
        b *= b * (3 - 2 * b);
        const r = (j & 63) << 6,
          q = ((j + 1) & 63) << 6,
          l = i & 63,
          m = (i + 1) & 63,
          top = grid[r | l] + (grid[r | m] - grid[r | l]) * a;
        return top + (grid[q | l] + (grid[q | m] - grid[q | l]) * a - top) * b;
      },
      F = new Float32Array(H * H),
      A = new Float32Array(N * N),
      D = new Float32Array(N * N);
    for (let tile = 0; tile < 8; tile++) {
      if (tile) yield;
      const burst = tile < 4,
        ox = tile * 17.3,
        oy = tile * 9.1;
      D.fill(0);
      // Where the water is, at half the size
      for (let j = 0; j < H; j++)
        for (let i = 0; i < H; i++) {
          const u = ((i + 0.5) / H) * 2 - 1,
            v = ((j + 0.5) / H) * 2 - 1;
          if (burst) {
            const wx = noise(u * 2.2 + ox, v * 2.2 + oy) - 0.5,
              wy = noise(u * 2.2 + oy, v * 2.2 + ox) - 0.5,
              p = u * 1.9 + wx * 1.4 + ox,
              q = v * 1.9 + wy * 1.4 + oy,
              n = noise(p, q) * 0.5 + noise(p * 2.3, q * 2.3) * 0.27 + noise(p * 5.1, q * 5.1) * 0.15 + noise(p * 11, q * 11) * 0.08,
              r = Math.hypot(u, v);
            F[j * H + i] = clamp((1.02 - r) * 1.9 + (n - 0.62) * 3.1) * smooth(1, 0.8, r);
          } else {
            const x = u / (0.66 + 0.24 * v),
              n = noise(x * 13 + ox, v * 1.1 + oy) * 0.55 + noise(x * 29 + oy, v * 1.9 + ox) * 0.45;
            F[j * H + i] = Math.exp(-x * x * 3.4) * smooth(-1, -0.55, v) * smooth(1, 0.1, v) * smooth(0.24, 0.8, n);
          }
        }
      const at = (x, y) => {
        const i = clamp(x / 2 - 0.5, 0, H - 1.01),
          j = clamp(y / 2 - 0.5, 0, H - 1.01),
          p = Math.floor(i),
          q = Math.floor(j),
          l = q * H + p,
          top = F[l] + (F[l + 1] - F[l]) * (i - p);
        return top + (F[l + H] + (F[l + H + 1] - F[l + H]) * (i - p) - top) * (j - q);
      };
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) A[y * N + x] = at(x, y);
      // Grains, dense where there is much water: most of them tiny, few large
      for (let i = 0, n = ((burst ? 15000 : 7000) * N * N) / 65536; i < n; i++) {
        const x = R(4, N - 5),
          y = R(4, N - 5),
          d = at(x, y);
        if (rnd() > d * d + 0.012) continue;
        const big = rnd() ** 7,
          r = 0.62 + big * (burst ? 2 : 0.9),
          long = burst ? 1 + rnd() * 0.8 : 3 + rnd() * 11,
          k = (0.16 + 0.84 * rnd() ** 3) * (0.55 + 0.45 * big),
          m = Math.ceil(r),
          l = Math.ceil(r * long);
        for (let q = Math.max(2, Math.floor(y - l)); q <= Math.min(N - 3, y + l); q++)
          for (let p = Math.max(2, Math.floor(x - m)); p <= Math.min(N - 3, x + m + 1); p++) {
            const e = 1 - ((p - x) ** 2 + ((q - y) / long) ** 2) / (r * r * 1.6);
            if (e > 0) D[q * N + p] += k * e;
          }
      }
      const px = (tile & 3) * N,
        py = (tile >> 2) * N;
      for (let y = 0; y < N; y++)
        for (let x = 0; x < N; x++) {
          const i = y * N + x,
            o = ((py + y) * W + px + x) * 4,
            inside = x > 1 && y > 1 && x < N - 2 && y < N - 2;
          out[o] = A[i] * 255;
          out[o + 1] = Math.min(255, D[i] * 255);
          out[o + 2] = inside ? clamp((A[i - 2] - A[i + 2]) * 1.6 + (D[i - 1] - D[i + 1]) * 0.5 + 0.5) * 255 : 128;
          out[o + 3] = inside ? clamp((A[i - 2 * N] - A[i + 2 * N]) * 1.6 + (D[i - N] - D[i + N]) * 0.5 + 0.5) * 255 : 128;
        }
    }
    return { data: out, w: W, h: N * 2 };
  }
  function atlas(N = 256) {
    const g = tiles(N);
    for (;;) {
      const s = g.next();
      if (s.done) return s.value;
    }
  }

  // ---- shaders -------------------------------------------------------------
  const BINS = 128,
    RATE = 60,
    ROWS = 6;
  // The table of what the wheels did, and the light that a drop in the air gets
  const past = `
uniform highp sampler2D uHist;
vec4 past(float q,float car,int row){float i=floor(q);int y=int(car+.5)*${ROWS}+row;
 return mix(texelFetch(uHist,ivec2(int(i)&${BINS - 1},y),0),texelFetch(uHist,ivec2((int(i)+1)&${BINS - 1},y),0),q-i);}
vec3 h3(float a,float b){return vec3(h11(a*1.37+b*.713+.31),h11(a*2.71+b*1.193+5.7),h11(a*3.91+b*.377+11.3));}
`;
  const airLight = `
// Smoke is grey, dust from the kerb is sand; the rail in orbit shines by itself
#if T==1
#define TINT mix(vec3(.88,.9,.95),vec3(.5,.35,.19),e[wh])
#define GRIT mix(vec3(.12),vec3(.95,.72,.45),e[wh])
#elif T==2
#define TINT mix(vec3(.02,.42,1.3),vec3(.7,1.3,1.8),a.x*a.y)*(1.-k*.7)
#define GRIT (a.z<.45?vec3(1.6,.62,.14):vec3(.2,1.,1.9))*(1.2-k)
#else
#define TINT 1.
#define GRIT 1.
#endif
uniform sampler2D uRefl,uShine;uniform vec4 uBox[4];// middle of each car: along, across, height, angle
// 0 inside a body: spray leaves from under it, not through it
float outside(float s,float x,float h){float r=1.;for(int i=0;i<4;i++){float ds=s-uBox[i].x,lx=x-uBox[i].y,cy=cos(uBox[i].w),sy=sin(uBox[i].w);if(abs(ds)>6.)continue;
 vec3 q=abs(vec3(lx*cy-ds*sy,h-uBox[i].z-.66,ds*cy+lx*sy))-vec3(1.12,.44,2.55);r=min(r,smoothstep(-.02,.28,max(q.x,max(q.y,q.z))));}return r;}
// Light on fine water at a point of the course. Drops send most of it onwards:
// what hangs between the eye and a lamp shines, what is lit from behind the eye
// stays dim.
vec3 airLight(float s,float x,float h,vec3 P,Fr f){
 vec3 V=normalize(P),c;
 // What shone in this place of the last picture: signs, lamps, reflections
 vec4 q=VP*vec4(P,1.);vec2 uv=clamp(q.xy/max(q.w,.1)*.5+.5,vec2(.03),vec2(.97));vec3 near1=min(textureLod(uShine,uv,0.).rgb,vec3(1.1));
#if T==0
 c=cSky[0].rgb*.8+vec3(.012,.016,.032)+near1*.3+min(textureLod(uRefl,uv,4.5).rgb,vec3(.8))*.4;
 if(under(s)){float d=mod(s-cTun.x-10.+8.,16.)-8.;c+=vec3(.55,.8,1.)*(.3*exp(-d*d*.05)+.12);}
 else for(int i=0;i<2;i++){float side=i==0?-1.:1.,o=i==0?0.:20.,d=mod(s-o+20.,40.)-20.;vec3 l=vec3(side*6.4-x,8.4-h,-d);float r2=dot(l,l);
  vec3 w=(f.r*l.x+f.u*l.y+f.f*l.z)/sqrt(r2);c+=vec3(1.,.68,.4)*(.2+1.5*pow(sat(dot(V,w)),5.))*46./(r2+12.);}
 // The light lines on the barriers: cold on the left, hot on the right
 float a=length(vec2(x+8.2,h-.95)),b=length(vec2(x-8.2,h-.95));
 c+=vec3(.04,.72,1.)*.42/(.5+a*a*.5)+vec3(1.,.09,.3)*.42/(.5+b*b*.5);
#elif T==1
 float m=max(dot(V,sun.xyz),0.);c=sunC.rgb*(.3+.45*pow(m,6.))+ambU.rgb*.7;
#else
 c=vec3(1.);return c;
#endif
 c*=1.25;
 for(int i=0;i<4;i++){
  float ds=s-uBox[i].x+2.5,lx=x-uBox[i].y,ch=h-.85-uBox[i].z;if(abs(ds)>70.)continue;
  float r2=pow(max(abs(lx)-.85,0.),2.)+ch*ch+ds*ds;
  float back=smoothstep(.5,-.9,ds);
  c+=vec3(1.,.03,.045)*(i==0?.42+kp.x*1.8:.95)*back*.7/(r2+.6);
  c+=cc[i].rgb*cc[i].a*back*1.1/(r2+.7);}
#if T<2
 // Head lamps of the car that the eye follows
 float hd=s-uBox[0].x-3.,hl=x-uBox[0].y-uBox[0].w*hd*.8,hq=max(hd,0.);
 c+=vec3(.86,.95,1.)*smoothstep(0.,6.,hd)*exp(-hq*.035)*exp(-hl*hl/(2.6+hq*.42+hq*hq*.004))*exp(-max(h-1.2-hq*.03,0.)*1.1)*(1.-car[0].z)*.62;
#endif
#if T==0
 c/=1.+.9*max(dot(c,vec3(.3,.59,.11))-.2,0.);// a bright sky does not bleach it
#endif
 return c;}
`;
  const shaders = {
    // What the tyres leave on the road, drawn into a map that is laid out along
    // the course: 256 m of it, used over and over again.
    // red: pushed aside (rain), rubber (islands), glowing rail (orbit)
    // green: churned up (rain), dust (islands), scratches (orbit)
    trace: {
      plain: 1,
      vs: `layout(location=0) in vec4 aP;layout(location=1) in vec3 aQ;out vec3 vQ;void main(){vQ=vec3(aP.z,aQ.xy);gl_Position=vec4(aP.xy,0.,1.);}`,
      fs: `in vec3 vQ;out vec4 o;void main(){float a=1.-smoothstep(.55,1.,abs(vQ.x));o=vec4(vQ.yz*a,0.,1.);}`,
    },
    // Drops on the lens. Red and green: the way the skin of the drop leans, seen
    // in the picture; blue: 1 in a drop, a third in the thin track it leaves
    lens: {
      plain: 1,
      vs: `layout(location=0) in vec2 aP;uniform vec4 uD[24];out vec2 vT;flat out vec4 vK;
void main(){vec4 a=uD[gl_InstanceID*2],b=uD[gl_InstanceID*2+1];vec2 c=aP*2.,d=b.xy;vT=c;vK=vec4(d,b.zw);
 vec2 p=d*c.y*a.w+vec2(d.y,-d.x)*c.x*a.z;gl_Position=vec4(a.xy*2.-1.+p*2.*vec2(res.y*res.z,1.),0.,1.);}`,
      fs: `in vec2 vT;flat in vec4 vK;out vec4 o;void main(){vec2 v=vT,d=vK.xy,q=vec2(d.y,-d.x);
 if(vK.w>.5){// the track: narrow and ragged, thinner where the drop came from
  float w=(.35+.65*smoothstep(-1.,1.,v.y))*(.75+.25*sin(v.y*9.+vK.z*40.)),z=v.x/w,a=smoothstep(1.,.72,abs(z))*smoothstep(-1.,-.1,v.y)*vK.z;o=vec4(q*clamp(z,-1.,1.)*.5+.5,.33,a);return;}
 v.x/=1.-.16*(v.y-.2);float r=length(v),e=fwidth(r)*1.4;if(r>1.)discard;o=vec4((d*v.y+q*v.x)*.5+.5,1.,(1.-smoothstep(1.-e,1.,r))*vK.z);}`,
    },
    // Mist, torn sheets and jets. Drawn at half size with the depth of the
    // finished scene at hand, so that nothing ends in a hard line.
    spray: {
      vs: `layout(location=0) in vec2 aP;uniform sampler2D uNoise;
uniform vec4 uA,uB,uM[5];// uA: car, kind, exposure, nearest distance; uB: life, strength, size, own car
out vec4 vL,vT;out vec3 vP;flat out vec4 vK;
${past}${airLight}
void main(){
 gl_Position=vec4(2.,2.,2.,1.);vL=vT=vec4(0.);vK=vec4(0.);vP=vec3(0.);
 int id=gl_InstanceID,wh=id&3;float slot=float(id>>2),side=(wh&1)==0?-1.:1.,seed=float(wh)*17.+uA.x*41.+uA.y*97.;
 vec3 a0=h3(slot,seed);float life=mix(uM[0].x,uM[0].y,a0.x)*uB.x;
 float turns=eye.w/life+a0.y,n=mod(floor(turns),911.),k=fract(turns),age=k*life,q=(eye.w-age)*${RATE}.;
 vec4 w=past(q,uA.x,wh),m=past(q,uA.x,4),e=past(q,uA.x,5);
 vec3 a=h3(slot+n*3.7,seed+n),b=h3(slot+n*1.9+7.,seed+n*2.3);
 // Water under the tyre, 0 dry to 1 deep, and how hard it is thrown
 float wet=w.w/(w.w+1.4),v=m.x,go=smoothstep(5.,60.,v),hit=m.w;
 float p=sat(uM[3].x*wet+uM[3].y)*go;p=max(p,hit*smoothstep(.3,1.,w.w)*(uM[1].w<1.?.6:1.));
 if(w.w<=0.||a.x>p)return;
 // Out and back from behind the tyre; what goes inwards stays little and low
 float front=wh<2?1.:0.,dir=side*(a.y<.84+front*.16?1.:-.4);
#if T==1
 dir*=1.-1.7*e[wh];
#endif
 float us=v*mix(uM[1].x,uM[1].y,a.z),uh=(uM[2].x+uM[2].y*v)*(.3+.7*b.x)*(.55+.6*wet)*(1.-front*.45),ux=dir*(uM[2].z+uM[2].w*v)*(.15+.85*b.y)*(.45+.8*wet);
 // Deep water does not spray, it is thrown: a curtain to both sides
 float big=smoothstep(3.5,11.,w.w)*smoothstep(6.,45.,v);uh+=big*(1.5+5.*b.x*b.z);ux+=dir*big*(2.+9.*b.y);
 ux+=m.z*(.2+.6*b.z);uh+=hit*(2.+4.*b.x);ux+=dir*hit*7.*b.y;w.x-=.16+.12*b.y;
 float dr=uM[1].z,g=uM[1].w,E=exp(-dr*age),J=(1.-E)/dr,wake=v*uM[3].w,G=exp(-1.5*age);
 float s=w.x+wake*(1.-G)/1.5+(us-wake)*J,x=w.y+dir*.1+ux*J+m.y*J*.6,h=(uh+g/dr)*J-g*age/dr;
 if(abs(w.y)<9.5)x=clamp(x,-7.75,7.75);// the barriers stop it
 float vs=wake*G+(us-wake)*E,vx=ux*E,vh=(uh+g/dr)*E-g/dr;
 float size=mix(uM[0].z,uM[0].w,uM[1].w<1.?1.-exp(-k*2.6):sqrt(k))*(.7+.6*b.z)*uB.z*(.75+.5*wet)*(1.+big*.8);
 if(uM[1].w<1.){// Mist: eddies carry it about
  vec2 t=textureLod(uNoise,vec2(s*.013+a.x,age*.21+a.y),1.).rg-.5;x+=t.x*2.6*k;h+=(t.y+.25)*1.5*k;h=max(h,size*.3);}
 else if(h<-.05)return;
#if T==1
 size*=1.-.5*e[wh];h*=1.-.45*e[wh];
#endif
 if(uM[1].w<1.&&abs(w.y)<9.5){float to=7.9-min(size,1.2)*.85;x=clamp(x,-to,to);}
 h+=w.z;Fr f=frameAt(s);vec3 P=f.c+f.r*x+f.u*h;
 vec3 rel=f.f*(vs-run.z)+f.r*vx+f.u*vh,A=P-rel*uA.z*.5,B=P+rel*uA.z*.5;
 float za=dot(A,cf.xyz),zb=dot(B,cf.xyz),z=dot(P,cf.xyz);if(min(za,zb)<.25){float o=.25;if(z<o)return;if(za<o)A=mix(P,A,(z-o)/max(z-za,1e-3));if(zb<o)B=mix(P,B,(z-o)/max(z-zb,1e-3));za=dot(A,cf.xyz);zb=dot(B,cf.xyz);}
 vec2 pa=vec2(dot(A,cr.xyz),dot(A,cu.xyz))/za,pb=vec2(dot(B,cr.xyz),dot(B,cu.xyz))/zb,d=pb-pa;
 float len=length(d)*z,turn1=a.y*6.2831+b.x*(uM[1].w<1.?age*1.5:0.);vec2 dirn=normalize(mix(vec2(cos(turn1),sin(turn1)),d/max(length(d),1e-4),smoothstep(.015,uM[1].w<1.?.35:.09,len/size)));
 vec2 nrm=vec2(-dirn.y,dirn.x),c=aP*2.;vec3 C=c.y<0.?A:B;
 C+=(cr.xyz*(dirn.x*c.y+nrm.x*c.x)+cu.xyz*(dirn.y*c.y+nrm.y*c.x))*size;
 // Water of the others that the eye drives through is a thin veil
 float near2=smoothstep(uA.w,uA.w+2.6,z)*mix(uB.w>.5?1.:.22,1.,smoothstep(7.,15.,z));
 float al=uM[3].z*uB.y*(.4+.6*wet)*(1.-big*.38)*(uM[1].w<1.?1.-.4*hit:1.)*outside(s,x,h)*(1.-big*smoothstep(.07,.22,age))*smoothstep(0.,uM[1].w<1.?.1+.25*hit:.04,k)*pow(1.-k,uM[1].w<1.?1.3:.8)*near2/(1.+len/size*.2);
#if T==1
 al*=1.-.12*e[wh];
#elif T==0
 // What the others throw leaves the driving line ahead open
 al*=1.-smoothstep(1.,5.,s-uBox[0].x)*(1.-smoothstep(.9,2.6,abs(x-uBox[0].y)))*(.3+.65*big);
#endif
 if(al<.012)return;
 // Drops are streaks in every picture as long as they move against the eye
 float far1=1.+len/size*.5,kk=1./(1.+min(len/size*(uM[1].w<1.?3.2:16.),4.5));
 vP=C;vL=vec4(airLight(s,x,h,C,f)*TINT,al);
 vT=vec4(c,a.x*9.+b.y*31.,far1*kk);
 vK=vec4(floor(uM[4].x+b.z*uM[4].y*.999),uM[4].z,size,uM[4].w);
 gl_Position=VP*vec4(C,1.);}`,
      fs: `in vec4 vL,vT;in vec3 vP;flat in vec4 vK;out vec4 o;uniform sampler2D uTex,uDepth,uScene;uniform vec4 uA,uZ;// uZ: pixel, near, far
void main(){
 vec2 uv=gl_FragCoord.xy*uZ.xy;float d=texture(uDepth,uv).r,zs=uZ.z*uZ.w/(uZ.w-d*(uZ.w-uZ.z)),z=dot(vP,cf.xyz);
 float soft=sat((zs-z)/(vK.z*.7+.04));if(soft<=0.)discard;
 vec2 c=vT.xy;
 if(vK.x<0.){// mist
  float r=length(c);if(r>1.)discard;
  vec2 q=vec2(c.x,c.y*max(vT.w,.3))*vK.z*.16+vT.z;vec4 n1=texture(uNoise,q),n2=texture(uNoise,q*2.7+eye.w*.05);
  float n=n1.r*.55+n2.g*.33+n2.b*.12,a=smoothstep(.0,.95,(1.-r)*1.35+(n-.68)*2.7)*(.2+1.25*n)*smoothstep(1.,.7,r);
  a=1.-exp(-a*vL.a*soft);
#if T==1
  // Smoke has a sunny and a shady side
  vec2 l=vec2(dot(sun.xyz,cr.xyz),dot(sun.xyz,cu.xyz));float lit=sat(.55+(n-texture(uNoise,q+l*.045).r*.55-n2.g*.33-n2.b*.12)*2.2+.3*dot(c,l));
  o=vec4(vL.rgb*mix(vec3(.62,.7,.86),vec3(1.22,1.17,1.08),lit)*a,a*vK.w);return;
#endif
  o=vec4(vL.rgb*a*(.6+.8*n1.g),a*vK.w);return;}
 float K=clamp(vT.w*(vK.x<4.?1.:2.),.17,1.);
 vec2 t=vec2(c.x*.5+.5,.5+(fract(vT.z)-.5)*(1.-K)*.7+c.y*.5*K);t=(clamp(t,vec2(.012),vec2(.988))+vec2(mod(vK.x,4.),floor(vK.x*.25)))*vec2(.25,.5);
 vec4 m=texture(uTex,t);vec2 n=(m.ba-.5)*2.;float ends=mix(smoothstep(1.,.3,abs(c.y)),1.,smoothstep(.6,1.,K)),haze1=m.r*ends,fine=m.g*ends;
 float lit=sat(.5+n.y*.55+n.x*.2),k=vL.a*soft,a=1.-exp(-(haze1*.42+fine*.8)*k);if(a<.004)discard;
 vec3 bg=min(textureLod(uScene,clamp(uv+n*.06*sat(3./z),vec2(.002),vec2(.998)),0.).rgb,vec3(4.));
 vec3 col=vL.rgb*(a*(.5+.7*lit)+fine*fine*k*vK.y)+bg*fine*a*.3;
 o=vec4(col,a*vK.w);}`,
    },
    // Spindrift: where the road runs open above the sea, gusts carry the finest
    // spray of the surf over the barrier and across the road
    salt: {
      vs: `layout(location=0) in vec2 aP;uniform sampler2D uNoise;uniform vec4 uA;// how open left and right, exposure
out vec4 vL,vT;out vec3 vP;flat out vec4 vK;
void main(){
 gl_Position=vec4(2.,2.,2.,1.);vL=vT=vec4(0.);vK=vec4(0.);vP=vec3(0.);
 float id=float(gl_InstanceID),side=mod(id,2.)*2.-1.,open=side<0.?uA.x:uA.y,cell=floor(id*.5),R=120.;if(open<.03)return;
 float s0=(cell+h11(cell*1.7+side*3.1))*2.6,m=ceil((run.x+4.-s0)/R),s=s0+m*R,ds=s-run.x;
 float t=eye.w/(1.7+h11(cell*2.3+side))+h11(cell*3.9+side*7.),n=floor(t)+m*17.,k=fract(t);vec3 a=vec3(h11(n*1.3+cell*.7+side),h11(n*2.1+cell*1.9+side*5.),h11(n*.7+cell*2.9+side*9.));
 float gust=smoothstep(.36,.6,texture(uNoise,vec2(s*.0043+side*.3,eye.w*.017)).r+.12*a.z);
 float thin=mod(cell,3.)<1.?1.:0.,wind=mix(6.5,11.,a.x),x=side*(9.6-wind*k*1.1),h=.15+a.y*.9+(1.5+1.2*a.z)*k*(1.35-k);
 float al=open*gust*(thin>.5?1.5:.95)*smoothstep(0.,.15,k)*pow(1.-k,1.1)*smoothstep(3.,11.,ds)*(1.-smoothstep(85.,R,ds));if(al<.004)return;
 Fr f=frameAt(s);vec3 P=f.c+f.r*x+f.u*h;float z=dot(P,cf.xyz);if(z<.5)return;
 vec3 v=(-side*wind*f.r+f.u*(1.-k)*1.6-f.f*run.z*.25);vec2 d=normalize(vec2(dot(v,cr.xyz),dot(v,cu.xyz))+1e-4),q=vec2(-d.y,d.x),c=aP*2.;
 float size=thin>.5?1.4+1.6*k:1.+2.6*k,tall=thin>.5?.55:.62;
 vec3 C=P+(cr.xyz*(d.x*c.y+q.x*c.x*tall)+cu.xyz*(d.y*c.y+q.y*c.x*tall))*size;
 vP=C;vL=vec4(sunC.rgb*(.34+.45*pow(max(dot(normalize(P),sun.xyz),0.),6.))+ambU.rgb*.7,al);
 vT=vec4(c,a.x*9.+cell,1.);vK=vec4(thin>.5?4.+floor(a.y*3.99):-1.,thin>.5?.8:0.,size,1.);
 gl_Position=VP*vec4(C,1.);}`,
      fs: '',
    },
    // Single drops, drawn sharp into the scene itself
    drops: {
      vs: `layout(location=0) in vec2 aP;
uniform vec4 uA,uB,uM[5];out vec2 vT;out vec4 vL;
${past}${airLight}
void main(){
 gl_Position=vec4(2.,2.,2.,1.);vT=vec2(0.);vL=vec4(0.);
 int id=gl_InstanceID,wh=id&3;float slot=float(id>>2),side=(wh&1)==0?-1.:1.,seed=float(wh)*13.+uA.x*37.+401.;
 vec3 a0=h3(slot,seed);float life=mix(uM[0].x,uM[0].y,a0.x)*uB.x,turns=eye.w/life+a0.y,n=mod(floor(turns),911.),k=fract(turns),age=k*life,q=(eye.w-age)*${RATE}.;
 vec4 w=past(q,uA.x,wh),m=past(q,uA.x,4),e=past(q,uA.x,5);vec3 a=h3(slot+n*3.7,seed+n),b=h3(slot+n*1.9+7.,seed+n*2.3);
 float wet=w.w/(w.w+1.4),v=m.x,go=smoothstep(4.,50.,v),hit=m.w,p=max(sat(uM[3].x*wet+uM[3].y)*go,hit*smoothstep(.3,1.,w.w));if(w.w<=0.||a.x>p)return;
 float dir=side*(a.y<.85?1.:-.6),us=v*mix(uM[1].x,uM[1].y,a.z),uh=(uM[2].x+uM[2].y*v)*(.2+.8*b.x*b.x+.2*wet),ux=dir*(uM[2].z+uM[2].w*v)*(.1+.9*b.y*b.y)*(.6+.8*wet)+m.z*(.2+.9*b.z);
 float big=smoothstep(3.5,11.,w.w)*smoothstep(6.,45.,v);uh+=hit*(2.+5.*b.x)+big*(1.+6.*b.x*b.z);ux+=dir*(hit*8.*b.y+big*(1.+10.*b.y));
 float dr=uM[1].z,g=uM[1].w,E=exp(-dr*age),J=(1.-E)/dr,s=w.x-.2+us*J,x=w.y+dir*.1+ux*J,h=(uh+g/dr)*J-g*age/dr+.03;if(h<0.)return;float free=outside(s,x,h+w.z);if(free<.05)return;
 Fr f=frameAt(s);vec3 P=f.c+f.r*x+f.u*(h+w.z);float z=dot(P,cf.xyz);if(z<.6)return;
 vec3 rel=(f.f*(us*E-run.z)+f.r*ux*E+f.u*((uh+g/dr)*E-g/dr))*uA.z,A=P-rel*.5,B=P+rel*.5;if(min(dot(A,cf.xyz),dot(B,cf.xyz))<.3)return;
 float size=mix(uM[0].z,uM[0].w,b.z*b.z),px=z*cr.w*2.*res.z,wide=max(size,px*.8);
 vec3 t=B-A,nn=normalize(cross(t+cu.xyz*1e-4,P));vec3 C=(aP.y<0.?A:B)+nn*aP.x*2.*wide+normalize(t+1e-5)*aP.y*2.*wide;
 float len=length(t);vT=aP*2.;
 vL=vec4(airLight(s,x,h+w.z,P,f)*GRIT*uM[3].z,1.)*uB.y*free*sat(size/wide)*(1.-k*k)*smoothstep(1.,3.2,z)/(1.+len/wide*.05);
 gl_Position=VP*vec4(C,1.);}`,
      fs: `in vec2 vT;in vec4 vL;out vec4 o;void main(){float a=sat(1.-abs(vT.x));a*=a*(1.-vT.y*vT.y);o=vec4(vL.rgb*a,vL.a*a*.35);}`,
    },
  };

  shaders.salt.fs = shaders.spray.fs;

  // ---- drawing -------------------------------------------------------------
  // Numbers of a kind of particle, five rows:
  //   life from, to, half width at birth, at the end
  //   speed along the course as a part of the car's, from, to; drag; weight
  //   upwards base, per m/s; sideways base, per m/s
  //   how many of them for deep water, for none; strength; wind behind the car
  //   first picture (below 0: mist), number of pictures; tearing; cover
  const KINDS = [
    // Rain in the city
    {
      mist: [0.7, 1.9, 0.1, 1.7, 0.3, 0.8, 2.4, 0.2, 1.3, 0.055, 0.5, 0.03, 0.9, 0.35, 0.42, 0.4, -1, 0.5, 0, 0.5],
      jet: [0.2, 0.7, 0.04, 0.5, 0.4, 0.97, 2.4, 8, 1.6, 0.11, 0.3, 0.03, 0.9, 0.5, 3.2, 0.28, 4, 4, 3.4, 0.5],
      fan: [0.24, 0.7, 0.05, 0.58, 0.7, 0.99, 1.7, 9, 1, 0.05, 1.2, 0.065, 1.1, 0.05, 2.1, 0.25, 0, 4, 4.6, 0.5],
      drops: [0.25, 0.8, 0.005, 0.012, 0.45, 0.98, 1.4, 9.8, 1, 0.1, 0.8, 0.075, 1, 0.1, 13, 0, 0, 0, 0, 0],
    },
    // Islands: smoke of rubber, dust and grit from the kerb
    {
      mist: [0.8, 2.2, 0.2, 2.1, 0.2, 0.8, 2.2, -0.35, 1.2, 0.016, 0.4, 0.014, 1.35, -0.1, 2.6, 0.2, -1, 0.5, 0, 0.95],
      drops: [0.25, 0.8, 0.006, 0.018, 0.4, 0.95, 0.8, 9.8, 1, 0.06, 0.6, 0.045, 1.5, -0.6, 1.1, 0, 0, 0, 0, 0],
    },
    // Orbit: the rail glows where a car slides, and throws sparks
    {
      mist: [0.16, 0.5, 0.08, 0.55, 0.5, 0.96, 2.4, -0.6, 0.5, 0.012, 0.3, 0.016, 1.1, -0.1, 0.55, 0.3, -1, 0.5, 0, 0],
      jet: [0.12, 0.4, 0.03, 0.3, 0.5, 0.98, 2.2, 2, 0.8, 0.045, 0.3, 0.03, 1.1, -0.15, 1.3, 0.2, 4, 4, 5, 0],
      drops: [0.3, 1, 0.005, 0.014, 0.4, 0.97, 0.7, 3.5, 0.8, 0.06, 0.8, 0.06, 1.2, -0.25, 5, 0, 0, 0, 0, 0],
    },
  ];
  function link(G) {
    // G: helpers of gl.js. All state of one context lives here
    const { gl, prog, bind, f4, target, free, setup, buffer, attrs, vao, meshes } = G;
    let hist = null,
      histTex = null,
      atlasTex = null,
      map = null, // tracks on the road
      strip = null,
      front = 0,
      last = null,
      nearCars = [],
      now1 = 0, // world and course of this picture
      course = 0;
    const boxes = new Float32Array(16);
    const rows = 4 * ROWS;
    function texture(w, h, inner, format, type, data, filter, mip) {
      const t = gl.createTexture();
      bind(9, t);
      gl.texImage2D(gl.TEXTURE_2D, 0, inner, w, h, 0, format, type, data);
      if (mip) gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mip ? gl.LINEAR_MIPMAP_LINEAR : filter);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      return t;
    }
    let work = null,
      made = null;
    const grain = () => (G.low() || G.coarse() ? 128 : 256);
    function ready() {
      if (histTex) return;
      hist = new Float32Array(BINS * rows * 4);
      histTex = texture(BINS, rows, gl.RGBA32F, gl.RGBA, gl.FLOAT, hist, gl.NEAREST);
      const a = made || atlas(grain());
      made = null;
      atlasTex = texture(a.w, a.h, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, a.data, gl.LINEAR, true);
      bind(9, atlasTex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAX_LEVEL, 4);
    }
    // Where the wheels are and what they do. gl-cars.js knows it exactly;
    // without it the place follows from the state of the race.
    const WX = 1.17,
      WF = 1.8,
      WB = -1.8;
    function wheels(g, me, cars) {
      if (typeof GLCars !== 'undefined' && GLCars.contacts) {
        const l = GLCars.contacts();
        if (l && l.length) return l;
      }
      return cars.map((c) => {
        const lane = (c.lane || 0) * vtWorld.frame(g.t, c.z).split,
          yaw = c.steer * 0.075 + c.drift * 0.47,
          X = c.x + lane * 14,
          mid = c.z + 1.8,
          cs = Math.cos(yaw),
          sn = Math.sin(yaw);
        return {
          i: c.i, own: c === me, z: c.z, v: c.v / 3.6, air: c.air * 8.6, drift: c.drift, boost: c.boost, brake: 0,
          wheels: [[-WX, WF], [WX, WF], [-WX, WB], [WX, WB]].map(([a, b]) => ({
            s: mid + b * cs - a * sn, x: X + a * cs + b * sn, h: lane > 0 ? lane * vtWorld.LIFT : 0, v: c.v / 3.6, slip: c.drift * -c.v * 0.06, spin: 0, load: c.air ? 0 : 1, down: !c.air, hit: 0,
          })),
        };
      });
    }
    // Water maps of the courses, made when the course is first driven
    const pools = {};
    function water(t) {
      if (pools[t] !== undefined) return pools[t];
      const p = pond(t);
      if (!p) return (pools[t] = null);
      const o = texture(PW, PH, gl.R8, gl.RED, gl.UNSIGNED_BYTE, p.data, gl.LINEAR, true);
      setup(gl.TEXTURE_2D, gl.REPEAT, gl.CLAMP_TO_EDGE, true, 8);
      return (pools[t] = o);
    }
    // Along the course this map repeats every 256 metres
    const SPAN = 256,
      FADE = [[2.4, 0.4], [45, 1.4], [0.55, 7]],
      WIDE = [16, 44, 16];
    function tracks(t, world, z, list, dt, fresh) {
      const small = G.low() || G.coarse(),
        w = (small ? 128 : 256) * (world === 1 ? 2 : 1),
        h = small ? 512 : 1024;
      bind(15, null);
      if (!map || map.w !== w || map.h !== h) {
        free(map);
        map = target(w, h, gl.RGBA16F);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
        bind(9, map.t);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
        fresh = true;
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, map.f);
      gl.viewport(0, 0, w, h);
      gl.disable(gl.DEPTH_TEST);
      gl.depthMask(false);
      gl.clearColor(0, 0, 0, 0);
      const ahead = Math.floor(((z + SPAN - 18) / SPAN) * h),
        rows = ahead - front;
      if (fresh || rows < 0 || rows > h * 0.8) gl.clear(gl.COLOR_BUFFER_BIT);
      else if (rows > 0) {
        // The map moves on: what comes into sight has not been driven on yet
        gl.enable(gl.SCISSOR_TEST);
        const a = mod(front, h),
          n = Math.min(rows, h - a);
        gl.scissor(0, a, w, n);
        gl.clear(gl.COLOR_BUFFER_BIT);
        if (rows > n) {
          gl.scissor(0, 0, w, rows - n);
          gl.clear(gl.COLOR_BUFFER_BIT);
        }
        gl.disable(gl.SCISSOR_TEST);
      }
      front = ahead;
      const v = [];
      if (!fresh && last)
        for (const c of list) {
          const o = last.contacts.find((q) => q.i === c.i);
          if (!o || c.z - z > SPAN - 24 || c.z < z - 16) continue;
          c.wheels.forEach((q, k) => {
            const p = o.wheels[k],
              far = Math.abs(q.s - p.s);
            if (!q.down || !p.down || far > 12 || far < 1e-3) return;
            const push = clamp(q.v / 9) * Math.min(1.3, q.load),
              slide = (world ? smooth(7, 19, Math.abs(q.slip)) : clamp(Math.abs(q.slip) / 9)) + clamp(Math.abs(q.spin || 0) / 16) * 0.6 + (world ? clamp(q.hit || 0) * 0.8 : 0),
              val = world === 0 ? [0.62 * push + 0.2 * slide, clamp(q.v / 40) * (0.5 + slide)] : world === 1 ? [clamp(slide * 0.9 - 0.12) + 0.03, slide * 0.6] : [0.12 + 0.6 * clamp(slide) + (c.boost ? 0.12 : 0), clamp(slide - 0.3)];
            const half = (q.w || 0.33) * [0.72, 0.56, 0.36][world],
              dx = q.x - p.x,
              ds = q.s - p.s,
              l = Math.hypot(dx, ds),
              nx = (ds / l) * half,
              ns = (-dx / l) * half,
              a = mod(p.s, SPAN) - p.s;
            for (const off of mod(p.s, SPAN) + ds > SPAN - 1 ? [a, a - SPAN] : [a]) {
              const at = (e, side) => [((e.x + side * nx) / WIDE[world]) * 2, ((e.s + off + side * ns) / SPAN) * 2 - 1, side, 0, ...val, 0];
              v.push(...at(p, -1), ...at(p, 1), ...at(q, 1), ...at(p, -1), ...at(q, 1), ...at(q, -1));
            }
          });
        }
      gl.enable(gl.BLEND);
      if (dt > 0) {
        // Everything fades: water runs back, dust settles, rails cool down
        const [a, b] = FADE[world].map((k) => Math.exp(-dt / k));
        prog('trace', 0);
        gl.blendColor(a, b, 0, 0);
        gl.blendFunc(gl.ZERO, gl.CONSTANT_COLOR);
        gl.bindVertexArray(meshes.quad);
        // The unit square seen as a strip that covers the map
        gl.vertexAttrib4f(1, 0, 0, 0, 1);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      }
      if (v.length) {
        const f = new Float32Array(v);
        if (!strip) {
          strip = { b: buffer(new Float32Array(7 * 6 * 48), gl.DYNAMIC_DRAW) };
          strip.v = vao(() => attrs(strip.b, [[0, 4], [1, 3]], 7));
        }
        gl.bindBuffer(gl.ARRAY_BUFFER, strip.b);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, f.subarray(0, 7 * 6 * 48));
        prog('trace', 0);
        gl.blendFunc(gl.ONE, gl.ONE);
        gl.blendEquation(gl.MAX);
        gl.bindVertexArray(strip.v);
        gl.drawArrays(gl.TRIANGLES, 0, Math.min(6 * 48, f.length / 7));
        gl.blendEquation(gl.FUNC_ADD);
      }
      gl.disable(gl.BLEND);
    }
    // Before the road is drawn
    function road(t) {
      const p = water(t);
      if (p) bind(5, p);
      bind(15, map.t);
    }
    // One step: what happened since the last picture goes into the table
    function step(g, me, cars, now, dt, fresh) {
      ready();
      const W3 = vtWorld,
        world = (now1 = courses[(course = g.t)].world),
        list = wheels(g, me, cars);
      nearCars = list;
      boxes.fill(-1e6);
      list.slice(0, 4).forEach((c, k) => {
        const [a, b, d, e] = c.wheels,
          mean = (n) => (a[n] + b[n] + d[n] + e[n]) / 4;
        boxes.set([mean('s'), mean('x'), mean('h') + c.air, Math.atan2(a.x + b.x - d.x - e.x, a.s + b.s - d.s - e.s)], k * 4);
      });
      water(g.t);
      tracks(g.t, world, me.z, list, dt, fresh);
      const state = list.map((c) => {
        const o = cars.find((v) => v.i === c.i) || me,
          was = last && !fresh ? last.state.find((v) => v.i === c.i) : null,
          r = new Float32Array(rows / 4 * 4),
          lane = (o.lane || 0) * W3.frame(g.t, o.z).split;
        let air = 0,
          fall = 0;
        c.wheels.forEach((w, k) => {
          const x = w.x - lane * 14,
            on = w.down && !o.done,
            // A tyre that is only steered slips by up to 10 m/s and keeps its grip
            slide = smooth(9, 21, Math.abs(w.slip)) * (k < 2 ? 0.5 : 1) + clamp(Math.abs(w.spin || 0) / 14 - 0.15) * 0.7,
            // Sand lies on the kerb of the islands
            dust = world === 1 ? smooth(6.7, 7.2, Math.abs(x)) * clamp(c.v / 25) : 0,
            deep = !on ? 0 : world === 0 ? depth(g.t, w.s, x) : world === 1 ? 7 * Math.max(clamp(slide), dust) : 6 * clamp(slide + (c.boost ? 0.12 : 0));
          r[20 + k] = dust / (dust + clamp(slide) + 0.01);
          if (!on) air++;
          fall = Math.max(fall, w.hit || 0);
          r.set([w.s, w.x, w.h, deep], k * 4);
        });
        // A landing: a crown of water, on dry roads dust and a chirp of rubber
        const landed = was && was.air > 2 && air < 3 ? 1 : 0,
          hit = Math.max(landed, was ? was.hit - dt * (world ? 3.6 : 9) : 0),
          // The first wave out of a puddle is the high one, then the tyre has cut
          // its way: no curtain for longer than a blink
          most = Math.max(r[3], r[7], r[11], r[15]),
          dive = most > 4.5 && was ? was.dive + dt : 0;
        for (let k = 0; k < 4; k++) {
          const o = k * 4 + 3;
          if (!world) r[o] = Math.min(r[o], 4.5 + Math.max(0, r[o] - 4.5) * (1 - smooth(0.07, 0.16, dive)));
          else if (hit > 0 && r[o] < 6 * hit && c.wheels[k].down) {
            r[o] = 6 * hit;
            r[20 + k] = 0.35;
          }
        }
        r.set([c.v, o.dx || 0, c.wheels[2].slip || 0, Math.max(0, hit)], 16);
        return { i: c.i, r, air, dive, hit: Math.max(0, hit), z: o.z, own: !!c.own };
      });
      const b1 = Math.floor(now * RATE) + 1,
        b0 = fresh || !last ? b1 - BINS + 1 : Math.max(b1 - BINS + 1, Math.floor(last.now * RATE) + 1);
      for (let car = 0; car < 4; car++) {
        const s = state.find((v) => v.i === car),
          old = s && last && !fresh ? last.state.find((v) => v.i === car) : null;
        if (!s || !old || Math.abs(old.z - s.z) > 60) {
          // Unknown until now: nothing was thrown before this moment
          for (let r = 0; r < ROWS; r++)
            for (let b = 0; b < BINS; b++) hist.set(s ? s.r.subarray(r * 4, r * 4 + 4) : [0, 0, 0, 0], ((car * ROWS + r) * BINS + b) * 4);
          for (let r = 0; r < 4; r++) for (let b = 0; b < BINS; b++) hist[((car * ROWS + r) * BINS + b) * 4 + 3] = 0;
          continue;
        }
        for (let b = b0; b <= b1; b++) {
          const k = clamp((b / RATE - last.now) / Math.max(1e-4, now - last.now), 0, 2.5);
          for (let r = 0; r < ROWS; r++) {
            const o = ((car * ROWS + r) * BINS + (b & (BINS - 1))) * 4;
            for (let i = 0; i < 4; i++) hist[o + i] = old.r[r * 4 + i] + (s.r[r * 4 + i] - old.r[r * 4 + i]) * k;
            if (r < 4) hist[o + 3] = Math.max(0, hist[o + 3]);
          }
        }
      }
      if (!last || fresh || now > last.now) last = { now, state, contacts: list.map((c) => ({ i: c.i, wheels: c.wheels.map((w) => ({ s: w.s, x: w.x, down: w.down })) })) };
      bind(14, histTex);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, BINS, rows, gl.RGBA, gl.FLOAT, hist);
    }
    // Cars from far to near with the number of particles each deserves
    function crowd(me) {
      return nearCars
        .map((c) => ({ c, d: c.z - me.z }))
        .filter(({ d }) => d > -9 && d < 150)
        .sort((a, b) => b.d - a.d);
    }
    const quality = () => (G.low() ? 0.3 : G.coarse() ? 0.55 : 1);
    function run(u, kind, c, d, n, expo, near, life, strong, big) {
      const own = c.own ? 1 : 0;
      gl.uniform4fv(u.uBox, boxes);
      f4(u.uA, c.i, { mist: 1, jet: 2, fan: 3, drops: 4 }[kind], expo, near);
      f4(u.uB, life, strong, big, own);
      gl.uniform4fv(u.uM, KINDS[now1][kind]);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, Math.max(4, Math.round(n / 4) * 4));
    }
    // Single drops go into the scene before it is resolved
    function drops(me, T) {
      if (!nearCars.length || api.off) return;
      bind(15, T.up[1].t);
      const u = prog('drops'),
        q = quality();
      bind(14, histTex);
      gl.enable(gl.BLEND);
      gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE);
      gl.depthMask(false);
      gl.bindVertexArray(meshes.quad);
      for (const { c, d } of crowd(me)) run(u, 'drops', c, d, (c.own ? 420 : 340) * q * smooth(80, 24, d), G.calm() ? 0.002 : 0.011, 0, 1, 1, 1);
    }
    // Drops on the lens: a few, after a big splash of the own car or of one close
    // ahead. They hit the lower corners, away from signs, rivals and the road
    // ahead, stick for a moment and run off outwards, each with a thin track.
    const beads = [],
      beadData = new Float32Array(96),
      dice = random(77),
      MOST = 5;
    let blur1 = 0,
      due = 0;
    function lens(me, T, rain, dt) {
      if (G.calm() || G.low() || now1 || api.off) return (beads.length = 0), [0, 0];
      let rate = 0,
        fog1 = 0;
      const v = me.v / 3.6;
      for (const c of nearCars) {
        const d = c.wheels[2].s - me.z,
          r = last.state.find((o) => o.i === c.i)?.r,
          deep = r ? Math.max(r[3], r[7], r[11], r[15]) : 0,
          big = smooth(5.5, 10, deep) * smooth(14, 45, c.v);
        if (c.own) rate += big * 16;
        else if (d > 2 && d < 26) {
          const near1 = (1 - d / 26) * Math.exp(-(((c.wheels[2].x + c.wheels[3].x) / 2 - me.x - (me.lane || 0) * 14) ** 2) / 7);
          rate += near1 * big * 14;
          fog1 = Math.max(fog1, near1 * smooth(0, 0.8, deep) * smooth(8, 60, c.v));
        }
      }
      blur1 += (fog1 - blur1) * (1 - Math.exp(-dt * 3));
      due = rate > 0 ? Math.min(2, due + rate * dt) : 0;
      while (due >= 1) {
        due--;
        if (beads.length >= MOST) continue;
        const side = dice() < 0.5 ? -1 : 1,
          x = 0.5 + side * (0.25 + 0.17 * dice()),
          y = 0.09 + 0.27 * dice();
        beads.push({ x, y, x0: x, y0: y, r: 0.014 + 0.015 * dice() ** 1.6, t: 0, stay: 0.12 + 0.3 * dice(), s: 0, q: dice() });
      }
      for (let i = beads.length - 1; i >= 0; i--) {
        const b = beads[i],
          x = b.x - 0.5,
          y = b.y - 0.62,
          l = Math.hypot(x, y);
        b.t += dt;
        // Wind drives it; it halts and slips as drops on glass do
        if (b.t > b.stay) b.s = Math.min(1.1, b.s + dt * (0.4 + 2.2 * smooth(15, 85, v)) * (0.55 + 0.9 * Math.max(0, Math.sin(b.t * 17 + b.q * 9))));
        b.x += (x / l) * b.s * dt;
        b.y += (y / l) * b.s * dt - 0.012 * dt;
        b.dx = x / l;
        b.dy = y / l;
        if (b.t > 1.6 || b.x < -0.04 || b.x > 1.04 || b.y < -0.05) beads.splice(i, 1);
      }
      if (beads.length) {
        const [w, h] = [Math.max(64, T.w >> 1), Math.max(64, T.h >> 1)];
        if (!T.lens || T.lens.w !== w || T.lens.h !== h) {
          free(T.lens);
          T.lens = target(w, h, gl.RGBA8);
        }
        gl.bindFramebuffer(gl.FRAMEBUFFER, T.lens.f);
        gl.viewport(0, 0, w, h);
        gl.clearColor(0.5, 0.5, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        const u = prog('lens'),
          wide = T.w / T.h;
        let n = 0;
        const put = (...a) => beadData.set(a, n++ * 8);
        for (const b of beads) {
          const gone = 1 - smooth(1.3, 1.6, b.t),
            run = Math.hypot((b.x - b.x0) * wide, b.y - b.y0),
            tail = Math.min(run, 0.16);
          // Direction in the picture, where a step sideways is as long as one up
          let dx = b.dx * wide,
            dy = b.dy;
          const l = Math.hypot(dx, dy);
          dx /= l;
          dy /= l;
          if (tail > b.r) put(b.x - (dx / wide) * tail * 0.5, b.y - dy * tail * 0.5, b.r * 0.5, tail * 0.5, dx, dy, 0.85 * gone, 1);
          b.long = b.r * (1 + 0.55 * smooth(0, 0.7, b.s));
        }
        for (const b of beads) {
          const l = Math.hypot(b.dx * wide, b.dy);
          put(b.x, b.y, b.r * (1 - 0.1 * smooth(0, 0.7, b.s)), b.long, (b.dx * wide) / l, b.dy / l, smooth(0, 0.03, b.t) * (1 - smooth(1.3, 1.6, b.t)), 0);
        }
        gl.uniform4fv(u.uD, beadData);
        gl.enable(gl.BLEND);
        gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        gl.bindVertexArray(meshes.quad);
        gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, n);
        gl.disable(gl.BLEND);
        bind(12, T.lens.t);
      }
      return [beads.length ? 1 : 0, blur1];
    }
    // Mist and sheets on a layer of their own, laid over the scene by the
    // pass that also blurs it
    function spray(me, T, scene, near, far) {
      // Fine enough for streaks; the smallest devices get by with a third
      const part = G.low() ? 3 : 2,
        [w, h] = [Math.max(80, Math.round(scene.w / part)), Math.max(80, Math.round(scene.h / part))];
      if (!T.wet || T.wet.w !== w || T.wet.h !== h) {
        free(T.wet);
        T.wet = target(w, h, gl.RGBA16F);
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, T.wet.f);
      gl.viewport(0, 0, w, h);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      const list = crowd(me);
      if (!list.length || api.off) return;
      const u = prog('spray'),
        thick = now1 ? 1 : (SOAK[courses[course].mood] || SOAK.night)[3],
        q = quality() * (thick < 1 ? 0.65 : 1),
        expo = G.calm() ? 0.002 : 0.0115;
      bind(14, histTex);
      bind(9, atlasTex);
      bind(12, scene.d);
      bind(13, scene.t);
      bind(15, T.up[1].t);
      gl.enable(gl.BLEND);
      gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      f4(u.uZ, 1 / w, 1 / h, near, far);
      gl.bindVertexArray(meshes.quad);
      for (const { c, d } of list) {
        const own = c.own,
          far1 = smooth(150, 60, d),
          m = (now1 === 1 ? (own ? 300 : 170) : own ? 72 : 96) * q * (0.35 + 0.65 * far1);
        run(u, 'mist', c, d, m, expo, own && now1 !== 1 ? 1.6 : 1.2, thick * [0.5, 0.6, 1][now1] * (own ? 1 : [1.75, 1.6, 1][now1]), (own && !now1 ? 0.7 : 1) * far1, own && !now1 ? 0.7 : 1);
        if (d < 90 && now1 !== 1) {
          if (!now1) run(u, 'fan', c, d, (own ? 150 : 130) * q * smooth(90, 20, d), expo, own ? 1.3 : 1.2, thick, 1, 1);
          run(u, 'jet', c, d, (own ? 170 : 130) * q * smooth(90, 20, d), expo, own ? 1.3 : 1.2, thick, 1, 1);
        }
      }
      if (now1 === 1) {
        // Open sea beside the road ahead?
        const W3 = vtWorld,
          open = [-1, 1].map((side) => 1 - W3.land(course, me.z + 34, side));
        if (Math.max(...open) > 0.03 && !G.calm()) {
          const u = prog('salt');
          f4(u.uZ, 1 / w, 1 / h, near, far);
          f4(u.uA, open[0], open[1], 0, 0);
          gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, G.low() ? 48 : 92);
        }
      }
      gl.disable(gl.BLEND);
    }
    // One step of preparation while the menu is open; false when all is there
    function ahead(t) {
      if (!histTex && !made) {
        if (work) return true;
        work = tiles(grain());
        const go = () => {
          const s = histTex ? { done: true, value: null } : work.next();
          if (s.done) made = s.value;
          else setTimeout(go, 24);
        };
        go();
      } else if (!histTex) ready();
      else if (pools[t] === undefined) water(t);
      else return false;
      return true;
    }
    return { step, road, drops, spray, lens, ahead };
  }

  // off: for measuring what all this costs
  const api = { pond, depth, atlas, shaders, link, KINDS, PW, PH, DEEP, off: false };
  return api;
})();
