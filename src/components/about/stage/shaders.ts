/**
 * GLSL for the /about particle film (classic attribute / varying /
 * gl_FragColor syntax; three.js compiles ShaderMaterial as GLSL ES 3.00).
 *
 * Every particle carries two target positions (aFrom, aTo) and two role tags.
 * The kind of each endpoint is a uniform, so the per-kind branches below are
 * uniform control flow (cheap). Each endpoint is "shaped" (the surface gets
 * its height, the paths get the reveal front, the network rotates and
 * expands), then the two are blended with a staggered ease and pushed off
 * the straight line by curl noise × sin(πm), so particles travel on curves.
 */

const NOISE = /* glsl */ `
vec4 permute4(vec4 x) { return mod(((x * 34.0) + 10.0) * x, 289.0); }
vec4 taylorInvSqrt4(vec4 r) { return 1.79284291400159 - 0.85373472095314 * r; }

// 3D simplex noise with analytic gradient (after Gustavson / McEwan, MIT).
float snoiseGrad(vec3 v, out vec3 grad) {
  const vec2 C = vec2(1.0 / 6.0, 1.0 / 3.0);
  const vec4 D = vec4(0.0, 0.5, 1.0, 2.0);
  vec3 i = floor(v + dot(v, C.yyy));
  vec3 x0 = v - i + dot(i, C.xxx);
  vec3 g = step(x0.yzx, x0.xyz);
  vec3 l = 1.0 - g;
  vec3 i1 = min(g.xyz, l.zxy);
  vec3 i2 = max(g.xyz, l.zxy);
  vec3 x1 = x0 - i1 + C.xxx;
  vec3 x2 = x0 - i2 + C.yyy;
  vec3 x3 = x0 - D.yyy;
  i = mod(i, 289.0);
  vec4 p = permute4(permute4(permute4(
      i.z + vec4(0.0, i1.z, i2.z, 1.0))
    + i.y + vec4(0.0, i1.y, i2.y, 1.0))
    + i.x + vec4(0.0, i1.x, i2.x, 1.0));
  float n_ = 0.142857142857;
  vec3 ns = n_ * D.wyz - D.xzx;
  vec4 j = p - 49.0 * floor(p * ns.z * ns.z);
  vec4 x_ = floor(j * ns.z);
  vec4 y_ = floor(j - 7.0 * x_);
  vec4 x = x_ * ns.x + ns.yyyy;
  vec4 y = y_ * ns.x + ns.yyyy;
  vec4 h = 1.0 - abs(x) - abs(y);
  vec4 b0 = vec4(x.xy, y.xy);
  vec4 b1 = vec4(x.zw, y.zw);
  vec4 s0 = floor(b0) * 2.0 + 1.0;
  vec4 s1 = floor(b1) * 2.0 + 1.0;
  vec4 sh = -step(h, vec4(0.0));
  vec4 a0 = b0.xzyw + s0.xzyw * sh.xxyy;
  vec4 a1 = b1.xzyw + s1.xzyw * sh.zzww;
  vec3 p0 = vec3(a0.xy, h.x);
  vec3 p1 = vec3(a0.zw, h.y);
  vec3 p2 = vec3(a1.xy, h.z);
  vec3 p3 = vec3(a1.zw, h.w);
  vec4 norm = taylorInvSqrt4(vec4(dot(p0, p0), dot(p1, p1), dot(p2, p2), dot(p3, p3)));
  p0 *= norm.x;
  p1 *= norm.y;
  p2 *= norm.z;
  p3 *= norm.w;
  vec4 m = max(0.6 - vec4(dot(x0, x0), dot(x1, x1), dot(x2, x2), dot(x3, x3)), 0.0);
  vec4 m2 = m * m;
  vec4 m4 = m2 * m2;
  vec4 pdotx = vec4(dot(p0, x0), dot(p1, x1), dot(p2, x2), dot(p3, x3));
  vec4 temp = m2 * m * pdotx;
  grad = -8.0 * (temp.x * x0 + temp.y * x1 + temp.z * x2 + temp.w * x3);
  grad += m4.x * p0 + m4.y * p1 + m4.z * p2 + m4.w * p3;
  grad *= 42.0;
  return 42.0 * dot(m4, pdotx);
}

// Divergence-free flow: curl of three decorrelated noise potentials.
vec3 curlNoise(vec3 p) {
  vec3 g1;
  vec3 g2;
  vec3 g3;
  snoiseGrad(p, g1);
  snoiseGrad(p + vec3(31.416, -47.853, 12.793), g2);
  snoiseGrad(p + vec3(-233.145, -113.408, -185.31), g3);
  return vec3(g3.y - g2.z, g1.z - g3.x, g2.x - g1.y);
}
`;

export const VERTEX = /* glsl */ `
uniform float uTime;
uniform float uMorph;
uniform float uFromKind;
uniform float uToKind;
uniform vec2 uPointer;
uniform float uPointerAmt;
uniform vec4 uPulse;      // x, y (ndc), strength, age (s)
uniform float uIntensity;
uniform float uOpacity;
uniform float uSize;
uniform float uPixelRatio;
uniform float uDist;      // camera → focus distance: particles at focus are uSize px
uniform float uGain;      // per-tier light budget (fewer particles carry more)
uniform float uAspect;
uniform vec3 uColorA;     // paper
uniform vec3 uColorB;     // violet
uniform vec3 uColorC;     // signal (network twinkles only)
uniform float uAccentMix;
uniform vec2 uFog;        // near, far (view distance)
uniform float uReveal;
uniform vec3 uPathO;
uniform vec3 uPathT;
uniform vec3 uPathV;
uniform vec3 uPathP;      // len, drift, min spread
uniform vec3 uSurfW;      // weights: sin·cos, saddle, ripple
uniform float uFocus[5];
uniform float uNetAge;
uniform float uNetTilt;
uniform float uPlate;     // chapter 02: 0 BFS · 1 z = f(x, y) · 2 gravity well · 3 class densities · 4 bell
uniform float uWarp;      // chapter fly-through, 0..1
uniform float uBoot;      // ignition, 0 → 1 once
uniform vec3 uBootO;      // the point the field unfolds from
uniform float uLens;      // depth of field, 0 (everything sharp) .. 1
uniform vec2 uPointerVel; // cursor velocity (ndc / s, damped)

attribute vec3 aFrom;
attribute vec3 aTo;
attribute vec2 aTag;
attribute vec4 aSeed;

varying vec3 vColor;
varying float vAlpha;
varying float vBokeh;

${NOISE}

float hash11(float p) {
  p = fract(p * 0.1031);
  p *= p + 33.33;
  p *= p + p;
  return fract(p);
}

struct Shape {
  vec3 p;
  float a;
  float acc;
  float size;
  float drift;
  float sig;
  float tn; // brightness variation (random per particle unless a shape overrides)
  float sv; // size variation
  float lens; // how much of the depth of field this particle takes (drawn marks stay sharp)
};

float surfaceHeight(vec2 q, float t) {
  float f0 = sin(q.x * 0.68 + t * 0.32) * cos(q.y * 0.68 - t * 0.21) * 1.25;
  float f1 = (q.x * q.x - q.y * q.y) * 0.038 * (0.9 + 0.1 * sin(t * 0.4));
  float r = length(q);
  float f2 = sin(r * 1.35 - t * 1.05) * 1.45 / (1.0 + r * 0.26);
  return dot(vec3(f0, f1, f2), uSurfW);
}

// CHAPTER 02: the five things the surface can be, one per plate. p is the
// particle's place on the plane (xz); q is the same, centred on the plane.
// Each is drawn the way its subject is drawn on paper: a lattice, a surface,
// orbits, contours, profiles. The dense point grid is only the ink.
void plateField(int id, vec2 p, float t, out vec2 qo, out float h, out float a, out float acc) {
  vec2 q = p - vec2(0.0, -2.0);
  qo = p;
  if (id == 0) {
    // ALGORITHMS: breadth-first search on a lattice. The frontier is a
    // diamond (every node at the same L1 distance) that keeps leaving the source.
    vec2 dl = (0.5 - abs(fract(q / 1.2) - 0.5)) * 1.2;   // distance to the nearest lattice line, per axis
    float dm = min(dl.x, dl.y);
    float line = exp(-dm * dm * 240.0);
    float node = exp(-dot(dl, dl) * 55.0);
    float d = abs(q.x) + abs(q.y);
    float w = mod(t * 1.1, 13.0);
    float front = exp(-(d - w) * (d - w) * 2.2);
    float visited = (1.0 - smoothstep(w - 0.25, w + 0.25, d)) * (1.0 - w / 13.0);
    h = -0.95 + 0.3 * front * node;
    a = 0.05 + line * (0.7 + 0.6 * visited) + node * 1.0 + front * (0.3 + 2.4 * line);
    acc = front * line;
  } else if (id == 1) {
    // MATHEMATICS: z = f(x, y), morphing between three functions
    float f = surfaceHeight(p, t);
    h = f - 0.6;
    a = 0.56 + 0.4 * clamp(f, -1.0, 1.5);   // every point is lit here: keep it level with the line drawings
    acc = smoothstep(0.75, 1.45, f);
  } else if (id == 2) {
    // PHYSICS: a gravity well drawn as a polar grid. Depth goes as -1/r and
    // orbital speed as r^-3/2 (Kepler), so the spokes wind into spirals.
    float r = length(q);
    float ang = t * 0.5 / pow(r + 0.7, 1.5);
    float c = cos(ang);
    float sn = sin(ang);
    qo = vec2(c * q.x - sn * q.y, sn * q.x + c * q.y) + vec2(0.0, -2.0);
    float rd = (0.5 - abs(fract(r * 0.75) - 0.5)) / 0.75;                       // to the nearest orbit ring
    float sd = (0.5 - abs(fract(atan(q.y, q.x) * 1.2732395) - 0.5)) * r * 0.7853982; // to the nearest of 8 spokes
    float ring = exp(-rd * rd * 240.0);
    float spoke = exp(-sd * sd * 240.0);
    float core = exp(-r * r * 1.5);
    h = 0.15 - 2.5 / sqrt(r * r + 0.7);
    a = 0.05 + (ring * 1.15 + spoke * 0.8) * (0.45 + 0.9 * exp(-r * 0.3)) + 1.1 * core;
    acc = exp(-r * r * 0.8);
  } else if (id == 3) {
    // MACHINE LEARNING: three class densities drawn as contour lines; the lit
    // ridge is where the two strongest classes tie, the decision boundary.
    vec2 d1 = q - vec2(-2.9, 1.1);
    vec2 d2 = q - vec2(2.6, 1.6);
    vec2 d3 = q - vec2(0.2, -2.6);
    float g1 = exp(-dot(d1, d1) * 0.16);
    float g2 = exp(-dot(d2, d2) * 0.16);
    float g3 = exp(-dot(d3, d3) * 0.16);
    float m1 = max(g1, max(g2, g3));
    float m3 = min(g1, min(g2, g3));
    float m2 = g1 + g2 + g3 - m1 - m3;
    float tie = (m1 - m2) * 11.0;
    float edge = exp(-tie * tie) * smoothstep(0.03, 0.22, m1);
    float iso = 0.5 - abs(fract(m1 * 7.0) - 0.5);
    float cont = exp(-iso * iso * 110.0) * smoothstep(0.05, 0.2, m1);
    h = -0.95 + 1.9 * m1;
    a = 0.05 + 1.1 * cont + 2.0 * edge;
    acc = edge;
  } else {
    // QUANTITATIVE SYSTEMS: a normal density drawn as its own profile,
    // repeated into the distance; the mean is the marked line.
    float sg = 1.55;
    float g = exp(-q.x * q.x / (2.0 * sg * sg));
    float pd = (0.5 - abs(fract(q.y * 0.55) - 0.5)) / 0.55;   // to the nearest profile
    // the profiles nearest the camera would fill the frame: start them further out
    float prof = exp(-pd * pd * 280.0) * (1.0 - smoothstep(1.4, 2.6, q.y));
    float mean = exp(-q.x * q.x * 60.0) * (1.0 - smoothstep(1.4, 2.6, q.y));
    h = -0.95 + 2.3 * g;
    a = 0.03 + prof * (0.75 + 1.3 * g) + 0.7 * mean * g;
    acc = mean;
  }
}

float focusOf(float tag) {
  if (tag < 1.5) return uFocus[0];
  if (tag < 2.5) return uFocus[1];
  if (tag < 3.5) return uFocus[2];
  if (tag < 4.5) return uFocus[3];
  return uFocus[4];
}

Shape shapeOf(int kind, vec3 p, float tag, vec4 s) {
  Shape o;
  o.p = p;
  o.a = 1.0;
  o.acc = step(s.w, uAccentMix);
  o.size = 1.0;
  o.drift = 0.03;
  o.sig = 0.0;
  o.tn = 0.32 + 0.68 * s.z * s.z;
  o.sv = 0.55 + 0.9 * s.y * s.y;
  o.lens = 1.0;

  if (kind == 0) {
    // DUST: the volume rises slowly through the frame (wrapping, faded at
    // both ends); the floor of registration marks stays put.
    if (tag < 0.5) {
      float H = 9.0;
      float rise = mod(p.y + 4.0 + uTime * (0.055 + 0.012 * s.y), H);
      o.p.y = rise - 4.0;
      o.a = smoothstep(0.0, 1.4, rise) * (1.0 - smoothstep(H - 1.6, H, rise));
      o.drift = 0.22;
    } else if (tag < 1.5) {
      o.a = 1.3; o.drift = 0.0; o.size = 1.0; o.acc = 0.0; o.tn = 0.6 + 0.4 * s.z; o.sv = 0.9 + 0.3 * s.y;
      o.lens = 0.12; // the measuring surface is drawn, not photographed
    } else {
      o.a = 0.75; o.drift = 0.08; o.size = 0.8;
    }
  } else if (kind == 1) {
    // SCREEN: a refresh band rolls down the phosphor; the caret blinks
    o.drift = 0.006;
    if (tag < 0.5) {
      float by = mix(2.5, -2.3, fract(uTime * 0.085));
      float d = p.y - by;
      o.a = 0.2 + 0.9 * exp(-d * d * 7.0);
    } else if (tag < 1.5) {
      o.a = 0.9;
    } else if (tag < 2.5) {
      o.a = 1.35; o.size = 1.1; o.acc = 0.0;
    } else {
      o.a = 1.5 * step(0.45, fract(uTime * 0.9)); o.size = 1.1; o.acc = 0.0;
    }
  } else if (kind == 2) {
    // LATTICE: packets travel along the rack links
    o.drift = 0.01;
    if (tag < 0.5) {
      o.a = 1.0;
    } else if (tag < 1.5) {
      o.a = 0.62;
    } else if (tag < 2.5) {
      o.a = 1.1;
    } else if (tag < 3.5) {
      float pk = pow(max(0.0, sin(p.x * 1.1 + p.y * 0.7 - uTime * 1.4 + s.y * 0.5)), 18.0);
      o.a = 0.45 + 1.6 * pk;
      o.acc = max(o.acc, pk);
    } else if (tag < 4.5) {
      o.a = 1.15; o.acc = 1.0;
    } else {
      o.a = 0.5; o.drift = 0.08;
    }
  } else if (kind == 3) {
    // SURFACE: the plane takes the mathematics of the plate in front of it
    float pl = clamp(uPlate, 0.0, 4.0);
    float fi = floor(pl);
    float fr = pl - fi;
    fr = fr * fr * (3.0 - 2.0 * fr);
    vec2 qa;
    float ha;
    float aa;
    float ca;
    plateField(int(fi + 0.5), p.xz, uTime, qa, ha, aa, ca);
    if (fr > 0.002) {
      vec2 qb;
      float hb;
      float ab;
      float cb;
      plateField(int(min(fi + 1.0, 4.0) + 0.5), p.xz, uTime, qb, hb, ab, cb);
      qa = mix(qa, qb, fr);
      ha = mix(ha, hb, fr);
      aa = mix(aa, ab, fr);
      ca = mix(ca, cb, fr);
    }
    o.p.xz = qa;
    o.p.y = ha;
    o.a = aa;
    o.acc = max(o.acc, ca);
    o.drift = 0.0;
  } else if (kind == 4) {
    // BLUEPRINT
    o.drift = 0.006;
    if (tag < 0.5) {
      o.a = 1.0;
    } else if (tag < 1.5) {
      o.a = 0.8;
    } else if (tag < 2.5) {
      o.a = 1.0; o.acc = 1.0;
    } else if (tag < 3.5) {
      o.a = 0.6; o.size = 0.8; o.acc = 0.0;
    } else {
      o.a = 0.5; o.acc = 0.0;
    }
  } else if (kind == 5) {
    // PATHS: unsimulated particles wait on the front (a Brownian-bridge
    // estimate of their path at the current time) and are deposited as the
    // front sweeps past. Continuous at the front, so it reads as drawing.
    o.drift = 0.004;
    vec3 rel = p - uPathO;
    float len = uPathP.x;
    float tt = dot(rel, uPathT) / len;
    float r = uReveal;
    if (tag > -0.5) {
      float hl = step(hash11(tag * 7.13 + 3.1), 0.09);
      o.acc = hl;
      o.a = 0.78 + 0.5 * hl;
      o.tn = 0.5 + 0.5 * hash11(tag * 3.7 + 1.3);
      o.sv = 1.0;
      if (tt > r) {
        float vv = dot(rel, uPathV);
        float k = max(sqrt(r / max(tt, 1e-3)), uPathP.z);
        float nv = uPathP.y * r + (vv - uPathP.y * tt) * k;
        o.p += uPathT * ((r - tt) * len) + uPathV * (nv - vv);
        o.a = step(s.x, 0.2) * (0.35 + 0.55 * smoothstep(0.0, 0.2, r));
        o.acc = 0.65;
        o.size = 1.1;
        o.tn = 0.32 + 0.68 * s.z * s.z;
        o.sv = 0.55 + 0.9 * s.y * s.y;
      } else {
        o.a *= 1.0 + 1.8 * exp(-(r - tt) * 34.0);
      }
    } else {
      o.a = 0.75 * (1.0 - smoothstep(r - 0.004, r + 0.012, tt));
      o.acc = 0.0;
    }
  } else if (kind == 6) {
    // DISTRIBUTION
    o.drift = 0.004;
    if (tag > -0.5) {
      float hl = step(hash11(tag * 7.13 + 3.1), 0.09);
      o.acc = hl;
      o.a = 0.82 + 0.45 * hl;
      o.tn = 0.5 + 0.5 * hash11(tag * 3.7 + 1.3);
      o.sv = 1.0;
    } else if (tag > -3.5 && tag < -2.5) {
      o.a = 1.4; o.acc = 1.0; o.size = 1.1;
    } else {
      o.a = 0.7; o.acc = 0.0;
    }
  } else if (kind == 7) {
    // CONSTELLATION: stillness; the focused achievement brightens
    o.drift = 0.006;
    if (tag < 0.5) {
      o.a = 0.42 + 0.22 * sin(uTime * (0.25 + s.x * 0.6) + s.y * 40.0);
      o.size = 0.8;
    } else if (tag < 5.5) {
      float f = focusOf(tag);
      o.a = 0.8 + 1.7 * f;
      o.acc = max(o.acc, 0.8 * f);
      o.size = 1.0 + 0.3 * f;
    } else {
      o.a = 0.5;
    }
  } else if (kind == 9) {
    // TITLE: the film's title card, set in the site's own typeface and
    // sampled into points. A band of light crosses it, slowly.
    if (tag < 0.5) {
      float sweep = mod(uTime * 0.85, 18.0) - 9.0;
      float d = p.x - sweep;
      o.a = 1.35 + 0.9 * exp(-d * d * 0.8);
      o.drift = 0.004;
      o.lens = 0.0;
      o.tn = 0.72 + 0.28 * s.z;
      o.sv = 0.85 + 0.3 * s.y;
      o.acc = step(s.w, 0.05);
    } else {
      o.a = 0.55; o.drift = 0.1; o.size = 0.85;
    }
  } else {
    // NETWORK: differential rotation, slow expansion, outflow, rare signal twinkles
    float rho = length(p.xz);
    float ang = tag < 1.5 ? uTime * (0.035 + 0.08 / (0.8 + rho)) : uTime * 0.018;
    float c = cos(ang);
    float sn = sin(ang);
    o.p.xz = vec2(c * p.x - sn * p.z, sn * p.x + c * p.z);
    float E = 1.0 + 0.6 * (1.0 - exp(-uNetAge / 55.0));
    if (tag > 3.5) {
      float ph = fract(s.x + uNetAge * 0.016);
      o.p *= 0.45 + 1.25 * ph;
      o.a = smoothstep(0.0, 0.12, ph) * (1.0 - smoothstep(0.72, 1.0, ph)) * 0.8;
      o.size = 0.8;
    } else if (tag > 2.5) {
      o.a = 0.42;
    } else if (tag > 1.5) {
      o.a = 1.25;
      if (s.w < 0.05) {
        float tw = pow(max(0.0, sin(uTime * (0.45 + s.x * 0.8) + s.y * 40.0)), 30.0);
        o.sig = tw;
        o.a *= 1.0 + 2.2 * tw;
      }
    } else if (tag > 0.5) {
      o.a = 0.9;
    } else {
      o.a = 0.85;
    }
    o.p *= E;
    float ct = cos(uNetTilt);
    float st = sin(uNetTilt);
    o.p.yz = vec2(ct * o.p.y - st * o.p.z, st * o.p.y + ct * o.p.z);
    o.drift = 0.012;
  }
  return o;
}

void main() {
  Shape A = shapeOf(int(uFromKind + 0.5), aFrom, aTag.x, aSeed);
  Shape B = shapeOf(int(uToKind + 0.5), aTo, aTag.y, aSeed);

  // staggered morph: a deliberate left-to-right wipe (short individual
  // flights, long sweep), lightly salted so the front isn't a hard edge
  float sweep = clamp(A.p.x * 0.07 + 0.5, 0.0, 1.0);
  float delay = (sweep * 0.88 + aSeed.x * 0.12) * 0.5;
  float m = clamp((uMorph - delay) / 0.5, 0.0, 1.0);
  float e = m < 0.5 ? 4.0 * m * m * m : 1.0 - pow(-2.0 * m + 2.0, 3.0) * 0.5;

  // curved flight: one coherent curl field (sampled at the midpoint of each
  // particle's journey), so neighbours travel together in ribbons
  vec3 pos = mix(A.p, B.p, e);
  float arc = sin(3.14159265 * e);
  if (arc > 0.001) {
    vec3 c = curlNoise((A.p + B.p) * 0.085 + vec3(0.0, 0.0, aSeed.x * 0.22));
    pos += c * arc * (0.34 + 0.12 * aSeed.w);
  }
  float dr = mix(A.drift, B.drift, e);
  if (dr > 0.0) {
    pos += dr * vec3(
      sin(uTime * (0.13 + aSeed.x * 0.17) + aSeed.y * 6.2831),
      sin(uTime * (0.11 + aSeed.y * 0.15) + aSeed.z * 6.2831),
      sin(uTime * (0.12 + aSeed.z * 0.16) + aSeed.w * 6.2831)
    );
  }

  // ignition: the whole field unfolds from one point, nearest particles
  // first, fast out and a long settle
  float bootA = 1.0;
  if (uBoot < 0.999) {
    float far = clamp(length(pos - uBootO) * 0.04, 0.0, 1.0);
    float b = clamp((uBoot * 1.5 - far * 0.32 - aSeed.z * 0.18) / 1.0, 0.0, 1.0);
    float eb = 1.0 - pow(1.0 - b, 5.0);
    pos = mix(uBootO, pos, eb);
    bootA = smoothstep(0.0, 0.05, b) * (1.0 + 1.6 * (1.0 - eb));
  }

  vec4 mv = modelViewMatrix * vec4(pos, 1.0);
  vec4 clip = projectionMatrix * mv;
  vec2 ndc = clip.xy / max(clip.w, 1e-4);

  // pointer: screen-space repulsion; pulse: an expanding ring
  vec2 dp = ndc - uPointer;
  dp.x *= uAspect;
  float dl = length(dp);
  float pf = uPointerAmt * (1.0 - smoothstep(0.0, 0.3, dl));
  vec2 dq = ndc - uPulse.xy;
  dq.x *= uAspect;
  float ql = length(dq);
  float rd = (ql - uPulse.w * 1.3) / 0.16;
  float ring = uPulse.z * exp(-rd * rd);
  vec2 push = (dp / max(dl, 1e-4)) * pf * 0.12 + (dq / max(ql, 1e-4)) * ring * 0.18;
  // wake: a moving cursor drags the field along its path and leaves a swirl
  vec2 vel = uPointerVel;
  vel.x *= uAspect;
  float pv = length(vel);
  if (pv > 0.002) {
    float wf = uPointerAmt * (1.0 - smoothstep(0.0, 0.55, dl)) * min(pv, 3.0);
    push += (vel / pv) * wf * 0.05 + (vec2(-dp.y, dp.x) / max(dl, 1e-4)) * wf * 0.035;
  }
  push.x /= uAspect;
  // fly-through: the field streaks outward from the centre of the frame, each
  // particle by its own amount (so it reads as depth, not as a zoom)
  float wk = uWarp * (0.05 + 0.32 * aSeed.y * aSeed.y);
  push += ndc * wk;
  float depth = -mv.z;
  mv.x += push.x * depth / projectionMatrix[0][0];
  mv.y += push.y * depth / projectionMatrix[1][1];
  gl_Position = projectionMatrix * mv;

  float fog = 1.0 - smoothstep(uFog.x, uFog.y, depth);
  float nearFade = smoothstep(0.5, 2.4, depth);
  float vig = 1.0 - smoothstep(0.7, 1.5, length(ndc * vec2(0.9, 1.0)));
  float tone = mix(A.tn, B.tn, e);
  float a = mix(A.a, B.a, e) * tone * fog * nearFade * (0.3 + 0.7 * vig) * uIntensity * uOpacity * uGain;
  a *= (1.0 + pf * 1.4 + ring * 1.6 + uWarp * 0.5) * bootA;

  float acc = clamp(mix(A.acc, B.acc, e), 0.0, 1.0);
  vec3 col = mix(uColorA, uColorB, acc);
  col = mix(col, uColorC, clamp(mix(A.sig, B.sig, e), 0.0, 1.0));

  float px = uSize * mix(A.size, B.size, e) * mix(A.sv, B.sv, e) * uPixelRatio * (uDist / max(depth, 0.1));
  px *= 1.0 + uWarp * 0.9 * aSeed.y * aSeed.y;
  float minPx = 1.1 * uPixelRatio;
  if (px < minPx) {
    a *= px / minPx;
    px = minPx;
  }
  // the lens: what sits off the focal plane opens into a soft disc, and its
  // light spreads over the disc (so it dims as it grows)
  float coc = abs(depth - uDist) / max(uDist, 0.1);
  float bokeh = smoothstep(0.1, 0.95, coc) * uLens * mix(A.lens, B.lens, e);
  px *= 1.0 + 4.6 * bokeh;
  a /= 1.0 + 6.0 * bokeh * bokeh;
  px = min(px, mix(30.0, 56.0, bokeh) * uPixelRatio);

  if (a < 0.003) {
    // invisible: cull before rasterisation
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    gl_PointSize = 0.0;
  } else {
    gl_PointSize = px;
  }
  vColor = col;
  vAlpha = a;
  vBokeh = bokeh;
}
`;

export const FRAGMENT = /* glsl */ `
varying vec3 vColor;
varying float vAlpha;
varying float vBokeh;

void main() {
  vec2 c = gl_PointCoord * 2.0 - 1.0;
  float r2 = dot(c, c);
  if (r2 > 1.0) discard;
  float halo = 1.0 - r2;
  halo *= halo;
  float core = exp(-r2 * 9.0);
  // in focus: a point with a halo. Out of focus: a flat disc with a slightly
  // brighter rim, the way a lens renders a point of light it cannot resolve.
  float disc = (1.0 - smoothstep(0.8, 1.0, r2)) * (0.55 + 0.45 * smoothstep(0.3, 0.92, r2));
  float shape = mix(halo * 0.62 + core * 0.55, disc, clamp(vBokeh * 1.7, 0.0, 1.0));
  gl_FragColor = vec4(vColor, vAlpha * shape);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;
