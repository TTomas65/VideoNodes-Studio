import { halftoneMaxRipples, halftoneRippleLifetime } from './halftone-settings.js';

export function halftoneFragment(webgl2) {
  return `${webgl2 ? '#version 300 es' : '#version 100'}
  precision highp float;
  precision highp int;

  #define MAX_RIPPLES ${halftoneMaxRipples}
  #define PI 3.14159265

  uniform vec2 uRes;            // render pixels
  uniform float uScale;         // render pixels per reference pixel
  uniform float uTime;          // animation time (scaled by speed)
  uniform vec2 uFrame;          // reference coordinates at 720px on the short edge

  uniform int uMode;
  uniform int uShape;
  uniform int uGrid;
  uniform float uCell;
  uniform float uMinSize;
  uniform float uMaxSize;
  uniform float uContrast;
  uniform int uInvertSize;
  uniform float uFreq;

  uniform float uWaveAmp;
  uniform float uWaveFreq;
  uniform float uWaveAngle;
  uniform float uWaveSpeed;
  uniform float uZoomPulse;
  uniform vec2 uPan;

  uniform float uRotation;
  uniform float uRotSpeed;
  uniform float uRotByField;

  uniform float uTwist;
  uniform float uWarp;
  uniform vec2 uMouse;
  uniform float uMouseStrength;
  uniform float uMouseRadius;
  uniform vec3 uRipples[MAX_RIPPLES];   // x, y, elapsed seconds
  uniform int uRippleCount;
  uniform int uRainbow;

  uniform int uSplit;
  uniform float uSplitAngle;
  uniform float uSplitPos;
  uniform float uFalloff;
  uniform float uDivider;

  uniform vec3 uColorA;
  uniform vec3 uColorB;
  uniform vec3 uDividerColor;

  #define MAX_STOPS 8
  uniform int uGradMode;
  uniform int uStopCount;
  uniform vec4 uStops[MAX_STOPS];
  uniform float uGradMix;
  uniform float uGradOffset;

  ${webgl2 ? 'out vec4 outColor;' : '#define outColor gl_FragColor'}

  vec2 res;
  vec2 splitP0;
  vec2 splitN;

  mat2 rot(float a) {
    float c = cos(a), s = sin(a);
    return mat2(c, -s, s, c);
  }

  vec3 hsl2rgb(float h, float s, float l) {
    vec3 k = mod(vec3(0.0, 8.0, 4.0) + h / 30.0, 12.0);
    float a = s * min(l, 1.0 - l);
    return l - a * clamp(min(k - 3.0, 9.0 - k), -1.0, 1.0);
  }

  float hash2(vec2 p) {
    ${webgl2 ? `
    uvec2 q = uvec2(ivec2(floor(p)) + 32768);
    uint h = q.x * 1597334677u ^ q.y * 3812015801u;
    h ^= h >> 16u; h *= 0x7feb352du; h ^= h >> 15u;
    return float(h) / 4294967295.0;` : `
    vec3 hash = fract(vec3(floor(p).xyx) * 0.1031);
    hash += dot(hash, hash.yzx + 33.33);
    return fract((hash.x + hash.y) * hash.z);`}
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash2(i), hash2(i + vec2(1, 0)), f.x),
               mix(hash2(i + vec2(0, 1)), hash2(i + vec2(1, 1)), f.x), f.y);
  }

  float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    for (int i = 0; i < 4; i++) {
      v += a * noise(p);
      p = p * 2.03 + vec2(17.1, 9.7);
      a *= 0.5;
    }
    return v / 0.9375;
  }

  // --- Shape signed distance functions (inscribed radius = 1) ---------------
  float sdBox(vec2 p, vec2 b) {
    vec2 d = abs(p) - b;
    return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0);
  }

  float sdTriangle(vec2 p) {
    const float k = 1.7320508;
    const float r = 1.7320508; // half side for inradius 1
    p.x = abs(p.x) - r;
    p.y = p.y + r / k;
    if (p.x + k * p.y > 0.0) p = vec2(p.x - k * p.y, -k * p.x - p.y) / 2.0;
    p.x -= clamp(p.x, -2.0 * r, 0.0);
    return -length(p) * sign(p.y);
  }

  float sdHexagon(vec2 p) {
    const vec3 k = vec3(-0.866025404, 0.5, 0.577350269);
    p = abs(p);
    p -= 2.0 * min(dot(k.xy, p), 0.0) * k.xy;
    p -= vec2(clamp(p.x, -k.z, k.z), 1.0);
    return length(p) * sign(p.y);
  }

  float sdStar5(vec2 p, float r, float rf) {
    const vec2 k1 = vec2(0.809016994375, -0.587785252292);
    const vec2 k2 = vec2(-k1.x, k1.y);
    p.x = abs(p.x);
    p -= 2.0 * max(dot(k1, p), 0.0) * k1;
    p -= 2.0 * max(dot(k2, p), 0.0) * k2;
    p.x = abs(p.x);
    p.y -= r;
    vec2 ba = rf * vec2(-k1.y, k1.x) - vec2(0, 1);
    float h = clamp(dot(p, ba) / dot(ba, ba), 0.0, r);
    return length(p - ba * h) * sign(p.y * ba.x - p.x * ba.y);
  }

  float sdShape(vec2 q, float flip) {
    if (uShape == 0) return sdTriangle(vec2(q.x, q.y * flip));
    if (uShape == 1) return length(q) - 1.0;
    if (uShape == 2) return sdBox(q, vec2(1.0));
    if (uShape == 3) return (abs(q.x) + abs(q.y) - 1.41421356) * 0.70710678;
    if (uShape == 4) return sdHexagon(q);
    if (uShape == 5) return min(sdBox(q, vec2(1.0, 0.34)), sdBox(q, vec2(0.34, 1.0)));
    if (uShape == 6) return abs(length(q) - 0.72) - 0.28;
    return sdStar5(vec2(q.x, -q.y * flip), 1.25, 0.45);
  }

  // --- Grids: returns cell center, triangle orientation and inscribed radius --
  void gridCell(vec2 p, float s, out vec2 center, out float flip, out float rho) {
    if (uGrid == 0) {
      float h = s * 0.8660254;
      float b = p.y / h;
      float a = p.x / s - b * 0.5;
      vec2 ci = floor(vec2(a, b));
      vec2 f = vec2(a, b) - ci;
      bool lower = f.x + f.y < 1.0;
      vec2 g = ci + (lower ? vec2(1.0 / 3.0) : vec2(2.0 / 3.0));
      center = vec2(s * (g.x + g.y * 0.5), g.y * h);
      flip = lower ? 1.0 : -1.0;
      rho = s * 0.28867513;
    } else if (uGrid == 1) {
      center = (floor(p / s) + 0.5) * s;
      flip = 1.0;
      rho = s * 0.5;
    } else {
      vec2 sz = vec2(s, s * 1.7320508);
      vec2 a = mod(p, sz) - sz * 0.5;
      vec2 b = mod(p - sz * 0.5, sz) - sz * 0.5;
      center = dot(a, a) < dot(b, b) ? p - a : p - b;
      flip = 1.0;
      rho = s * 0.5;
    }
  }

  float splitDist(vec2 p) {
    return dot(p - splitP0, splitN);
  }

  // --- Size field: 0 = smallest, 1 = largest ----------------------------------
  float field(vec2 c, float t) {
    vec2 n = (c - res * 0.5) / (0.5 * min(res.x, res.y));
    float F = uFreq;
    float v;

    if (uMode == 0) {
      float d = splitDist(c);
      v = uSplit == 1
        ? abs(d) / (uFalloff * 0.5 * res.x)
        : 0.5 - d / (uFalloff * res.x);
      v = clamp(v, 0.0, 1.0);
    } else if (uMode == 1) {
      v = 1.05 - length(n) * 0.65 + 0.15 * sin(t * 1.5);
    } else if (uMode == 2) {
      v = 0.5 + 0.5 * sin(length(n) * F * 2.0 - t * 2.0);
    } else if (uMode == 3) {
      v = 0.5 + 0.5 * sin(n.x * F + sin(n.y * F * 0.5 + t) * 1.5 - t * 1.5);
    } else if (uMode == 4) {
      vec2 s1 = vec2(sin(t * 0.31), cos(t * 0.43)) * 0.9;
      vec2 s2 = vec2(cos(t * 0.27 + 2.0), sin(t * 0.36 + 1.0)) * 0.9;
      vec2 s3 = vec2(sin(t * 0.22 + 4.0), cos(t * 0.33 + 3.0)) * 0.9;
      float w = sin(length(n - s1) * F * 2.0 - t * 2.0)
              + sin(length(n - s2) * F * 2.0 - t * 2.0)
              + sin(length(n - s3) * F * 2.0 - t * 2.0);
      v = 0.5 + w / 6.0;
    } else if (uMode == 5) {
      float a = atan(n.y, n.x);
      v = 0.5 + 0.5 * sin(a * 3.0 + length(n) * F * 1.5 - t * 2.0);
    } else if (uMode == 6) {
      vec2 np = n * F * 0.35;
      vec2 wv = vec2(fbm(np + vec2(t * 0.12, 0.0)), fbm(np + vec2(5.2, -t * 0.1)));
      v = smoothstep(0.2, 0.8, fbm(np + wv * 1.5 + vec2(t * 0.05)));
    } else if (uMode == 7) {
      v = 0.5 + 0.5 * sin(t * 2.0 - length(n) * 1.5);
    } else {
      v = 0.5 + 0.5 * sin((abs(n.x) + abs(n.y)) * F * 2.0 - t * 2.0);
    }

    // Wave layer
    float wa = radians(uWaveAngle);
    v += uWaveAmp * sin(dot(c, vec2(cos(wa), sin(wa))) * uWaveFreq * 0.01 - t * uWaveSpeed);

    // Mouse influence
    float md = length(c - uMouse);
    v += uMouseStrength * exp(-md * md / (uMouseRadius * uMouseRadius));

    // Click ripples
    for (int i = 0; i < MAX_RIPPLES; i++) {
      if (i >= uRippleCount) break;
      vec3 r = uRipples[i];
      float age = r.z;
      float ring = (length(c - r.xy) - age * 420.0) / 70.0;
      v += 0.9 * exp(-ring * ring) * max(0.0, 1.0 - age / ${halftoneRippleLifetime.toFixed(1)});
    }

    v = pow(clamp(v, 0.0, 1.0), uContrast);
    return uInvertSize == 1 ? 1.0 - v : v;
  }

  vec3 rainbowAt(vec2 p, float t, float v) {
    return hsl2rgb(mod(p.x * 0.15 + p.y * 0.1 + t * 40.0 + v * 90.0, 360.0), 0.9, 0.56);
  }


  vec3 gradientAt(float position) {
    vec4 previous = uStops[0];
    for (int i = 1; i < MAX_STOPS; i++) {
      if (i >= uStopCount) break;
      vec4 next = uStops[i];
      if (position <= next.a) {
        return mix(previous.rgb, next.rgb, clamp((position - previous.a) / max(next.a - previous.a, 0.00001), 0.0, 1.0));
      }
      previous = next;
    }
    return previous.rgb;
  }

  void main() {
    res = uFrame;
    vec2 p = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y) * uFrame / uRes;
    vec2 center = res * 0.5;
    float t = uTime;

    float sa = radians(uSplitAngle);
    splitN = vec2(cos(sa), sin(sa));
    splitP0 = vec2(uSplitPos * res.x, res.y * 0.5);

    // Distortions (grid space is centered on the screen)
    vec2 q = p - center;
    float R0 = 0.45 * min(res.x, res.y);
    q = rot(uTwist * exp(-dot(q, q) / (R0 * R0)) * sin(t * 0.5)) * q;
    q += uWarp * uCell * vec2(sin(q.y * 0.015 + t * 1.1), cos(q.x * 0.013 - t * 0.9));
    float cell = uCell * (1.0 + uZoomPulse * sin(t * 0.6));
    vec2 pan = uPan * t;
    vec2 gp = q + pan;

    vec2 cc;
    float flip;
    float rho;
    gridCell(gp, cell, cc, flip, rho);

    vec2 fc = cc - pan + center;   // cell center in screen space (for the field)
    float v = field(fc, t);
    float k = mix(uMinSize, uMaxSize, v);

    float coverage = 0.0;
    if (k > 0.001) {
      float size = rho * k;
      float ang = radians(uRotation) + t * uRotSpeed + v * uRotByField * PI;
      vec2 local = rot(ang) * (gp - cc) / size;
      float dpx = sdShape(local, flip) * size;
      coverage = clamp(0.5 - dpx * uScale, 0.0, 1.0);
    }

    float sd = splitDist(p);
    bool right = uSplit == 1 && sd > 0.0;

    vec3 colA = uColorA;
    vec3 colFgA = uColorA;
    if (uRainbow == 1) {
      colA = rainbowAt(p, t, 0.5);
      colFgA = rainbowAt(fc, t, v);
    }

    if (uGradMode > 0) {
      float at = uGradMode == 1 ? p.x / res.x : uGradMode == 2 ? p.y / res.y : v;
      float position = 1.0 - abs(1.0 - mod(at + uGradOffset, 2.0));
      vec3 tint = gradientAt(position);
      colA = mix(colA, tint, uGradMix);
      colFgA = mix(colFgA, tint, uGradMix);
    }
    vec3 bg = right ? colA : uColorB;
    vec3 fg = right ? uColorB : colFgA;
    vec3 col = mix(bg, fg, coverage);

    if (uSplit == 1 && uDivider > 0.0) {
      float dw = abs(sd) - uDivider * 0.5;
      col = mix(col, uDividerColor, clamp(0.5 - dw * uScale, 0.0, 1.0));
    }

    outColor = vec4(col, 1.0);
  }`;
}
