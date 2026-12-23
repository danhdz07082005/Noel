import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { clamp, lerp } from '../utils/math';
import { LuxuryOrnaments } from './luxuryOrnaments';

const GLYPHS = ['.', ':', '-', '=', '+', '*', 'x', '#', '%', '@', '✦', '●'];

function createGlyphAtlas(): THREE.CanvasTexture {
  const cell = 64;
  const canvas = document.createElement('canvas');
  canvas.width = cell * GLYPHS.length;
  canvas.height = cell;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  GLYPHS.forEach((ch, i) => {
    ctx.font = `700 ${i >= 10 ? 46 : 50}px Consolas, "Courier New", monospace`;
    ctx.fillText(ch, (i + 0.5) * cell, cell * 0.52);
  });

  const tex = new THREE.CanvasTexture(canvas);
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

const SHOW_VERTEX = /* glsl */ `
  attribute vec3 aTreePos;
  attribute vec3 aHeartPos;
  attribute vec3 aBurstVel;
  attribute vec3 aColor;
  attribute vec3 aHeartColor;
  attribute float aSeed;
  attribute float aSizeMul;
  attribute float aGlyph;
  attribute float aBloomBoost;
  attribute float aDelay;

  uniform float uTime;
  uniform float uShowAlpha;
  uniform float uMorphOpen;
  uniform float uPhotoFocus;
  uniform float uHeartAmt;
  uniform float uAnticipate;
  uniform float uHandOpen;
  uniform float uBuildTime;
  uniform float uTreeSpin;
  uniform float uPixelRatio;
  uniform vec3 uAccent;
  uniform vec3 uFingers[5];
  uniform float uFingerPow[5];
  uniform vec2 uHandVel;

  varying vec3 vColor;
  varying float vAlpha;
  varying float vGlyph;
  varying float vOrbMix;
  varying float vSparkle;

  void main() {
    // 1. Three-Layer Depth Starfield strictly BEHIND photos (with natural dark pocket behind center photo!)
    float layerId = fract(aSeed * 3.17);
    float speedMul = mix(0.22, 0.55, layerId);
    float t = uTime * speedMul + aSeed * 6.28318;
    float zLayer = mix(-4.8, -1.2, layerId);
    vec3 burstPos = vec3(
      aBurstVel.x * 5.0 + sin(t + aSeed * 9.0) * 0.42,
      aBurstVel.y * 3.3 + cos(t * 0.85 + aSeed * 7.0) * 0.36,
      zLayer + sin(t * 0.7 - aSeed * 11.0) * 0.28
    );

    // 2. Lush 7-tier Deep Midnight-Evergreen Christmas Tree (unified right-handed +Y rotation)
    float cs = cos(uTreeSpin);
    float sn = sin(uTreeSpin);
    vec3 treePos = vec3(
      aTreePos.x * cs + aTreePos.z * sn,
      aTreePos.y,
      -aTreePos.x * sn + aTreePos.z * cs
    );

    float openEase = uMorphOpen * uMorphOpen * (3.0 - 2.0 * uMorphOpen);
    vec3 pos = mix(treePos, burstPos, openEase);

    // 3. Sculpted 3D Crystal Heart (realistic lub-dub heartbeat + gentle regal sway)
    float heartEase = uHeartAmt * uHeartAmt * (3.0 - 2.0 * uHeartAmt);
    float bt = mod(uTime * 1.15, 1.0);
    float lub = exp(-pow((bt - 0.14) * 14.0, 2.0)) * 0.06;
    float dub = exp(-pow((bt - 0.30) * 16.0, 2.0)) * 0.035;
    float beat = 1.0 + lub + dub;
    float hAngle = sin(uTime * 0.42) * 0.34;
    float hcs = cos(hAngle);
    float hsn = sin(hAngle);
    vec3 rotHeart = vec3(
      aHeartPos.x * hcs + aHeartPos.z * hsn,
      aHeartPos.y,
      -aHeartPos.x * hsn + aHeartPos.z * hcs
    );
    vec3 drift = vec3(
      sin(uTime * 1.1 + aSeed * 25.0),
      cos(uTime * 0.95 + aSeed * 19.0),
      sin(uTime * 0.8 + aSeed * 31.0)
    ) * (0.012 + step(0.90, aSeed) * 0.04);
    vec3 heartPos = rotHeart * beat + drift;
    pos = mix(pos, heartPos, heartEase);

    // Continuous hand magic: subtle analog breathing with palm openness + anticipation pull-in!
    float breath = 1.0 + (uHandOpen - 0.5) * 0.06 * (1.0 - uPhotoFocus);
    pos *= (1.0 - uAnticipate * 0.18) * breath;
    if (uShowAlpha > 0.05 && uPhotoFocus < 0.5) {
      pos.xy += uHandVel * (0.45 + fract(aSeed * 5.1) * 0.55) * (0.4 + openEase * 0.6);
    }

    vec4 mvPos = modelViewMatrix * vec4(pos, 1.0);
    gl_Position = projectionMatrix * mvPos;

    float buildReveal = smoothstep(aDelay - 0.12, aDelay + 0.25, uBuildTime);
    float reveal = mix(buildReveal, 1.0, max(openEase, heartEase));

    float twinkle = 0.78 + 0.22 * sin(uTime * 3.6 + aSeed * 37.0);
    float treeSz = 14.6 * aSizeMul;
    float starSz = mix(3.2, 8.8, step(0.90, aSeed)) * (0.62 + layerId * 0.5);
    // 3D Heart depth-aware particle sizing: closer front & rim particles larger & softer!
    float heartDepth = clamp((rotHeart.z + 1.1) / 2.2, 0.0, 1.0);
    // True 3D view-angle Fresnel along surface Z-normal (lights up upper cleft AND lobes evenly!)
    float heartRim = pow(1.0 - clamp(abs(rotHeart.z) / 0.88, 0.0, 1.0), 1.85);
    float heartSz = mix(10.5, 16.8, max(heartDepth, heartRim * 0.85)) * (0.85 + fract(aSeed * 7.3) * 0.35);
    float sz = mix(mix(treeSz, starSz, openEase), heartSz, heartEase);
    gl_PointSize = clamp((sz * uPixelRatio) / max(-mvPos.z, 1.2), 1.8, 23.0);

    // Deep Midnight Evergreen shading + Golden Starfield + 3D Depth/Fresnel Crystal Heart!
    float zDepth = clamp(1.08 - (-mvPos.z - 6.0) * 0.14, 0.48, 1.08);
    vec3 starCol = mix(uAccent, vec3(1.0, 0.95, 0.85), fract(aSeed * 13.7));
    vec3 treeOrStar = mix(aColor, starCol * twinkle, openEase);

    // 3D Heart Depth + True Fresnel Rim Shading (back deep ruby #6e0a26 -> front rose #ff4f81 -> rim #ffd8e4)
    vec3 hBack = vec3(0.42, 0.04, 0.15);
    vec3 hFront = vec3(0.98, 0.28, 0.48);
    vec3 hRim = vec3(1.0, 0.84, 0.90);
    vec3 heartVolCol = mix(hBack, hFront, heartDepth);
    heartVolCol = mix(heartVolCol, hRim, heartRim * 0.62);
    heartVolCol = mix(heartVolCol, aHeartColor, step(0.89, aSeed) * 0.8);

    vec3 baseCol = mix(treeOrStar, heartVolCol, heartEase);
    float bloomAmt = mix(mix(aBloomBoost, step(0.92, aSeed) * 0.38, openEase), heartRim * 0.32 + step(0.90, aSeed) * 0.38, heartEase);
    vColor = baseCol * zDepth * mix(1.0, 1.22 * twinkle, bloomAmt);

    // Clean darker visual pocket directly behind the center photo in EXPLODE/PHOTO (35% calmer background!)
    float centerDist = length(pos.xy * vec2(0.72, 0.58));
    float photoPocket = smoothstep(0.65, 2.05, centerDist);
    float starFade = mix(0.32, 0.14, uPhotoFocus) * mix(0.18, 1.0, photoPocket) * (0.30 + 0.70 * step(0.56, aSeed));
    float modeAlpha = mix(mix(0.94, starFade, openEase), mix(0.52, 0.84, max(heartDepth, heartRim)), heartEase);
    vAlpha = clamp(uShowAlpha * reveal * modeAlpha, 0.0, 1.0);
    vGlyph = aGlyph;
    vOrbMix = max(heartEase, openEase);
    vSparkle = step(0.89, aSeed);
  }
`;

const SHOW_FRAGMENT = /* glsl */ `
  uniform sampler2D uAtlas;
  uniform float uGlyphCount;
  varying vec3 vColor;
  varying float vAlpha;
  varying float vGlyph;
  varying float vOrbMix;
  varying float vSparkle;

  void main() {
    if (vAlpha < 0.015) discard;

    // Crisp ASCII glyph for Tree mode
    float slot = floor(vGlyph + 0.5);
    vec2 uv = vec2((slot + gl_PointCoord.x) / uGlyphCount, 1.0 - gl_PointCoord.y);
    float glyphMask = texture2D(uAtlas, uv).a;

    // Silky velvet radial bokeh orb (soft exp(-d^2 * 5.2) removes harsh sand grain!) + star glint
    vec2 p = gl_PointCoord - vec2(0.5);
    float d = length(p);
    float orbCore = exp(-d * d * 5.4);
    float orbHalo = exp(-d * d * 3.2) * 0.48;
    float starRays = (exp(-abs(p.x) * 24.0) * exp(-abs(p.y) * 5.0) + exp(-abs(p.y) * 24.0) * exp(-abs(p.x) * 5.0)) * 0.42 * vSparkle;
    float orbMask = clamp(orbCore + orbHalo + starRays, 0.0, 1.0) * smoothstep(0.5, 0.32, d);

    float mask = mix(glyphMask, orbMask, vOrbMix);
    if (mask < 0.03) discard;
    gl_FragColor = vec4(vColor, mask * vAlpha);
  }
`;

const SMOKE_VERTEX = /* glsl */ `
  attribute vec3 aDir;
  attribute float aSeed;
  uniform float uSmokeLife;
  uniform float uPixelRatio;
  varying float vAlpha;

  void main() {
    float p = clamp(uSmokeLife, 0.0, 1.0);
    vec3 pos = position + aDir * (p * 3.2);
    pos.y += p * 0.55;
    vec4 mvPos = modelViewMatrix * vec4(pos, 1.0);
    gl_Position = projectionMatrix * mvPos;
    gl_PointSize = clamp((140.0 + p * 210.0) * (0.7 + fract(aSeed * 5.0) * 0.6) * uPixelRatio / max(-mvPos.z, 1.8), 12.0, 190.0);
    vAlpha = sin(p * 3.14159265) * 0.2 * (1.0 - p * 0.35);
  }
`;

const SMOKE_FRAGMENT = /* glsl */ `
  uniform vec3 uSmokeColor;
  varying float vAlpha;

  void main() {
    if (vAlpha < 0.005) discard;
    float d = length(gl_PointCoord - vec2(0.5));
    if (d > 0.5) discard;
    float soft = smoothstep(0.5, 0.0, d);
    gl_FragColor = vec4(uSmokeColor, soft * soft * vAlpha);
  }
`;

const PHOTO_VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

// Real-time GPU Strictly-Positive Cubic B-Spline + Contrast-Adaptive Sharpening (CAS)
// Zero negative-weight artifacts on high-contrast real photos!
const PHOTO_FRAGMENT = /* glsl */ `
  uniform sampler2D uTex;
  uniform vec2 uTexel;
  uniform float uFlash;
  varying vec2 vUv;

  void main() {
    vec2 texSize = 1.0 / max(uTexel, vec2(0.0001));
    vec2 pos = vUv * texSize - 0.5;
    vec2 f = fract(pos);
    vec2 i = floor(pos);
    vec2 f2 = f * f;
    vec2 f3 = f2 * f;
    vec2 invF = 1.0 - f;

    // Strictly-positive Cubic B-Spline basis weights on [0, 1]
    vec2 w0 = (invF * invF * invF) / 6.0;
    vec2 w1 = (3.0 * f3 - 6.0 * f2 + 4.0) / 6.0;
    vec2 w2 = (-3.0 * f3 + 3.0 * f2 + 3.0 * f + 1.0) / 6.0;
    vec2 w3 = f3 / 6.0;

    vec2 s0 = w0 + w1;
    vec2 s1 = w2 + w3;
    vec2 f0 = w1 / s0;
    vec2 f1 = w3 / s1;

    vec2 t0 = (i - 0.5 + f0) * uTexel;
    vec2 t1 = (i + 1.5 + f1) * uTexel;

    vec3 smoothCol =
      (texture2D(uTex, vec2(t0.x, t0.y)).rgb * s0.x + texture2D(uTex, vec2(t1.x, t0.y)).rgb * s1.x) * s0.y +
      (texture2D(uTex, vec2(t0.x, t1.y)).rgb * s0.x + texture2D(uTex, vec2(t1.x, t1.y)).rgb * s1.x) * s1.y;

    vec3 n = texture2D(uTex, vUv + vec2(0.0, -uTexel.y)).rgb;
    vec3 s = texture2D(uTex, vUv + vec2(0.0,  uTexel.y)).rgb;
    vec3 e = texture2D(uTex, vUv + vec2( uTexel.x, 0.0)).rgb;
    vec3 w = texture2D(uTex, vUv + vec2(-uTexel.x, 0.0)).rgb;
    vec3 mn = min(smoothCol, min(min(n, s), min(e, w)));
    vec3 mx = max(smoothCol, max(max(n, s), max(e, w)));
    vec3 contrast = clamp(min(mn, 1.0 - mx) / max(mx, vec3(0.001)), 0.0, 1.0);
    vec3 weight = -0.18 * sqrt(contrast);
    vec3 sharp = clamp((smoothCol + (n + s + e + w) * weight) / (1.0 + 4.0 * weight), 0.0, 1.0);

    vec3 lit = mix(sharp * 0.90, vec3(1.0, 0.95, 0.84), uFlash * 0.28);
    gl_FragColor = vec4(lit, 1.0);
  }
`;

export type ShowStage = 'tree' | 'explode' | 'photo' | 'heart' | 'book';

const BASE_Y = -1.48;
const TREE_H = 3.08;
const TREE_R = 1.42;
const TIERS = 7;

function pineRadius(h: number, ang = 0): number {
  const frac = (h * TIERS) % 1;
  const tierIdx = Math.floor(h * TIERS);
  const boughs = 7 + (TIERS - tierIdx);
  // Smoothly taper scallop to 1.0 near the apex so the top tip sits dead-center under the star!
  const scallopAmp = 0.09 * clamp((0.92 - h) / 0.25, 0, 1);
  const scallop = 1 - scallopAmp + scallopAmp * Math.cos(ang * boughs + tierIdx * 1.1);
  return TREE_R * Math.pow(1 - h, 0.92) * (0.58 + 0.42 * (1 - frac)) * scallop;
}

function taubinHeart(x: number, y: number, z: number): number {
  const a = x * x + 2.25 * z * z + y * y - 1;
  return a * a * a - x * x * y * y * y - 0.1125 * z * z * y * y * y;
}

/**
 * Unified 4-State Seamless 3D Magic Show:
 * - TREE: 13,500-glyph 5-tier ASCII Emerald Tree + Crimson Garland + Baubles + 6 Gift Boxes + HDR Star
 * - EXPLODE: Swirling starfield + 1–5 Personal Photos orbiting smoothly in a 3D golden-framed ring
 * - PHOTO: Pulls the front-most orbiting photo right up close in crisp detail
 * - HEART: All 13,500 particles morph smoothly into a GIANT PULSING 3D HEART OF LIGHT!
 */
export class MagicShow {
  readonly group = new THREE.Group();

  private readonly glyphAtlas = createGlyphAtlas();
  private particles: THREE.Points | null = null;
  private partMat: THREE.ShaderMaterial | null = null;

  private readonly smokePoints: THREE.Points;
  private readonly smokeMat: THREE.ShaderMaterial;
  private readonly shockRing: THREE.Mesh;
  private readonly shockMat: THREE.MeshBasicMaterial;
  private readonly floorGlow: THREE.Mesh;
  private readonly ornaments = new LuxuryOrnaments();

  // 1–5 Orbiting Personal Photo Frames (bloom out in EXPLODE, zoom front-and-center in PHOTO!)
  private readonly photoGroup = new THREE.Group();
  private photoFrames: THREE.Group[] = [];
  private orbitAngle = 0;
  private targetOrbitAngle = 0;
  private selectedPhotoIdx = 0;

  private stage: ShowStage = 'tree';
  private showAlpha = 1;
  private morphOpen = 0;
  private photoFocus = 0;
  private heartAmt = 0;
  private anticipate = 0;
  private photoFlash = 0;
  private buildTime = 3.0;
  private treeSpin = 0;
  private smokeLife = 1;
  private shockLife = 1;
  private shakeEnergy = 0;
  private elapsed = 0;
  private pixelRatio = 1;
  private primaryColor = new THREE.Color(0xffd98a);
  private readonly fingerVecs: THREE.Vector3[] = Array.from({ length: 5 }, () => new THREE.Vector3());
  private readonly fingerPows: number[] = [0, 0, 0, 0, 0];

  constructor() {
    this.group.add(this.photoGroup);

    // 1. Volumetric golden smoke burst
    const sCount = 24;
    const sPos = new Float32Array(sCount * 3);
    const sDir = new Float32Array(sCount * 3);
    const sSeed = new Float32Array(sCount);
    for (let i = 0; i < sCount; i++) {
      const a = (i / sCount) * Math.PI * 2 + Math.random() * 0.4;
      const r = 0.45 + Math.random() * 0.85;
      sDir[i * 3] = Math.cos(a) * r;
      sDir[i * 3 + 1] = (Math.random() - 0.3) * 0.9;
      sDir[i * 3 + 2] = Math.sin(a) * r * 0.6;
      sSeed[i] = Math.random();
    }
    const sGeo = new THREE.BufferGeometry();
    sGeo.setAttribute('position', new THREE.BufferAttribute(sPos, 3));
    sGeo.setAttribute('aDir', new THREE.BufferAttribute(sDir, 3));
    sGeo.setAttribute('aSeed', new THREE.BufferAttribute(sSeed, 1));
    this.smokeMat = new THREE.ShaderMaterial({
      vertexShader: SMOKE_VERTEX,
      fragmentShader: SMOKE_FRAGMENT,
      uniforms: {
        uSmokeLife: { value: 1 },
        uPixelRatio: { value: 1 },
        uSmokeColor: { value: new THREE.Color(0xffd99c) },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.smokePoints = new THREE.Points(sGeo, this.smokeMat);
    this.smokePoints.frustumCulled = false;
    this.group.add(this.smokePoints);

    // 2. HDR Shockwave Ring
    this.shockMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(1.7, 1.45, 0.95),
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.shockRing = new THREE.Mesh(new THREE.RingGeometry(0.86, 1.0, 48), this.shockMat);
    this.shockRing.visible = false;
    this.group.add(this.shockRing);

    // 3. Soft warm radial studio stage glow beneath the snowy tree base
    const glowCanvas = document.createElement('canvas');
    glowCanvas.width = 256;
    glowCanvas.height = 256;
    const gCtx = glowCanvas.getContext('2d')!;
    const grad = gCtx.createRadialGradient(128, 128, 8, 128, 128, 128);
    grad.addColorStop(0, 'rgba(255, 224, 150, 0.26)');
    grad.addColorStop(0.45, 'rgba(40, 110, 72, 0.14)');
    grad.addColorStop(1, 'rgba(6, 7, 16, 0)');
    gCtx.fillStyle = grad;
    gCtx.fillRect(0, 0, 256, 256);
    const glowTex = new THREE.CanvasTexture(glowCanvas);
    const glowMat = new THREE.MeshBasicMaterial({
      map: glowTex,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.floorGlow = new THREE.Mesh(new THREE.PlaneGeometry(5.6, 5.6), glowMat);
    this.floorGlow.rotation.x = -Math.PI / 2;
    this.floorGlow.position.set(0, BASE_Y - 0.05, 0);
    this.group.add(this.floorGlow);

    // 4. Luxury 3D PBR Metallic Ornaments + Extruded Beveled 3D Gold Star
    this.group.add(this.ornaments.group);
  }

  getStage(): ShowStage {
    return this.stage;
  }

  setAccent(hex: string): void {
    this.primaryColor.set(hex);
    if (this.partMat) (this.partMat.uniforms.uAccent.value as THREE.Color).set(hex);
    this.smokeMat.uniforms.uSmokeColor.value.set(hex);
  }

  setStage(next: ShowStage): void {
    if (next === this.stage) return;
    if (next === 'explode') {
      this.smokeLife = 0.001;
      this.shockLife = 0.001;
      this.shakeEnergy = 0.6;
      this.anticipate = 1.0;
    } else if (next === 'tree') {
      this.buildTime = 0.25;
      this.anticipate = 0.7;
    } else if (next === 'heart') {
      this.shockLife = 0.001;
      this.anticipate = 1.0;
    }
    this.stage = next;
  }

  getShakeOffset(): { x: number; y: number } {
    if (this.shakeEnergy < 0.005) return { x: 0, y: 0 };
    return {
      x: (Math.random() - 0.5) * this.shakeEnergy * 0.22,
      y: (Math.random() - 0.5) * this.shakeEnergy * 0.16,
    };
  }

  setOrbitPhotos(textures: THREE.Texture[], borderHex: string): void {
    for (const grp of this.photoFrames) {
      grp.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.geometry.dispose();
          if (obj.material instanceof THREE.Material) obj.material.dispose();
        }
      });
      this.photoGroup.remove(grp);
    }
    this.photoFrames = [];

    const photoGeo = new THREE.PlaneGeometry(1.08, 1.35);
    // Ultra-sleek ~1.8% brushed satin-gold RoundedBox frame (zero HDR specular bloom glare!)
    const frameGeo = new RoundedBoxGeometry(1.116, 1.386, 0.022, 3, 0.01);
    const satinGold = new THREE.Color('#b89446').lerp(new THREE.Color(borderHex), 0.25);

    textures.forEach((tex) => {
      const holder = new THREE.Group();

      const borderMat = new THREE.MeshStandardMaterial({
        color: satinGold,
        metalness: 0.52,
        roughness: 0.50,
        envMapIntensity: 0.38,
        emissive: 0x000000,
        emissiveIntensity: 0,
      });
      const borderMesh = new THREE.Mesh(frameGeo.clone(), borderMat);
      holder.add(borderMesh);

      // Crisp photo face seated cleanly in front of the RoundedBox (z = +0.015, zero edge kink!)
      const imgObj = tex.image as { width?: number; height?: number } | undefined;
      const tw = imgObj?.width || 1024;
      const th = imgObj?.height || 1280;
      const photoMat = new THREE.ShaderMaterial({
        vertexShader: PHOTO_VERTEX,
        fragmentShader: PHOTO_FRAGMENT,
        uniforms: {
          uTex: { value: tex },
          uTexel: { value: new THREE.Vector2(1 / tw, 1 / th) },
          uFlash: { value: 0 },
        },
        side: THREE.FrontSide,
      });
      const photoMesh = new THREE.Mesh(photoGeo.clone(), photoMat);
      photoMesh.position.z = 0.015;
      photoMesh.name = 'photoFace';
      holder.add(photoMesh);

      holder.visible = false;
      holder.scale.setScalar(0.001);
      this.photoGroup.add(holder);
      this.photoFrames.push(holder);
    });

    photoGeo.dispose();
    frameGeo.dispose();
    this.selectedPhotoIdx = 0;
  }

  rebuildParticles(count: number, pixelRatio: number, primaryHex: string): void {
    this.pixelRatio = pixelRatio;
    this.primaryColor.set(primaryHex);
    this.smokeMat.uniforms.uPixelRatio.value = pixelRatio;
    this.smokeMat.uniforms.uSmokeColor.value.copy(this.primaryColor);

    if (this.particles) {
      this.particles.geometry.dispose();
      this.partMat?.dispose();
      this.group.remove(this.particles);
    }

    const scale = clamp(count / 3400, 0.65, 1.45);
    this.ornaments.rebuild(scale);

    const groundN = Math.round(4800 * scale);
    const trunkN = Math.round(900 * scale);
    const bodyN = Math.round(44000 * scale);
    const fairyLightN = Math.round(320 * scale);
    const garlandN = Math.round(2000 * scale);
    const total = groundN + trunkN + bodyN + fairyLightN + garlandN;

    const home = new Float32Array(total * 3);
    const tree = new Float32Array(total * 3);
    const heart = new Float32Array(total * 3);
    const burst = new Float32Array(total * 3);
    const colors = new Float32Array(total * 3);
    const heartColors = new Float32Array(total * 3);
    const seeds = new Float32Array(total);
    const sizeMuls = new Float32Array(total);
    const glyphs = new Float32Array(total);
    const bloomBoosts = new Float32Array(total);
    const delays = new Float32Array(total);

    let idx = 0;
    const push = (
      tx: number,
      ty: number,
      tz: number,
      r: number,
      g: number,
      b: number,
      glyphIdx: number,
      sizeMul: number,
      bloom: number,
      delay: number,
    ) => {
      home[idx * 3] = (Math.random() - 0.5) * 3.6;
      home[idx * 3 + 1] = (Math.random() - 0.5) * 2.4;
      home[idx * 3 + 2] = (Math.random() - 0.5) * 0.35;

      tree[idx * 3] = tx;
      tree[idx * 3 + 1] = ty;
      tree[idx * 3 + 2] = tz;

      // Unified Single-Equation Bisection-Projected Taubin 3D Crystal Heart!
      // (100% matching silhouette, zero double-outline, zero seam, razor-sharp 3D crystal surface)
      const uDir = Math.random() * 2 - 1;
      const phiDir = Math.random() * Math.PI * 2;
      const sinT = Math.sqrt(Math.max(0, 1 - uDir * uDir));
      const dx = sinT * Math.cos(phiDir);
      const dy = uDir;
      const dz = sinT * Math.sin(phiDir) * 0.66;

      // 8-step binary search for exact Taubin 3D Heart surface along ray (dx, dy, dz) from center (0, 0.14, 0)
      let lo = 0;
      let hi = 1.48;
      for (let it = 0; it < 9; it++) {
        const mid = (lo + hi) * 0.5;
        if (taubinHeart(dx * mid, dy * mid + 0.14, dz * mid) <= 0) lo = mid;
        else hi = mid;
      }
      const rSurf = lo;
      const layer = Math.random();
      const sc = 1.62;

      let hx = 0;
      let hy = 0;
      let hz = 0;
      let hr = 1.0;
      let hg = 0.22;
      let hb = 0.44;

      if (layer < 0.62) {
        // Layer 1 (62%): Silky sculpted 3D Crystal Heart Surface (deep rose-ruby to soft luminous pink, zero chalky white!)
        const r = rSurf * (0.982 + Math.random() * 0.022);
        hx = dx * r * sc;
        hy = (dy * r + 0.14) * sc + 0.05;
        hz = dz * r * sc;
        const rimGlow = clamp(1 - Math.abs(dz) * 1.85, 0, 1);
        const lobeLight = clamp((dy + 0.4) * 0.6, 0, 1);
        hr = 0.96;
        hg = 0.14 + rimGlow * 0.28 + lobeLight * 0.08;
        hb = 0.30 + rimGlow * 0.22 + lobeLight * 0.08;
      } else if (layer < 0.88) {
        // Layer 2 (26%): Deep velvety ruby-crimson interior core
        const r = rSurf * (0.20 + Math.pow(Math.random(), 0.72) * 0.76);
        hx = dx * r * sc;
        hy = (dy * r + 0.14) * sc + 0.05;
        hz = dz * r * sc;
        hr = 0.82;
        hg = 0.05 + (1 - r / Math.max(rSurf, 0.01)) * 0.10;
        hb = 0.18 + (1 - r / Math.max(rSurf, 0.01)) * 0.12;
      } else {
        // Layer 3 (12%): Delicate champagne-gold fairy sparkles floating gently around the heart contour
        const r = rSurf * (1.06 + Math.pow(Math.random(), 1.5) * 0.26);
        hx = dx * r * sc;
        hy = (dy * r + 0.14) * sc + 0.05;
        hz = dz * r * sc;
        hr = 1.0;
        hg = 0.82;
        hb = 0.50;
      }

      heart[idx * 3] = hx;
      heart[idx * 3 + 1] = hy;
      heart[idx * 3 + 2] = hz;
      heartColors[idx * 3] = hr;
      heartColors[idx * 3 + 1] = hg;
      heartColors[idx * 3 + 2] = hb;

      const th = Math.random() * Math.PI * 2;
      const ph = Math.acos(2 * Math.random() - 1);
      const spd = 0.5 + Math.random() * 1.3;
      burst[idx * 3] = Math.sin(ph) * Math.cos(th) * spd;
      burst[idx * 3 + 1] = Math.cos(ph) * spd * 0.82;
      burst[idx * 3 + 2] = Math.sin(ph) * Math.sin(th) * spd;

      colors[idx * 3] = r;
      colors[idx * 3 + 1] = g;
      colors[idx * 3 + 2] = b;
      seeds[idx] = Math.random();
      sizeMuls[idx] = sizeMul;
      glyphs[idx] = glyphIdx;
      bloomBoosts[idx] = bloom;
      delays[idx] = delay;
      idx++;
    };

    // 1. Snowy-white ground disc
    for (let i = 0; i < groundN; i++) {
      const rad = 2.25 * Math.sqrt(Math.random());
      const a = Math.random() * Math.PI * 2;
      const shade = 0.72 + Math.random() * 0.24;
      push(Math.cos(a) * rad, BASE_Y - 0.03, Math.sin(a) * rad, shade * 0.86, shade * 0.93, shade, i % 3 === 0 ? 0 : 1, 0.78, 0.0, rad * 0.14);
    }

    // 2. Wooden trunk
    for (let i = 0; i < trunkN; i++) {
      const a = Math.random() * Math.PI * 2;
      const rad = 0.16 * (0.75 + Math.random() * 0.3);
      push(Math.cos(a) * rad, BASE_Y + Math.random() * 0.42, Math.sin(a) * rad, 0.48, 0.3, 0.16, 7, 0.95, 0.0, 0.08);
    }

    // 3. Three-Layer Midnight Champagne Deep Evergreen Pine (core #072e1b -> mid #105641 -> tips #1f7a52, zero bloom!)
    for (let i = 0; i < bodyN; i++) {
      const h = Math.pow(Math.random(), 0.84);
      const a = Math.random() * Math.PI * 2;
      const shell = 1 - Math.pow(Math.random(), 4.2) * 0.58;
      const rad = pineRadius(h, a) * shell;
      const droop = -0.06 * shell * (1 - h);
      const k = Math.random();
      const snowTip = shell > 0.965 && ((h * TIERS) % 1) < 0.14 && k > 0.78;
      if (snowTip) {
        push(Math.cos(a) * rad, BASE_Y + 0.16 + h * TREE_H + droop, Math.sin(a) * rad, 0.76, 0.88, 0.95, 11, 0.8, 0.0, 0.12 + h * 0.65);
      } else {
        const tierShade = 0.62 + 0.38 * (1 - ((h * TIERS) % 1));
        const lit = (0.34 + shell * 0.66) * tierShade;
        const fullerGlyph = 5 + Math.floor(k * 5);
        push(
          Math.cos(a) * rad,
          BASE_Y + 0.16 + h * TREE_H + droop,
          Math.sin(a) * rad,
          ((7 + 16 * k) * lit) / 255,
          ((78 + 72 * k) * lit) / 255,
          ((38 + 44 * k) * lit) / 255,
          fullerGlyph,
          1.02,
          0.0,
          0.12 + h * 0.65,
        );
      }
    }

    // 3b. Delicate Warm Twinkling Fairy Light Pinpoints (tasteful, zero glare!)
    for (let i = 0; i < fairyLightN; i++) {
      const h = 0.06 + Math.pow(Math.random(), 0.88) * 0.88;
      const a = Math.random() * Math.PI * 2;
      const rad = pineRadius(h, a) * 1.02;
      push(
        Math.cos(a) * rad,
        BASE_Y + 0.18 + h * TREE_H,
        Math.sin(a) * rad,
        1.0,
        0.90,
        0.62,
        10,
        0.78,
        0.85,
        0.5 + h * 0.4,
      );
    }

    // 4. Slender Champagne-Gold & Crimson Spiral Ribbon Garland (refined, not blinding!)
    for (let i = 0; i < garlandN; i++) {
      const isGold = i % 2 === 0;
      const h = 0.06 + (i / garlandN) * 0.86;
      const ang = h * 5.2 * Math.PI * 2 + (isGold ? Math.PI : 0);
      const rad = pineRadius(h, ang) * 1.035;
      if (isGold) {
        push(Math.cos(ang) * rad, BASE_Y + 0.18 + h * TREE_H, Math.sin(ang) * rad, 0.96, 0.78, 0.32, 5, 0.85, 0.35, 0.62 + h * 0.35);
      } else {
        push(Math.cos(ang) * rad, BASE_Y + 0.18 + h * TREE_H, Math.sin(ang) * rad, 0.88, 0.16, 0.22, 5, 0.82, 0.25, 0.62 + h * 0.35);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(home, 3));
    geo.setAttribute('aTreePos', new THREE.BufferAttribute(tree, 3));
    geo.setAttribute('aHeartPos', new THREE.BufferAttribute(heart, 3));
    geo.setAttribute('aBurstVel', new THREE.BufferAttribute(burst, 3));
    geo.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
    geo.setAttribute('aHeartColor', new THREE.BufferAttribute(heartColors, 3));
    geo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));
    geo.setAttribute('aSizeMul', new THREE.BufferAttribute(sizeMuls, 1));
    geo.setAttribute('aGlyph', new THREE.BufferAttribute(glyphs, 1));
    geo.setAttribute('aBloomBoost', new THREE.BufferAttribute(bloomBoosts, 1));
    geo.setAttribute('aDelay', new THREE.BufferAttribute(delays, 1));

    this.partMat = new THREE.ShaderMaterial({
      vertexShader: SHOW_VERTEX,
      fragmentShader: SHOW_FRAGMENT,
      uniforms: {
        uAtlas: { value: this.glyphAtlas },
        uGlyphCount: { value: GLYPHS.length },
        uTime: { value: this.elapsed },
        uShowAlpha: { value: this.showAlpha },
        uMorphOpen: { value: this.morphOpen },
        uPhotoFocus: { value: this.photoFocus },
        uHeartAmt: { value: this.heartAmt },
        uAnticipate: { value: this.anticipate },
        uHandOpen: { value: 0.5 },
        uBuildTime: { value: this.buildTime },
        uTreeSpin: { value: this.treeSpin },
        uPixelRatio: { value: this.pixelRatio },
        uAccent: { value: this.primaryColor.clone() },
        uFingers: { value: this.fingerVecs },
        uFingerPow: { value: this.fingerPows },
        uHandVel: { value: new THREE.Vector2(0, 0) },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
    });

    this.particles = new THREE.Points(geo, this.partMat);
    this.particles.frustumCulled = false;
    this.group.add(this.particles);
  }

  stepPhoto(delta: number): number {
    const n = this.photoFrames.length;
    if (n === 0) return 0;
    this.selectedPhotoIdx = (this.selectedPhotoIdx + delta + n) % n;
    const step = (Math.PI * 2) / n;
    this.targetOrbitAngle -= delta * step;
    this.photoFlash = 1.0;
    return this.selectedPhotoIdx;
  }

  getSelectedPhotoIndex(): number {
    return this.selectedPhotoIdx;
  }

  getPhotoCount(): number {
    return this.photoFrames.length;
  }

  nudgeOrbit(delta: number): void {
    this.stepPhoto(delta > 0 ? 1 : -1);
    this.treeSpin += delta * 0.6;
  }

  update(
    dt: number,
    camera: THREE.PerspectiveCamera,
    fingerPositions: THREE.Vector3[],
    fingerPowers: number[],
    handNdcX: number,
    handVelX: number,
    handVelY: number,
    handActive: boolean,
    handOpenness = 0.5,
  ): void {
    this.elapsed += dt;
    this.shakeEnergy *= 0.86;
    this.buildTime = Math.min(3.0, this.buildTime + dt * 1.35);

    const targetShow = this.stage === 'book' ? 0 : 1;
    const targetOpen = this.stage === 'explode' || this.stage === 'photo' ? 1 : 0;
    const targetPhoto = this.stage === 'photo' ? 1 : 0;
    const targetHeart = this.stage === 'heart' ? 1 : 0;

    this.showAlpha = lerp(this.showAlpha, targetShow, clamp(dt * 4.5, 0, 1));
    this.morphOpen = lerp(this.morphOpen, targetOpen, clamp(dt * 4.2, 0, 1));
    this.photoFocus = lerp(this.photoFocus, targetPhoto, clamp(dt * 5.0, 0, 1));
    this.heartAmt = lerp(this.heartAmt, targetHeart, clamp(dt * 4.0, 0, 1));
    this.anticipate = lerp(this.anticipate, 0, clamp(dt * 6.5, 0, 1));
    this.photoFlash = lerp(this.photoFlash, 0, clamp(dt * 5.5, 0, 1));
    this.treeSpin += dt * (this.stage === 'tree' ? 0.42 : 0.15);

    // Smoothly spring-glide the selected photo right to center-front (never snaps back!)
    if (this.stage === 'explode') {
      const fineOffset = handActive ? handNdcX * 0.22 : 0;
      this.orbitAngle = lerp(this.orbitAngle, this.targetOrbitAngle + fineOffset, clamp(dt * 5.2, 0, 1));
    }

    for (let i = 0; i < 5; i++) {
      if (fingerPositions[i]) this.fingerVecs[i].copy(fingerPositions[i]);
      this.fingerPows[i] = fingerPowers[i] ?? 0;
    }

    if (this.partMat) {
      const u = this.partMat.uniforms;
      u.uTime.value = this.elapsed;
      u.uShowAlpha.value = this.showAlpha;
      u.uMorphOpen.value = this.morphOpen;
      u.uPhotoFocus.value = this.photoFocus;
      u.uHeartAmt.value = this.heartAmt;
      u.uAnticipate.value = this.anticipate;
      u.uHandOpen.value = lerp(u.uHandOpen.value as number, handActive ? handOpenness : 0.5, clamp(dt * 6, 0, 1));
      u.uBuildTime.value = this.buildTime;
      u.uTreeSpin.value = this.treeSpin;
      u.uHandVel.value.set(handVelX, handVelY);
    }

    if (this.smokeLife < 1) {
      this.smokeLife = Math.min(1, this.smokeLife + dt * 0.72);
      this.smokeMat.uniforms.uSmokeLife.value = this.smokeLife;
    }

    if (this.shockLife < 1) {
      this.shockLife = Math.min(1, this.shockLife + dt * 1.85);
      this.shockRing.visible = true;
      this.shockRing.scale.setScalar(0.4 + this.shockLife * 6.2);
      this.shockMat.opacity = Math.pow(1 - this.shockLife, 1.8) * 0.9;
    } else {
      this.shockRing.visible = false;
    }

    // Soft stage floor glow visible on TREE stage
    const treeGlowAmt = this.showAlpha * (1 - this.morphOpen) * (1 - this.heartAmt);
    this.floorGlow.visible = treeGlowAmt > 0.05;
    (this.floorGlow.material as THREE.MeshBasicMaterial).opacity = treeGlowAmt;

    // Update Luxury 3D PBR Metallic Ornaments + Extruded Beveled 3D Gold Star!
    this.ornaments.update(
      this.elapsed,
      this.showAlpha,
      this.morphOpen,
      this.heartAmt,
      this.treeSpin,
      this.buildTime,
    );

    // Animate 1–5 Personal Photos with crisp scale hierarchy (TREE -> EXPLODE 0.88x -> PHOTO 1.48x!)
    const n = this.photoFrames.length;
    if (n > 0) {
      for (let i = 0; i < n; i++) {
        const face = this.photoFrames[i].getObjectByName('photoFace') as THREE.Mesh | undefined;
        if (face && face.material instanceof THREE.ShaderMaterial) {
          face.material.uniforms.uFlash.value = i === this.selectedPhotoIdx ? this.photoFlash : 0;
        }
      }

      if (this.stage === 'tree') {
        const tcs = Math.cos(this.treeSpin);
        const tsn = Math.sin(this.treeSpin);
        for (let i = 0; i < n; i++) {
          const frame = this.photoFrames[i];
          frame.visible = true;
          const h = 0.22 + ((i + 0.5) / n) * 0.54;
          const baseAng = (i / n) * Math.PI * 2 + 0.5;
          // Push well outside foliage (+0.54) so ALL 3–5 photos stand clear of pine needles & baubles!
          const rad = pineRadius(h, baseAng) + 0.54;
          const bx = Math.cos(baseAng) * rad;
          const bz = Math.sin(baseAng) * rad;
          const tx = bx * tcs + bz * tsn;
          const tz = -bx * tsn + bz * tcs;
          const ty = BASE_Y + 0.18 + h * TREE_H + Math.sin(this.elapsed * 1.4 + i) * 0.04;
          frame.position.lerp(new THREE.Vector3(tx, ty, tz), clamp(dt * 6, 0, 1));
          frame.lookAt(camera.position);
          // Smoothly tuck photos when orbiting behind the tree (tz < -0.1) so they never ghost through needles!
          const frontScale = tz < -0.1 ? 0.001 : 0.48;
          frame.scale.lerp(new THREE.Vector3(frontScale, frontScale, frontScale), clamp(dt * 7, 0, 1));
          frame.visible = frame.scale.x > 0.04;
        }
      } else if (this.stage === 'explode') {
        const step = (Math.PI * 2) / n;
        for (let i = 0; i < n; i++) {
          const frame = this.photoFrames[i];
          frame.visible = true;
          const a = this.orbitAngle + i * step;
          const isFront = i === this.selectedPhotoIdx;
          const x = Math.sin(a) * 2.45;
          const z = isFront ? 2.15 : Math.cos(a) * 1.65 - 0.55;
          const y = 0.12 + Math.sin(this.elapsed * 1.2 + i) * 0.16;
          frame.position.lerp(new THREE.Vector3(x, y, z), clamp(dt * 6.5, 0, 1));
          frame.lookAt(camera.position);
          const s = isFront ? 0.88 : 0.52;
          frame.scale.lerp(new THREE.Vector3(s, s, s), clamp(dt * 6.5, 0, 1));
        }
      } else if (this.stage === 'photo') {
        for (let i = 0; i < n; i++) {
          const frame = this.photoFrames[i];
          if (i === this.selectedPhotoIdx) {
            frame.visible = true;
            // 1.36x closeup leaves clean breathing room around top-right PiP & bottom pill!
            frame.position.lerp(new THREE.Vector3(0, 0.13, 2.55), clamp(dt * 7, 0, 1));
            frame.scale.lerp(new THREE.Vector3(1.36, 1.36, 1.36), clamp(dt * 7, 0, 1));
            frame.lookAt(camera.position);
          } else {
            frame.scale.lerp(new THREE.Vector3(0.001, 0.001, 0.001), clamp(dt * 8, 0, 1));
            if (frame.scale.x < 0.03) frame.visible = false;
          }
        }
      } else {
        for (let i = 0; i < n; i++) {
          const frame = this.photoFrames[i];
          frame.scale.lerp(new THREE.Vector3(0.001, 0.001, 0.001), clamp(dt * 9, 0, 1));
          if (frame.scale.x < 0.03) frame.visible = false;
        }
      }
    }
  }
}
