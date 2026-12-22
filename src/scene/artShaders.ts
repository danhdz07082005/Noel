export const POLAROID_VERTEX = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vNormal;
  void main() {
    vUv = uv;
    vNormal = normalize(normalMatrix * normal);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

/**
 * Museum-grade Polaroid shader supporting:
 * 0 = XDoG Hand-Drawn Sketch + 2-Phase Organic Reveal (contours emerge first -> watercolor bleeds from center)
 * 1 = Bayer 4x4 Ordered Dithering Pixel Art
 * 2 = Pre-baked Color ASCII Texture
 */
export const POLAROID_FRAGMENT = /* glsl */ `
  uniform sampler2D uTex;
  uniform sampler2D uAsciiTex;
  uniform vec2 uTexel;
  uniform int uStyle;
  uniform float uStroke;
  uniform float uDrawProgress;
  uniform float uTime;
  uniform float uFocus;
  uniform float uGrabGlow;
  uniform vec3 uPrimary;
  uniform vec3 uSecondary;
  uniform vec3 uPaper;
  uniform vec3 uPolaroid;
  uniform vec2 uBrushUv;
  uniform float uBrushGlow;

  varying vec2 vUv;
  varying vec3 vNormal;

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

  // Smooth 4x4 Bayer matrix threshold in [0..1]
  float bayer4(vec2 cell) {
    vec2 m = mod(cell, 4.0);
    int x = int(m.x);
    int y = int(m.y);
    int idx = y * 4 + x;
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

  // Extended Difference of Gaussians (XDoG) + 2-phase organic artist reveal
  vec3 renderXDoGSketch(vec2 uv) {
    vec3 orig = texture2D(uTex, uv).rgb;
    float c0 = luma(orig);

    // Narrow Gaussian (sigma ~ 1.0)
    vec2 t1 = uTexel * 1.1;
    float g1 = c0 * 0.36
      + (luma(texture2D(uTex, uv + vec2( t1.x, 0.0)).rgb)
       + luma(texture2D(uTex, uv + vec2(-t1.x, 0.0)).rgb)
       + luma(texture2D(uTex, uv + vec2(0.0,  t1.y)).rgb)
       + luma(texture2D(uTex, uv + vec2(0.0, -t1.y)).rgb)) * 0.16;

    // Wide Gaussian (sigma ~ 2.4)
    vec2 t2 = uTexel * 2.55;
    float g2 = c0 * 0.20
      + (luma(texture2D(uTex, uv + vec2( t2.x,  t2.y)).rgb)
       + luma(texture2D(uTex, uv + vec2(-t2.x,  t2.y)).rgb)
       + luma(texture2D(uTex, uv + vec2( t2.x, -t2.y)).rgb)
       + luma(texture2D(uTex, uv + vec2(-t2.x, -t2.y)).rgb)) * 0.12
      + (luma(texture2D(uTex, uv + vec2( t2.x, 0.0)).rgb)
       + luma(texture2D(uTex, uv + vec2(-t2.x, 0.0)).rgb)
       + luma(texture2D(uTex, uv + vec2(0.0,  t2.y)).rgb)
       + luma(texture2D(uTex, uv + vec2(0.0, -t2.y)).rgb)) * 0.08;

    // XDoG response: smooth artistic ink without jagged Sobel artifacts
    float dog = (g1 - 0.98 * g2) * (10.5 * uStroke);
    float ink = clamp(1.0 - (0.5 + 0.5 * tanh(dog + 0.14)), 0.0, 1.0);
    float contour = smoothstep(0.28, 0.84, ink);

    // Subtle cream art-paper fiber + gentle shadow pencil texture
    float grain = (vnoise(uv * vec2(170.0, 210.0)) - 0.5) * 0.055;
    vec3 warmPaper = uPolaroid * (0.94 + grain);
    vec3 inkColor = mix(vec3(0.14, 0.11, 0.16), uSecondary * 0.42, 0.32);

    // Phase 1 (0 -> 0.56): Strongest facial contours emerge first organically
    float organic = fbm(uv * 5.2 + vec2(1.7, 2.3));
    float p1 = clamp(uDrawProgress / 0.56, 0.0, 1.0);
    float contourPriority = clamp(contour * 0.72 + (1.0 - organic) * 0.28, 0.0, 1.0);
    float sketchDrawn = smoothstep(1.04 - p1 * 1.18, 0.88 - p1 * 1.18, 1.0 - contourPriority);
    float penSpark = exp(-pow((contourPriority - (1.0 - p1)) * 12.0, 2.0)) * contour * step(p1, 0.96) * step(0.04, p1);

    // Phase 2 (0.52 -> 1.0): Warm watercolor wash bleeds from portrait center outward
    float p2 = clamp((uDrawProgress - 0.48) / 0.52, 0.0, 1.0);
    float distCenter = length((uv - vec2(0.5, 0.46)) * vec2(1.0, 1.15));
    float bleedEdge = distCenter + (organic - 0.5) * 0.34;
    float washMask = smoothstep(p2 * 1.12 + 0.08, p2 * 1.12 - 0.14, bleedEdge);

    // Soft warm watercolor palette keeping faces crystal clear
    vec3 painterlyOrig = mix(vec3(c0), orig, 0.88) * (0.97 + grain);
    vec3 sketched = mix(warmPaper, inkColor, contour * sketchDrawn * 0.86);
    vec3 painted = mix(painterlyOrig, inkColor, contour * 0.42);
    vec3 result = mix(sketched, painted, washMask * 0.92);

    // Golden sparkle right on the active pencil/brush edge while drawing
    result += uPrimary * penSpark * 0.85;
    return result;
  }

  // Ordered Bayer 4x4 Dithered Pixel Art with warm Noel color grading
  vec3 renderBayerPixel(vec2 uv) {
    float cols = mix(92.0, 52.0, clamp((uStroke - 0.4) / 1.2, 0.0, 1.0));
    vec2 grid = vec2(cols, floor(cols * 1.22));
    vec2 cell = floor(uv * grid);
    vec2 snapped = (cell + 0.5) / grid;
    vec2 f = fract(uv * grid);

    vec3 col = texture2D(uTex, snapped).rgb;
    float dither = (bayer4(cell) - 0.5) * (0.14 * uStroke);
    float levels = 7.0;
    vec3 quant = floor(clamp(col + dither, 0.0, 1.0) * levels + 0.5) / levels;
    // Warm candlelight lift
    quant = mix(quant, quant * vec3(1.05, 1.01, 0.94), 0.35);

    float bevel = smoothstep(0.0, 0.09, f.x) * smoothstep(0.0, 0.09, f.y)
                * smoothstep(0.0, 0.09, 1.0 - f.x) * smoothstep(0.0, 0.09, 1.0 - f.y);
    quant *= mix(0.88, 1.04, bevel);

    float organic = fbm(snapped * 4.5);
    float distCenter = length(snapped - vec2(0.5, 0.48)) + (organic - 0.5) * 0.25;
    float reveal = smoothstep(uDrawProgress * 1.2 + 0.08, uDrawProgress * 1.2 - 0.12, distCenter);
    return mix(uPaper, quant, reveal);
  }

  // Pre-baked Color ASCII with organic reveal
  vec3 renderAscii(vec2 uv) {
    vec3 asciiCol = texture2D(uAsciiTex, uv).rgb;
    float organic = fbm(uv * 5.0);
    float distCenter = length(uv - vec2(0.5, 0.48)) + (organic - 0.5) * 0.26;
    float reveal = smoothstep(uDrawProgress * 1.22 + 0.06, uDrawProgress * 1.22 - 0.12, distCenter);
    float scanGlow = exp(-pow((distCenter - uDrawProgress * 1.15) * 14.0, 2.0)) * step(uDrawProgress, 0.96);
    return mix(uPaper, asciiCol, reveal) + uPrimary * scanGlow * 0.45;
  }

  void main() {
    // Classic Polaroid mat margins (wider bottom chin)
    vec2 padMin = vec2(0.058, 0.148);
    vec2 padMax = vec2(0.942, 0.942);
    bool insidePhoto = vUv.x >= padMin.x && vUv.x <= padMax.x && vUv.y >= padMin.y && vUv.y <= padMax.y;

    // Gentle directional warm light from upper-left so cards feel physical in 3D
    vec3 lightDir = normalize(vec3(-0.35, 0.55, 0.9));
    float diffuse = 0.84 + 0.16 * max(dot(vNormal, lightDir), 0.0);

    vec3 color;
    if (insidePhoto) {
      vec2 pUv = (vUv - padMin) / (padMax - padMin);
      if (uStyle == 1) color = renderBayerPixel(pUv);
      else if (uStyle == 2) color = renderAscii(pUv);
      else color = renderXDoGSketch(pUv);

      // Subtle inner mat shadow around photo window
      vec2 innerEdge = min(pUv, 1.0 - pUv);
      float insetShadow = smoothstep(0.0, 0.025, min(innerEdge.x, innerEdge.y));
      color *= mix(0.76, 1.0, insetShadow);

      // Interactive firefly light kiss directly on the artwork surface
      float bDist = length((pUv - uBrushUv) * vec2(1.0, 1.22));
      color += uPrimary * exp(-bDist * bDist * 13.0) * uBrushGlow * 0.26;
    } else {
      // Warm textured cream Polaroid paper
      float paperGrain = (vnoise(vUv * vec2(140.0, 175.0)) - 0.5) * 0.04;
      color = uPolaroid * (0.94 + paperGrain);
      // Subtle paper edge vignette
      vec2 outer = min(vUv, 1.0 - vUv);
      float edgeShade = smoothstep(0.0, 0.028, min(outer.x, outer.y));
      color *= mix(0.84, 1.0, edgeShade);
    }

    // Highlight rim ONLY on active/grabbed card (clean hierarchy, never noisy)
    vec2 rim = min(vUv, 1.0 - vUv);
    float borderLine = 1.0 - smoothstep(0.004, 0.011, min(rim.x, rim.y));
    color = mix(color, uPrimary * 1.25, borderLine * (uFocus * 0.45 + uGrabGlow * 0.55));

    // Visual hierarchy: focused card bright & crisp, side cards softly dimmed into winter atmosphere
    color *= diffuse * mix(0.56, 1.02, uFocus);

    // Rounded Polaroid corners
    vec2 corner = max(abs(vUv - 0.5) - vec2(0.478, 0.478), 0.0);
    float alpha = 1.0 - smoothstep(0.016, 0.023, length(corner));
    if (alpha < 0.02) discard;

    gl_FragColor = vec4(color, alpha * mix(0.86, 1.0, uFocus));
  }
`;

export const BOKEH_VERTEX = /* glsl */ `
  attribute float aSeed;
  uniform float uTime;
  uniform float uPixelRatio;
  varying float vSeed;
  varying float vAlpha;

  void main() {
    vec3 p = position;
    p.x += sin(uTime * 0.14 + aSeed * 19.0) * 0.45;
    p.y += cos(uTime * 0.11 + aSeed * 13.0) * 0.35;
    vec4 mvPos = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mvPos;
    float baseSize = 48.0 + fract(aSeed * 7.3) * 85.0;
    gl_PointSize = clamp(baseSize * uPixelRatio / max(-mvPos.z, 2.0), 8.0, 74.0);
    vSeed = aSeed;
    vAlpha = 0.06 + 0.08 * (0.5 + 0.5 * sin(uTime * 0.7 + aSeed * 25.0));
  }
`;

export const BOKEH_FRAGMENT = /* glsl */ `
  uniform vec3 uWarm;
  uniform vec3 uCool;
  varying float vSeed;
  varying float vAlpha;

  void main() {
    float d = length(gl_PointCoord - vec2(0.5));
    if (d > 0.5) discard;
    // Soft out-of-focus lens bokeh ring + creamy center
    float disc = smoothstep(0.5, 0.34, d);
    float rim = smoothstep(0.32, 0.42, d) * smoothstep(0.5, 0.41, d) * 0.45;
    vec3 col = mix(uWarm, uCool, step(0.68, fract(vSeed * 11.7)));
    gl_FragColor = vec4(col, (disc * 0.75 + rim) * vAlpha);
  }
`;

export const SNOW_VERTEX = /* glsl */ `
  attribute float aSeed;
  uniform float uTime;
  uniform float uPixelRatio;
  uniform float uBurst;
  uniform vec2 uWind;
  varying float vOpacity;

  void main() {
    vec3 p = position;
    float speed = 0.20 + fract(aSeed * 5.7) * 0.28 + uBurst * 1.1;
    p.y = mod(p.y - uTime * speed + 5.5, 11.0) - 5.5;
    // Graceful figure-eight flutter + reactive breeze from hand movement
    float phase = uTime * (0.7 + fract(aSeed * 3.1) * 0.5) + aSeed * 24.0;
    p.x += sin(phase) * 0.26 + uWind.x * (0.5 + fract(aSeed * 6.3) * 1.1);
    p.y += uWind.y * 0.28;
    p.z += sin(phase * 2.0) * 0.14;

    vec4 mvPos = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mvPos;
    gl_PointSize = clamp((8.0 + fract(aSeed * 9.1) * 12.0) * uPixelRatio / max(-mvPos.z, 1.5), 1.5, 9.5);
    vOpacity = (0.22 + 0.38 * fract(aSeed * 4.3)) * (1.0 + uBurst * 0.5);
  }
`;

export const SNOW_FRAGMENT = /* glsl */ `
  uniform vec3 uColor;
  varying float vOpacity;

  void main() {
    float d = length(gl_PointCoord - vec2(0.5));
    if (d > 0.5) discard;
    float g = smoothstep(0.5, 0.0, d);
    gl_FragColor = vec4(uColor, g * g * vOpacity);
  }
`;

export const BULB_VERTEX = /* glsl */ `
  attribute float aPhase;
  uniform float uTime;
  uniform float uPixelRatio;
  varying float vGlow;

  void main() {
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mvPos;
    float twinkle = 0.78 + 0.22 * sin(uTime * 2.2 + aPhase * 18.0);
    gl_PointSize = clamp(32.0 * twinkle * uPixelRatio / max(-mvPos.z, 1.5), 8.0, 36.0);
    vGlow = twinkle;
  }
`;

export const BULB_FRAGMENT = /* glsl */ `
  uniform vec3 uColor;
  varying float vGlow;

  void main() {
    float d = length(gl_PointCoord - vec2(0.5));
    if (d > 0.5) discard;
    float core = exp(-d * d * 28.0);
    float halo = smoothstep(0.5, 0.0, d) * 0.55;
    gl_FragColor = vec4(uColor * (1.5 * core + halo), (core + halo * 0.75) * vGlow);
  }
`;
