import * as THREE from 'three';
import { clamp, lerp } from '../utils/math';

// 16-slot typographic glyph atlas:
// 0..8 = needle density ramp (.,:;=+x*%), 9..11 = trunk (#|=), 12..15 = ornaments & lights (✦@❄○)
const GLYPHS = ['.', ',', ':', ';', '=', '+', 'x', '*', '%', '#', '|', '=', '✦', '@', '❄', '●'];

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
    const isOrn = i >= 12;
    ctx.font = `${isOrn ? '700 44px' : '700 48px'} Consolas, "Courier New", monospace`;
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
  attribute vec3 aBurstVel;
  attribute vec3 aColor;
  attribute float aSeed;
  attribute float aSizeMul;
  attribute float aGlyph;
  attribute float aBloomBoost;

  uniform float uTime;
  uniform float uShowAlpha;
  uniform float uMorphOpen;
  uniform float uTreeSpin;
  uniform float uPixelRatio;
  uniform vec3 uFingers[5];
  uniform float uFingerPow[5];
  uniform vec2 uHandVel;

  varying vec3 vColor;
  varying float vAlpha;
  varying float vGlyph;

  void main() {
    float t = uTime * (0.85 + fract(aSeed * 4.3) * 0.6) + aSeed * 6.28318;
    vec3 burstPos = position + aBurstVel * (1.2 + uMorphOpen * 2.15) + vec3(
      sin(t + aSeed * 9.0) * 0.68,
      cos(t * 0.9 + aSeed * 7.0) * 0.56,
      sin(t * 1.1 - aSeed * 11.0) * 0.68
    ) * uMorphOpen;

    float cs = cos(uTreeSpin);
    float sn = sin(uTreeSpin);
    vec3 treePos = vec3(
      aTreePos.x * cs - aTreePos.z * sn,
      aTreePos.y + sin(uTime * 1.4 + aSeed * 12.0) * 0.012,
      aTreePos.x * sn + aTreePos.z * cs
    );

    float openEase = uMorphOpen * uMorphOpen * (3.0 - 2.0 * uMorphOpen);
    vec3 pos = mix(treePos, burstPos, openEase);

    // 5-Fingertip Continuous Force Field
    if (uShowAlpha > 0.05) {
      for (int i = 0; i < 5; i++) {
        if (uFingerPow[i] > 0.05) {
          vec3 toF = uFingers[i] - pos;
          float d = length(toF) + 0.001;
          float reach = exp(-d * 0.85) * uFingerPow[i];
          vec3 tangent = normalize(vec3(-toF.y, toF.x, toF.z * 0.35) + vec3(0.001));
          pos += tangent * (reach * 0.52) + vec3(uHandVel.x, uHandVel.y, 0.0) * (reach * 3.8);
        }
      }
    }

    vec4 mvPos = modelViewMatrix * vec4(pos, 1.0);
    gl_Position = projectionMatrix * mvPos;

    float twinkle = 0.84 + 0.16 * sin(uTime * 3.8 + aSeed * 31.0);
    float sz = mix(22.0, 25.0, openEase) * aSizeMul;
    gl_PointSize = clamp((sz * uPixelRatio) / max(-mvPos.z, 1.2), 5.0, 36.0);

    // Only lights, baubles & star garland cross HDR bloom threshold; pine needles stay crisp emerald!
    vColor = aColor * mix(1.0, 1.48 * twinkle, aBloomBoost);
    vAlpha = clamp(uShowAlpha, 0.0, 1.0);
    vGlyph = aGlyph;
  }
`;

const SHOW_FRAGMENT = /* glsl */ `
  uniform sampler2D uAtlas;
  uniform float uGlyphCount;
  varying vec3 vColor;
  varying float vAlpha;
  varying float vGlyph;

  void main() {
    if (vAlpha < 0.02) discard;
    float slot = floor(vGlyph + 0.5);
    vec2 uv = vec2((slot + gl_PointCoord.x) / uGlyphCount, 1.0 - gl_PointCoord.y);
    float mask = texture2D(uAtlas, uv).a;
    if (mask < 0.08) discard;
    gl_FragColor = vec4(vColor, mask * vAlpha);
  }
`;

const HEART_VERTEX = /* glsl */ `
  attribute float aSize;
  attribute float aAlpha;
  attribute vec3 aColor;
  uniform float uPixelRatio;
  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mvPos;
    gl_PointSize = clamp((aSize * uPixelRatio) / max(-mvPos.z, 1.0), 0.0, 96.0);
    vColor = aColor;
    vAlpha = aAlpha;
  }
`;

const HEART_FRAGMENT = /* glsl */ `
  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    if (vAlpha < 0.01) discard;
    vec2 p = (gl_PointCoord - vec2(0.5, 0.45)) * vec2(2.6, -2.6);
    p.x = abs(p.x);
    float a = p.x * p.x + pow(p.y - sqrt(max(p.x, 0.0001)) * 0.72, 2.0) - 0.55;
    float fill = smoothstep(0.14, -0.18, a);
    float rim = exp(-abs(a) * 11.0);
    float aura = exp(-max(a, 0.0) * 5.2) * 0.55;
    if (fill + aura < 0.02) discard;

    vec3 col = vColor * (0.85 * fill + 1.45 * rim + 0.7 * aura) + vec3(0.45, 0.35, 0.25) * rim;
    gl_FragColor = vec4(col, clamp(fill * 0.88 + rim * 0.9 + aura * 0.55, 0.0, 1.0) * vAlpha);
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
    vAlpha = sin(p * 3.14159265) * 0.22 * (1.0 - p * 0.35);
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

interface HeartParticle {
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  color: THREE.Color;
  size: number;
  age: number;
  life: number;
  swirlPhase: number;
}

export type ShowStage = 'book' | 'exploded' | 'tree';

const MAX_HEARTS = 64;

// 7-tier scalloped spruce geometry & emerald ramp inspired by zyb0618/gesture-christmas-tree (MIT)
const TIERS = 7;
const TREE_STOPS: ReadonlyArray<[number, [number, number, number]]> = [
  [0.0, [8, 28, 34]],
  [0.25, [12, 62, 54]],
  [0.5, [24, 118, 72]],
  [0.75, [68, 174, 96]],
  [1.0, [168, 228, 138]],
];
const BULB_PALETTE = [
  new THREE.Color('#ffc978'),
  new THREE.Color('#ff5454'),
  new THREE.Color('#58e898'),
  new THREE.Color('#ffd046'),
  new THREE.Color('#68a8ff'),
  new THREE.Color('#ff72b8'),
];

function sampleEmeraldRamp(t: number): THREE.Color {
  const clamped = clamp(t, 0, 1);
  for (let i = 0; i < TREE_STOPS.length - 1; i++) {
    const [t0, c0] = TREE_STOPS[i];
    const [t1, c1] = TREE_STOPS[i + 1];
    if (clamped <= t1) {
      const f = (clamped - t0) / Math.max(t1 - t0, 0.001);
      return new THREE.Color(
        lerp(c0[0], c1[0], f) / 255,
        lerp(c0[1], c1[1], f) / 255,
        lerp(c0[2], c1[2], f) / 255,
      );
    }
  }
  return new THREE.Color(0.65, 0.88, 0.54);
}

function spruceRadius(h: number, theta: number): { r: number; droop: number } {
  const tier = Math.min(TIERS - 1, Math.floor(h * TIERS));
  const pos = h * TIERS;
  const frac = 1 - (pos - Math.min(TIERS - 1, Math.floor(pos)));
  const envelope = Math.pow(1 - h, 0.88) * 1.48;
  const flare = 0.58 + 0.5 * Math.pow(frac, 1.7);
  const lobe =
    1 + (0.09 * Math.sin(theta * 8 + tier * 1.9) + 0.035 * Math.sin(theta * 19 + tier * 4.1)) * Math.pow(frac, 0.9);
  const droop = -0.09 * Math.pow(frac, 1.9) * (0.6 + 0.4 * Math.sin(theta * 8 + tier * 1.9));
  return { r: envelope * flare * lobe, droop };
}

export class MagicShow {
  readonly group = new THREE.Group();

  private readonly glyphAtlas = createGlyphAtlas();
  private particles: THREE.Points | null = null;
  private partMat: THREE.ShaderMaterial | null = null;

  private readonly smokePoints: THREE.Points;
  private readonly smokeMat: THREE.ShaderMaterial;
  private readonly shockRing: THREE.Mesh;
  private readonly shockMat: THREE.MeshBasicMaterial;
  private readonly crownStar: THREE.Mesh;
  private readonly crownMat: THREE.MeshBasicMaterial;
  private readonly floorRings: THREE.Group;
  private readonly floorMat: THREE.MeshBasicMaterial;

  private readonly heartPoints: THREE.Points;
  private readonly heartPosAttr: THREE.BufferAttribute;
  private readonly heartSizeAttr: THREE.BufferAttribute;
  private readonly heartAlphaAttr: THREE.BufferAttribute;
  private readonly heartColorAttr: THREE.BufferAttribute;
  private readonly heartMat: THREE.ShaderMaterial;
  private activeHearts: HeartParticle[] = [];

  private stage: ShowStage = 'book';
  private showAlpha = 0;
  private morphOpen = 1;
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
    // 1. Expanding volumetric golden smoke plumes
    const sCount = 26;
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

    // 3. Radiant HDR 5-pointed star crowning the 7-tier ASCII Spruce
    const starShape = new THREE.Shape();
    for (let i = 0; i < 10; i++) {
      const r = i % 2 === 0 ? 0.28 : 0.11;
      const a = (i * Math.PI) / 5 + Math.PI / 2;
      if (i === 0) starShape.moveTo(Math.cos(a) * r, Math.sin(a) * r);
      else starShape.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    starShape.closePath();
    this.crownMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(1.85, 1.6, 1.02),
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0,
    });
    this.crownStar = new THREE.Mesh(new THREE.ShapeGeometry(starShape), this.crownMat);
    this.crownStar.position.set(0, 2.02, 0);
    this.group.add(this.crownStar);

    // 4. Delicate twin golden floor rings beneath the brown trunk
    this.floorRings = new THREE.Group();
    this.floorMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(0xffd98a),
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    for (const [rIn, rOut] of [[1.15, 1.18], [1.52, 1.55]] as const) {
      const ring = new THREE.Mesh(new THREE.RingGeometry(rIn, rOut, 64), this.floorMat);
      ring.rotation.x = -Math.PI * 0.5;
      ring.position.set(0, -1.84, 0);
      this.floorRings.add(ring);
    }
    this.floorRings.visible = false;
    this.group.add(this.floorRings);

    // 5. Glowing SDF Heart Sprites
    this.heartPosAttr = new THREE.BufferAttribute(new Float32Array(MAX_HEARTS * 3), 3);
    this.heartSizeAttr = new THREE.BufferAttribute(new Float32Array(MAX_HEARTS), 1);
    this.heartAlphaAttr = new THREE.BufferAttribute(new Float32Array(MAX_HEARTS), 1);
    this.heartColorAttr = new THREE.BufferAttribute(new Float32Array(MAX_HEARTS * 3), 3);
    const hGeo = new THREE.BufferGeometry();
    hGeo.setAttribute('position', this.heartPosAttr);
    hGeo.setAttribute('aSize', this.heartSizeAttr);
    hGeo.setAttribute('aAlpha', this.heartAlphaAttr);
    hGeo.setAttribute('aColor', this.heartColorAttr);

    this.heartMat = new THREE.ShaderMaterial({
      vertexShader: HEART_VERTEX,
      fragmentShader: HEART_FRAGMENT,
      uniforms: { uPixelRatio: { value: 1 } },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.heartPoints = new THREE.Points(hGeo, this.heartMat);
    this.heartPoints.frustumCulled = false;
    this.group.add(this.heartPoints);
  }

  getStage(): ShowStage {
    return this.stage;
  }

  getShakeOffset(): { x: number; y: number } {
    if (this.shakeEnergy < 0.005) return { x: 0, y: 0 };
    return {
      x: (Math.random() - 0.5) * this.shakeEnergy * 0.28,
      y: (Math.random() - 0.5) * this.shakeEnergy * 0.22,
    };
  }

  /**
   * Builds a true 7-tier scalloped 3D ASCII Spruce Tree:
   * - Visible wooden trunk (#, |)
   * - 7 overlapping pine tiers shaded with real 3D directional lighting (.,:;=+x*%)
   * - Multi-color swagged festoon lights (✦, *) & festive baubles (@, ●)
   */
  rebuildParticles(count: number, pixelRatio: number, primaryHex: string, photoTints: THREE.Color[]): void {
    this.pixelRatio = pixelRatio;
    this.primaryColor.set(primaryHex);
    this.smokeMat.uniforms.uPixelRatio.value = pixelRatio;
    this.smokeMat.uniforms.uSmokeColor.value.copy(this.primaryColor);
    this.heartMat.uniforms.uPixelRatio.value = pixelRatio;
    this.floorMat.color.copy(this.primaryColor);

    if (this.particles) {
      this.particles.geometry.dispose();
      this.partMat?.dispose();
      this.group.remove(this.particles);
    }

    const trunkCount = 240;
    const festoonCount = 460;
    const baubleCount = 95;
    const needleCount = Math.max(count, 2600);
    const total = trunkCount + needleCount + festoonCount + baubleCount;

    const home = new Float32Array(total * 3);
    const tree = new Float32Array(total * 3);
    const burst = new Float32Array(total * 3);
    const colors = new Float32Array(total * 3);
    const seeds = new Float32Array(total);
    const sizeMuls = new Float32Array(total);
    const glyphs = new Float32Array(total);
    const bloomBoosts = new Float32Array(total);

    const keyLight = new THREE.Vector3(-0.55, 0.62, 0.56).normalize();
    let idx = 0;

    const pushGlyph = (
      tx: number,
      ty: number,
      tz: number,
      c: THREE.Color,
      glyphIdx: number,
      sizeMul: number,
      bloomBoost: number,
    ) => {
      home[idx * 3] = (Math.random() - 0.5) * 3.6;
      home[idx * 3 + 1] = (Math.random() - 0.5) * 2.4;
      home[idx * 3 + 2] = (Math.random() - 0.5) * 0.35;

      tree[idx * 3] = tx;
      tree[idx * 3 + 1] = ty;
      tree[idx * 3 + 2] = tz;

      const th = Math.random() * Math.PI * 2;
      const ph = Math.acos(2 * Math.random() - 1);
      const spd = 0.5 + Math.random() * 1.3;
      burst[idx * 3] = Math.sin(ph) * Math.cos(th) * spd;
      burst[idx * 3 + 1] = Math.cos(ph) * spd * 0.82;
      burst[idx * 3 + 2] = Math.sin(ph) * Math.sin(th) * spd;

      colors[idx * 3] = c.r;
      colors[idx * 3 + 1] = c.g;
      colors[idx * 3 + 2] = c.b;
      seeds[idx] = Math.random();
      sizeMuls[idx] = sizeMul;
      glyphs[idx] = glyphIdx;
      bloomBoosts[idx] = bloomBoost;
      idx++;
    };

    // 1. Visible warm wooden trunk underneath bottom pine skirt
    for (let i = 0; i < trunkCount; i++) {
      const t = i / trunkCount;
      const a = Math.random() * Math.PI * 2;
      const rad = 0.19 * (1.12 - t * 0.25);
      const x = Math.cos(a) * rad;
      const z = Math.sin(a) * rad;
      const y = -1.82 + t * 0.62;
      const shade = 0.45 + 0.55 * clamp(Math.cos(a + 0.9) * 0.5 + 0.5, 0, 1);
      const bark = new THREE.Color(0.42 * shade, 0.25 * shade, 0.14 * shade);
      pushGlyph(x, y, z, bark, i % 2 === 0 ? 9 : 10, 0.88, 0.0);
    }

    // 2. 7-tier scalloped emerald pine needles with real 3D directional lighting!
    for (let i = 0; i < needleCount; i++) {
      // Bias slightly toward wider lower tiers so density stays visually uniform
      const h = 1 - Math.sqrt(1 - (i + Math.random()) / needleCount);
      const theta = Math.random() * Math.PI * 2;
      const { r, droop } = spruceRadius(h, theta);
      const shell = 0.82 + Math.random() * 0.18;
      const x = Math.cos(theta) * r * shell;
      const z = Math.sin(theta) * r * shell;
      const y = -1.25 + h * 3.12 + droop;

      // Tilted upward bough surface normal for realistic pine shading
      const normal = new THREE.Vector3(Math.cos(theta) * 0.82, 0.57, Math.sin(theta) * 0.82).normalize();
      const ndl = clamp(normal.dot(keyLight) * 0.55 + 0.45, 0, 1);
      // Warm starlight glow near top tip + soft emerald ramp
      const light = clamp(ndl * 0.82 + h * 0.24, 0, 1);
      const col = sampleEmeraldRamp(light);
      if (h > 0.86) col.lerp(this.primaryColor, (h - 0.86) * 3.2);

      // Map lighting directly to ASCII needle density ramp: . , : ; = + x * %
      const glyphIdx = Math.min(8, Math.floor(light * 9));
      pushGlyph(x, y, z, col, glyphIdx, 0.85 + light * 0.2, 0.0);
    }

    // 3. Swagged multi-color festoon lights draped tier by tier!
    for (let i = 0; i < festoonCount; i++) {
      const tier = Math.floor((i / festoonCount) * TIERS);
      const u = ((i / festoonCount) * TIERS) % 1;
      const theta = u * Math.PI * 2;
      const swags = 5 + (TIERS - tier);
      const sag = Math.abs(Math.sin(theta * swags * 0.5)) * 0.14;
      const h = clamp((tier + 0.18) / TIERS, 0.03, 0.96);
      const { r, droop } = spruceRadius(h, theta);
      const rad = r * 1.03;
      const x = Math.cos(theta) * rad;
      const z = Math.sin(theta) * rad;
      const y = -1.25 + h * 3.12 + droop - sag;

      const c = BULB_PALETTE[(i + tier) % BULB_PALETTE.length];
      pushGlyph(x, y, z, c, i % 3 === 0 ? 12 : 7, 1.08, 1.0);
    }

    // 4. Festive glowing baubles (@, ●) + subtle photo-color accents
    const extras = photoTints.length > 0 ? photoTints : BULB_PALETTE;
    for (let i = 0; i < baubleCount; i++) {
      const tier = i % TIERS;
      const h = clamp((tier + 0.25 + Math.random() * 0.45) / TIERS, 0.06, 0.92);
      const theta = (i * 2.39996) % (Math.PI * 2);
      const { r, droop } = spruceRadius(h, theta);
      const x = Math.cos(theta) * r * 1.05;
      const z = Math.sin(theta) * r * 1.05;
      const y = -1.25 + h * 3.12 + droop;

      const c = i % 2 === 0 ? BULB_PALETTE[i % BULB_PALETTE.length] : extras[i % extras.length];
      pushGlyph(x, y, z, c, i % 2 === 0 ? 13 : 15, 1.32, 1.0);
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(home, 3));
    geo.setAttribute('aTreePos', new THREE.BufferAttribute(tree, 3));
    geo.setAttribute('aBurstVel', new THREE.BufferAttribute(burst, 3));
    geo.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
    geo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));
    geo.setAttribute('aSizeMul', new THREE.BufferAttribute(sizeMuls, 1));
    geo.setAttribute('aGlyph', new THREE.BufferAttribute(glyphs, 1));
    geo.setAttribute('aBloomBoost', new THREE.BufferAttribute(bloomBoosts, 1));

    this.partMat = new THREE.ShaderMaterial({
      vertexShader: SHOW_VERTEX,
      fragmentShader: SHOW_FRAGMENT,
      uniforms: {
        uAtlas: { value: this.glyphAtlas },
        uGlyphCount: { value: GLYPHS.length },
        uTime: { value: this.elapsed },
        uShowAlpha: { value: this.showAlpha },
        uMorphOpen: { value: this.morphOpen },
        uTreeSpin: { value: this.treeSpin },
        uPixelRatio: { value: this.pixelRatio },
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

  triggerExplosion(): void {
    this.stage = 'exploded';
    this.smokeLife = 0.001;
    this.shockLife = 0.001;
    this.shakeEnergy = 1.0;
  }

  triggerChristmasTree(): void {
    this.stage = 'tree';
    this.shockLife = 0.001;
  }

  returnToBook(): void {
    this.stage = 'book';
  }

  nudgeTreeSpin(delta: number): void {
    this.treeSpin += delta;
  }

  spawnHearts(origin: THREE.Vector3): void {
    const palette = [
      new THREE.Color(1.45, 0.52, 0.76),
      new THREE.Color(1.55, 1.15, 0.65),
      new THREE.Color(1.6, 0.72, 0.88),
    ];

    for (let i = 0; i < 18; i++) {
      if (this.activeHearts.length >= MAX_HEARTS) this.activeHearts.shift();
      const angle = (i / 18) * Math.PI * 2 + Math.random() * 0.35;
      const spd = 0.55 + Math.random() * 0.95;
      this.activeHearts.push({
        pos: origin.clone().add(
          new THREE.Vector3((Math.random() - 0.5) * 0.3, (Math.random() - 0.5) * 0.25, (Math.random() - 0.5) * 0.2),
        ),
        vel: new THREE.Vector3(Math.cos(angle) * spd, 0.75 + Math.random() * 1.1, (Math.random() - 0.5) * 0.6),
        color: palette[i % palette.length],
        size: 75 + Math.random() * 65,
        age: 0,
        life: 2.0 + Math.random() * 1.1,
        swirlPhase: Math.random() * Math.PI * 2,
      });
    }
  }

  update(
    dt: number,
    fingerPositions: THREE.Vector3[],
    fingerPowers: number[],
    handVelX: number,
    handVelY: number,
    handActive: boolean,
    analogOpenness: number,
  ): void {
    this.elapsed += dt;
    this.shakeEnergy *= 0.86;

    const targetShow = this.stage === 'book' ? 0 : 1;
    this.showAlpha = lerp(this.showAlpha, targetShow, clamp(dt * 3.6, 0, 1));

    const targetOpen =
      this.stage === 'book'
        ? 1
        : handActive
          ? clamp(analogOpenness, 0, 1)
          : this.stage === 'tree'
            ? 0
            : 1;
    this.morphOpen = lerp(this.morphOpen, targetOpen, clamp(dt * 5.2, 0, 1));
    this.treeSpin += dt * (0.22 + (1 - this.morphOpen) * 0.38);

    for (let i = 0; i < 5; i++) {
      if (fingerPositions[i]) this.fingerVecs[i].copy(fingerPositions[i]);
      this.fingerPows[i] = fingerPowers[i] ?? 0;
    }

    if (this.partMat) {
      const u = this.partMat.uniforms;
      u.uTime.value = this.elapsed;
      u.uShowAlpha.value = this.showAlpha;
      u.uMorphOpen.value = this.morphOpen;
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

    const treeForm = this.showAlpha * (1 - this.morphOpen);
    this.crownStar.visible = treeForm > 0.25;
    this.crownStar.rotation.z = this.elapsed * 0.7;
    this.crownStar.scale.setScalar(clamp((treeForm - 0.25) / 0.75, 0, 1));
    this.crownMat.opacity = clamp((treeForm - 0.25) / 0.75, 0, 1);

    this.floorRings.visible = treeForm > 0.2;
    this.floorMat.opacity = treeForm * 0.45;

    const posArr = this.heartPosAttr.array as Float32Array;
    const sizeArr = this.heartSizeAttr.array as Float32Array;
    const alphaArr = this.heartAlphaAttr.array as Float32Array;
    const colArr = this.heartColorAttr.array as Float32Array;

    for (let i = this.activeHearts.length - 1; i >= 0; i--) {
      const h = this.activeHearts[i];
      h.age += dt;
      if (h.age >= h.life) {
        this.activeHearts.splice(i, 1);
        continue;
      }
      h.vel.y += dt * 0.18;
      h.vel.x *= 0.985;
      h.pos.addScaledVector(h.vel, dt);
      h.pos.x += Math.sin(h.age * 3.5 + h.swirlPhase) * 0.008;
    }

    for (let i = 0; i < MAX_HEARTS; i++) {
      if (i < this.activeHearts.length) {
        const h = this.activeHearts[i];
        const p = h.age / h.life;
        const fade = p < 0.12 ? p / 0.12 : Math.pow(1 - (p - 0.12) / 0.88, 1.5);
        posArr[i * 3] = h.pos.x;
        posArr[i * 3 + 1] = h.pos.y;
        posArr[i * 3 + 2] = h.pos.z;
        sizeArr[i] = h.size * (0.8 + 0.35 * Math.sin(p * Math.PI));
        alphaArr[i] = fade;
        colArr[i * 3] = h.color.r;
        colArr[i * 3 + 1] = h.color.g;
        colArr[i * 3 + 2] = h.color.b;
      } else {
        alphaArr[i] = 0;
        sizeArr[i] = 0;
      }
    }
    this.heartPosAttr.needsUpdate = true;
    this.heartSizeAttr.needsUpdate = true;
    this.heartAlphaAttr.needsUpdate = true;
    this.heartColorAttr.needsUpdate = true;
  }
}
