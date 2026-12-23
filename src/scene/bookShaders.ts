export const PAGE_CURL_VERTEX = /* glsl */ `
  uniform float uFlip;
  uniform float uPageWidth;
  uniform float uCurlAmp;

  varying vec2 vUv;
  varying vec3 vWorldPos;
  varying float vSpineShadow;

  void main() {
    vUv = uv;
    // Plane geometry is shifted so local x runs [0 .. uPageWidth] from spine outward.
    float u = clamp(position.x / max(uPageWidth, 0.001), 0.0, 1.0);
    float mid = sin(uFlip * 3.14159265);

    // Outer paper lags slightly behind spine -> natural curved paper arc during page turn.
    float angle = clamp(uFlip * 3.14159265 - mid * (1.0 - cos(u * 1.570796)) * uCurlAmp, 0.0, 3.14159265);
    float archLift = mid * sin(u * 3.14159265) * 0.22;

    float r = position.x;
    vec3 curled = vec3(
      cos(angle) * r,
      position.y,
      sin(angle) * r + archLift + position.z
    );

    vSpineShadow = smoothstep(0.0, 0.14, u);
    vec4 world = modelMatrix * vec4(curled, 1.0);
    vWorldPos = world.xyz;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

/**
 * Candlelit living book page:
 * - Warm cream parchment with spine crease shadow & gilded border
 * - Supports XDoG 2-phase sketch, Bayer 4x4 Pixel Art, and pre-baked Color ASCII
 * - Real-time 5-fingertip warm candlelight illumination directly on the paper!
 */
export const PAGE_FRAGMENT = /* glsl */ `
  uniform sampler2D uTex;
  uniform sampler2D uAsciiTex;
  uniform vec2 uTexel;
  uniform int uStyle;
  uniform float uStroke;
  uniform float uDrawProgress;
  uniform float uHasPhoto;
  uniform float uTime;
  uniform vec3 uParchment;
  uniform vec3 uPrimary;
  uniform vec3 uSecondary;
  uniform vec3 uCandlePos[5];
  uniform float uCandlePower[5];
  uniform float uAmbientLight;

  varying vec2 vUv;
  varying vec3 vWorldPos;
  varying float vSpineShadow;

  float luma(vec3 c) {
    return dot(c, vec3(0.2126, 0.7152, 0.0722));
  }

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  float vnoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
      mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
      u.y
    );
  }

  float fbm(vec2 p) {
    return vnoise(p) * 0.62 + vnoise(p * 2.13 + 3.1) * 0.28 + vnoise(p * 4.3 + 7.4) * 0.1;
  }

  float bayer4(vec2 cell) {
    vec2 m = mod(cell, 4.0);
    int idx = int(m.y) * 4 + int(m.x);
    if (idx == 0) return 0.0 / 16.0;
    if (idx == 1) return 8.0 / 16.0;
    if (idx == 2) return 2.0 / 16.0;
    if (idx == 3) return 10.0 / 16.0;
    if (idx == 4) return 12.0 / 16.0;
    if (idx == 5) return 4.0 / 16.0;
    if (idx == 6) return 14.0 / 16.0;
    if (idx == 7) return 6.0 / 16.0;
    if (idx == 8) return 3.0 / 16.0;
    if (idx == 9) return 11.0 / 16.0;
    if (idx == 10) return 1.0 / 16.0;
    if (idx == 11) return 9.0 / 16.0;
    if (idx == 12) return 15.0 / 16.0;
    if (idx == 13) return 7.0 / 16.0;
    if (idx == 14) return 13.0 / 16.0;
    return 5.0 / 16.0;
  }

  // Fast 9-tap Catmull-Rom Bicubic + Contrast-Adaptive Sharpening (CAS)
  // Keeps original photos razor-sharp & smooth like vector art at any zoom level!
  vec3 sampleBicubicCAS(sampler2D tex, vec2 uv, vec2 texel) {
    vec2 texSize = 1.0 / max(texel, vec2(0.0001));
    vec2 pos = uv * texSize - 0.5;
    vec2 f = fract(pos);
    vec2 i = floor(pos);
    vec2 f2 = f * f;
    vec2 f3 = f2 * f;

    vec2 w0 = f2 - 0.5 * (f3 + f);
    vec2 w1 = 1.5 * f3 - 2.5 * f2 + 1.0;
    vec2 w3 = 0.5 * (f3 - f2);
    vec2 w2 = 1.0 - w0 - w1 - w3;

    vec2 s0 = w0 + w1;
    vec2 s1 = w2 + w3;
    vec2 f0 = w1 / max(s0, vec2(0.0001));
    vec2 f1 = w3 / max(s1, vec2(0.0001));

    vec2 t0 = (i - 0.5 + f0) * texel;
    vec2 t1 = (i + 1.5 + f1) * texel;

    vec3 bicubic =
      (texture2D(tex, vec2(t0.x, t0.y)).rgb * s0.x + texture2D(tex, vec2(t1.x, t0.y)).rgb * s1.x) * s0.y +
      (texture2D(tex, vec2(t0.x, t1.y)).rgb * s0.x + texture2D(tex, vec2(t1.x, t1.y)).rgb * s1.x) * s1.y;

    // Contrast-Adaptive Micro-Sharpening (CAS) — crisp edges without ringing halos!
    vec3 n = texture2D(tex, uv + vec2(0.0, -texel.y)).rgb;
    vec3 s = texture2D(tex, uv + vec2(0.0,  texel.y)).rgb;
    vec3 e = texture2D(tex, uv + vec2( texel.x, 0.0)).rgb;
    vec3 w = texture2D(tex, uv + vec2(-texel.x, 0.0)).rgb;
    vec3 mn = min(bicubic, min(min(n, s), min(e, w)));
    vec3 mx = max(bicubic, max(max(n, s), max(e, w)));
    vec3 contrast = clamp(min(mn, 1.0 - mx) / max(mx, vec3(0.001)), 0.0, 1.0);
    vec3 weight = -0.14 * sqrt(contrast);
    vec3 cas = (bicubic + (n + s + e + w) * weight) / (1.0 + 4.0 * weight);
    return clamp(cas, 0.0, 1.0);
  }

  vec3 renderSharpOriginal(vec2 uv) {
    vec3 sharp = sampleBicubicCAS(uTex, uv, uTexel);
    float organic = fbm(uv * 4.5 + vec2(1.4, 2.1));
    float distC = length((uv - vec2(0.5, 0.48)) * vec2(1.0, 1.1));
    float reveal = smoothstep(uDrawProgress * 1.18 + 0.08, uDrawProgress * 1.18 - 0.14, distC + (organic - 0.5) * 0.24);
    return mix(uParchment * 0.94, sharp, reveal);
  }

  vec3 renderPixel(vec2 uv) {
    float cols = mix(90.0, 50.0, clamp((uStroke - 0.4) / 1.2, 0.0, 1.0));
    vec2 grid = vec2(cols, floor(cols * 1.22));
    vec2 cell = floor(uv * grid);
    vec2 snapped = (cell + 0.5) / grid;
    vec3 col = texture2D(uTex, snapped).rgb;
    float dither = (bayer4(cell) - 0.5) * (0.14 * uStroke);
    vec3 quant = floor(clamp(col + dither, 0.0, 1.0) * 7.0 + 0.5) / 7.0;
    float distC = length(snapped - vec2(0.5, 0.48)) + (fbm(snapped * 4.5) - 0.5) * 0.22;
    float reveal = smoothstep(uDrawProgress * 1.2 + 0.08, uDrawProgress * 1.2 - 0.12, distC);
    return mix(uParchment * 0.92, quant, reveal);
  }

  vec3 renderAscii(vec2 uv) {
    vec3 col = texture2D(uAsciiTex, uv).rgb;
    float distC = length(uv - vec2(0.5, 0.48)) + (fbm(uv * 5.0) - 0.5) * 0.24;
    float reveal = smoothstep(uDrawProgress * 1.22 + 0.06, uDrawProgress * 1.22 - 0.12, distC);
    return mix(uParchment * 0.14, col, reveal);
  }

  // Delicate illustrated gold star emblem for decorative left/end pages
  vec3 renderOrnamentPage(vec2 uv, float grain) {
    vec3 paper = uParchment * (0.94 + grain);
    vec2 p = (uv - 0.5) * vec2(1.0, 1.25);
    float d = length(p);
    float ring1 = smoothstep(0.008, 0.002, abs(d - 0.26));
    float ring2 = smoothstep(0.006, 0.001, abs(d - 0.31));
    float angle = atan(p.y, p.x);
    float rays = pow(abs(cos(angle * 4.0)), 18.0) * smoothstep(0.28, 0.03, d);
    float star = max(max(ring1 * 0.7, ring2 * 0.45), rays * 0.85);
    return mix(paper, uSecondary * 0.85, clamp(star, 0.0, 1.0));
  }

  void main() {
    float grain = (vnoise(vUv * vec2(160.0, 200.0)) - 0.5) * 0.045;
    vec3 baseColor;

    if (uHasPhoto > 0.5) {
      vec2 padMin = vec2(0.11, 0.14);
      vec2 padMax = vec2(0.89, 0.88);
      bool inPhoto = vUv.x >= padMin.x && vUv.x <= padMax.x && vUv.y >= padMin.y && vUv.y <= padMax.y;
      if (inPhoto) {
        vec2 pUv = (vUv - padMin) / (padMax - padMin);
        if (uStyle == 1) baseColor = renderPixel(pUv);
        else if (uStyle == 2) baseColor = renderAscii(pUv);
        else baseColor = renderSharpOriginal(pUv);

        vec2 ie = min(pUv, 1.0 - pUv);
        baseColor *= mix(0.76, 1.0, smoothstep(0.0, 0.025, min(ie.x, ie.y)));
      } else {
        baseColor = uParchment * (0.94 + grain);
        // Thin gilded double border on parchment
        vec2 b = min(vUv, 1.0 - vUv);
        float gilded = smoothstep(0.005, 0.001, abs(min(b.x, b.y) - 0.055));
        baseColor = mix(baseColor, uSecondary * 0.9, gilded * 0.65);
      }
    } else {
      baseColor = renderOrnamentPage(vUv, grain);
      vec2 b = min(vUv, 1.0 - vUv);
      float gilded = smoothstep(0.005, 0.001, abs(min(b.x, b.y) - 0.055));
      baseColor = mix(baseColor, uSecondary * 0.9, gilded * 0.65);
    }

    // Book spine crease shadow
    baseColor *= mix(0.58, 1.0, vSpineShadow);

    // Real-time 5-fingertip warm candlelight illumination!
    float candleLight = 0.0;
    for (int i = 0; i < 5; i++) {
      if (uCandlePower[i] > 0.01) {
        float dist = length(vWorldPos - uCandlePos[i]);
        candleLight += exp(-dist * dist * 0.42) * uCandlePower[i];
      }
    }
    float flicker = 0.97 + 0.03 * sin(uTime * 11.0 + vWorldPos.x * 3.0);
    vec3 warmLit = baseColor * (uAmbientLight + candleLight * 0.72 * flicker)
                 + uPrimary * candleLight * 0.08;

    // Keep portrait pages safely below HDR bloom threshold so faces stay crisp!
    gl_FragColor = vec4(min(warmLit, vec3(0.92)), 1.0);
  }
`;

export const COVER_FRAGMENT = /* glsl */ `
  uniform vec3 uCoverColor;
  uniform vec3 uGold;
  uniform float uTime;
  uniform float uAwake;

  varying vec2 vUv;
  varying float vSpineShadow;

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  void main() {
    float velvet = (hash21(floor(vUv * 240.0)) - 0.5) * 0.05;
    vec3 col = uCoverColor * (0.95 + velvet);

    // Gilded outer frame & delicate central embossed star (zero hardcoded text!)
    vec2 b = min(vUv, 1.0 - vUv);
    float outerBorder = smoothstep(0.008, 0.002, abs(min(b.x, b.y) - 0.065));
    float innerBorder = smoothstep(0.005, 0.001, abs(min(b.x, b.y) - 0.095));

    vec2 p = (vUv - 0.5) * vec2(1.0, 1.25);
    float d = length(p);
    float a = atan(p.y, p.x);
    float star = pow(abs(cos(a * 4.0)), 16.0) * smoothstep(0.24, 0.02, d);
    float ring = smoothstep(0.008, 0.002, abs(d - 0.22));
    float ornament = clamp(outerBorder + innerBorder * 0.65 + star + ring * 0.8, 0.0, 1.0);

    // Living warm golden pulse running along the book spine when hand approaches
    float spineGlow = (1.0 - smoothstep(0.0, 0.09, vUv.x)) * (0.35 + 0.65 * uAwake) * (0.85 + 0.15 * sin(uTime * 3.0));
    vec3 goldHDR = uGold * (1.25 + uAwake * 0.55);

    col = mix(col, goldHDR, ornament * 0.9);
    col += uGold * spineGlow * 1.1;
    col *= mix(0.75, 1.0, vSpineShadow);

    gl_FragColor = vec4(col, 1.0);
  }
`;

export const FLAME_VERTEX = /* glsl */ `
  attribute float aPower;
  attribute float aPhase;
  uniform float uTime;
  uniform float uPixelRatio;
  varying float vPower;
  varying float vPhase;

  void main() {
    vec3 p = position;
    p.y += sin(uTime * 9.0 + aPhase * 7.0) * 0.015;
    vec4 mvPos = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mvPos;
    float pulse = 0.9 + 0.1 * sin(uTime * 12.0 + aPhase * 11.0);
    gl_PointSize = clamp(62.0 * aPower * pulse * uPixelRatio / max(-mvPos.z, 1.2), 0.0, 68.0);
    vPower = aPower;
    vPhase = aPhase;
  }
`;

export const FLAME_FRAGMENT = /* glsl */ `
  uniform vec3 uFlameColor;
  varying float vPower;

  void main() {
    if (vPower < 0.02) discard;
    vec2 uv = gl_PointCoord - vec2(0.5, 0.56);
    // Soft teardrop candle flame shape
    uv.x *= 1.35 + max(0.0, -uv.y) * 1.6;
    float d = length(uv);
    if (d > 0.5) discard;
    float core = exp(-d * d * 26.0);
    float halo = smoothstep(0.5, 0.0, d) * 0.65;
    // Exceeds 1.0 deliberately so Selective UnrealBloomPass makes real candle halos!
    vec3 col = mix(uFlameColor * 1.35, vec3(1.85, 1.72, 1.4), core);
    gl_FragColor = vec4(col, (core + halo * 0.6) * vPower);
  }
`;

export const SNOW_VERTEX = /* glsl */ `
  attribute float aSeed;
  uniform float uTime;
  uniform float uPixelRatio;
  varying float vOpacity;

  void main() {
    vec3 p = position;
    float speed = 0.18 + fract(aSeed * 5.7) * 0.24;
    p.y = mod(p.y - uTime * speed + 5.0, 10.0) - 5.0;
    float phase = uTime * 0.65 + aSeed * 20.0;
    p.x += sin(phase) * 0.24;
    p.z += cos(phase * 1.4) * 0.14;
    vec4 mvPos = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mvPos;
    gl_PointSize = clamp((7.0 + fract(aSeed * 8.9) * 11.0) * uPixelRatio / max(-mvPos.z, 1.5), 1.5, 9.0);
    vOpacity = 0.22 + 0.36 * fract(aSeed * 4.1);
  }
`;

export const SNOW_FRAGMENT = /* glsl */ `
  uniform vec3 uColor;
  varying float vOpacity;

  void main() {
    float d = length(gl_PointCoord - vec2(0.5));
    if (d > 0.5) discard;
    float g = smoothstep(0.5, 0.0, d);
    gl_FragColor = vec4(uColor * 0.85, g * g * vOpacity);
  }
`;
