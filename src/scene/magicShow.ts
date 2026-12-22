import * as THREE from 'three';
import { clamp, lerp } from '../utils/math';

// 12 crisp typographic ASCII glyphs for lush 3D character-cloud rendering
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
  attribute vec3 aBurstVel;
  attribute vec3 aColor;
  attribute float aSeed;
  attribute float aSizeMul;
  attribute float aGlyph;
  attribute float aBloomBoost;
  attribute float aDelay;

  uniform float uTime;
  uniform float uShowAlpha;
  uniform float uMorphOpen;
  uniform float uBuildTime;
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
      aTreePos.y,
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

    // Smooth bottom-to-top build-up reveal when forming the tree
    float buildReveal = smoothstep(aDelay - 0.12, aDelay + 0.25, uBuildTime);
    float reveal = mix(buildReveal, 1.0, openEase);

    float twinkle = 0.86 + 0.14 * sin(uTime * 3.8 + aSeed * 31.0);
    float sz = mix(18.0, 22.0, openEase) * aSizeMul;
    gl_PointSize = clamp((sz * uPixelRatio) / max(-mvPos.z, 1.2), 4.0, 32.0);

    // Depth cue keeps front characters vivid & back characters rich
    float depthShade = clamp(1.22 - (-mvPos.z - 4.2) * 0.12, 0.55, 1.15);
    vColor = aColor * depthShade * mix(1.0, 1.45 * twinkle, aBloomBoost);
    vAlpha = clamp(uShowAlpha * reveal, 0.0, 1.0);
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
const BASE_Y = -1.62;
const TREE_H = 3.25;
const TREE_R = 1.48;
const TIERS = 5;

const ORNAMENT_COLORS = [
  new THREE.Color('#f03842'),
  new THREE.Color('#ffcf4a'),
  new THREE.Color('#4a8eff'),
  new THREE.Color('#ff7ec0'),
  new THREE.Color('#ff9830'),
  new THREE.Color('#b062f0'),
];

const GIFT_SPECS: ReadonlyArray<{
  deg: number;
  dist: number;
  sx: number;
  sy: number;
  sz: number;
  yaw: number;
  box: string;
  ribbon: string;
}> = [
  { deg: 25, dist: 1.38, sx: 0.52, sy: 0.42, sz: 0.48, yaw: 0.35, box: '#9b64d8', ribbon: '#ffd04a' },
  { deg: 85, dist: 1.28, sx: 0.46, sy: 0.54, sz: 0.44, yaw: -0.25, box: '#38b464', ribbon: '#e83640' },
  { deg: 145, dist: 1.46, sx: 0.58, sy: 0.40, sz: 0.50, yaw: 0.62, box: '#e2343e', ribbon: '#ffd04a' },
  { deg: 210, dist: 1.35, sx: 0.48, sy: 0.38, sz: 0.46, yaw: 0.18, box: '#3c6ce8', ribbon: '#ff525c' },
  { deg: 275, dist: 1.42, sx: 0.52, sy: 0.46, sz: 0.50, yaw: -0.5, box: '#ee7c2c', ribbon: '#ffd04a' },
  { deg: 332, dist: 1.24, sx: 0.40, sy: 0.34, sz: 0.40, yaw: 0.32, box: '#d82e44', ribbon: '#ffd04a' },
];

function pineRadius(h: number): number {
  const frac = (h * TIERS) % 1;
  return TREE_R * (1 - h) * (0.62 + 0.38 * (1 - frac));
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
  private buildTime = 10;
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

    // 3. Radiant HDR 5-pointed gold star crowning the tree
    const starShape = new THREE.Shape();
    for (let i = 0; i < 10; i++) {
      const r = i % 2 === 0 ? 0.28 : 0.11;
      const a = (i * Math.PI) / 5 + Math.PI / 2;
      if (i === 0) starShape.moveTo(Math.cos(a) * r, Math.sin(a) * r);
      else starShape.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    starShape.closePath();
    this.crownMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(1.85, 1.58, 0.72),
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0,
    });
    this.crownStar = new THREE.Mesh(new THREE.ShapeGeometry(starShape), this.crownMat);
    this.crownStar.position.set(0, BASE_Y + TREE_H + 0.16, 0);
    this.group.add(this.crownStar);

    // 4. Glowing SDF Heart Sprites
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
   * Builds a dense, festive, classic 3D ASCII Christmas scene (~13,500 crisp GPU glyphs):
   * - Snowy-white ground disc
   * - Warm wooden trunk
   * - Lush vibrant-green 5-tier drooping pine body
   * - Bold crimson spiral garland ribbon (5.5 turns)
   * - Clustered 3D spherical multi-color baubles
   * - 6 colorful 3D wrapped gift boxes with gold/red ribbons around the base!
   */
  rebuildParticles(count: number, pixelRatio: number, primaryHex: string, _photoTints: THREE.Color[]): void {
    this.pixelRatio = pixelRatio;
    this.primaryColor.set(primaryHex);
    this.smokeMat.uniforms.uPixelRatio.value = pixelRatio;
    this.smokeMat.uniforms.uSmokeColor.value.copy(this.primaryColor);
    this.heartMat.uniforms.uPixelRatio.value = pixelRatio;

    if (this.particles) {
      this.particles.geometry.dispose();
      this.partMat?.dispose();
      this.group.remove(this.particles);
    }

    const scale = clamp(count / 3400, 0.65, 1.35);
    const groundN = Math.round(2800 * scale);
    const trunkN = 220;
    const bodyN = Math.round(6200 * scale);
    const garlandN = Math.round(1400 * scale);
    const baubleCount = 26;
    const ptsPerBauble = 24;
    const baubleN = baubleCount * ptsPerBauble;
    const ptsPerGift = Math.round(220 * scale);
    const giftN = GIFT_SPECS.length * ptsPerGift;
    const total = groundN + trunkN + bodyN + garlandN + baubleN + giftN;

    const home = new Float32Array(total * 3);
    const tree = new Float32Array(total * 3);
    const burst = new Float32Array(total * 3);
    const colors = new Float32Array(total * 3);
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

    // 1. Crisp snowy-white ground disc beneath the tree & gift boxes
    for (let i = 0; i < groundN; i++) {
      const rad = 2.25 * Math.sqrt(Math.random());
      const a = Math.random() * Math.PI * 2;
      const shade = 0.72 + Math.random() * 0.24;
      push(
        Math.cos(a) * rad,
        BASE_Y - 0.03,
        Math.sin(a) * rad,
        shade * 0.86,
        shade * 0.93,
        shade,
        i % 3 === 0 ? 0 : 1,
        0.78,
        0.0,
        rad * 0.14,
      );
    }

    // 2. Wooden trunk
    for (let i = 0; i < trunkN; i++) {
      const a = Math.random() * Math.PI * 2;
      const rad = 0.16 * (0.75 + Math.random() * 0.3);
      push(
        Math.cos(a) * rad,
        BASE_Y + Math.random() * 0.42,
        Math.sin(a) * rad,
        0.48,
        0.3,
        0.16,
        7,
        0.95,
        0.0,
        0.08,
      );
    }

    // 3. Dense, vibrant green 5-tier Christmas Tree foliage!
    for (let i = 0; i < bodyN; i++) {
      const h = Math.pow(Math.random(), 0.84);
      const a = Math.random() * Math.PI * 2;
      const shell = 1 - Math.pow(Math.random(), 3) * 0.72;
      const rad = pineRadius(h) * shell;
      const k = Math.random();
      // Rich vibrant emerald-pine green (never dark muddy black!)
      const r = (18 + 38 * k) / 255;
      const g = (118 + 122 * k) / 255;
      const b = (30 + 46 * k) / 255;
      const gIdx = 2 + Math.floor(k * 6); // - = + * x #
      push(
        Math.cos(a) * rad,
        BASE_Y + 0.18 + h * TREE_H,
        Math.sin(a) * rad,
        r,
        g,
        b,
        gIdx,
        0.92,
        0.0,
        0.12 + h * 0.65,
      );
    }

    // 4. Bold Crimson Red Spiral Garland Ribbon (5.5 clean turns around outer boughs!)
    for (let i = 0; i < garlandN; i++) {
      const h = 0.06 + (i / garlandN) * 0.86;
      const ang = h * 5.5 * Math.PI * 2;
      const rad = pineRadius(h) * 1.045;
      const jitterY = (Math.random() - 0.5) * 0.05;
      const bright = 0.92 + Math.random() * 0.18;
      push(
        Math.cos(ang) * rad,
        BASE_Y + 0.18 + h * TREE_H + jitterY,
        Math.sin(ang) * rad,
        0.95 * bright,
        0.18 * bright,
        0.22 * bright,
        i % 4 === 0 ? 10 : 5,
        1.12,
        0.9,
        0.62 + h * 0.35,
      );
    }

    // 5. Clustered 3D Spherical Colorful Baubles hanging around the tree!
    for (let b = 0; b < baubleCount; b++) {
      const h = 0.1 + (b / baubleCount) * 0.78;
      const a = (b * 2.39996) % (Math.PI * 2);
      const rad = pineRadius(h) * 1.05;
      const cx = Math.cos(a) * rad;
      const cy = BASE_Y + 0.18 + h * TREE_H;
      const cz = Math.sin(a) * rad;
      const col = ORNAMENT_COLORS[b % ORNAMENT_COLORS.length];
      for (let p = 0; p < ptsPerBauble; p++) {
        const u = Math.random() * Math.PI * 2;
        const v = Math.acos(2 * Math.random() - 1);
        const br = 0.085;
        push(
          cx + Math.sin(v) * Math.cos(u) * br,
          cy + Math.cos(v) * br,
          cz + Math.sin(v) * Math.sin(u) * br,
          col.r,
          col.g,
          col.b,
          p % 3 === 0 ? 11 : 9,
          1.05,
          0.95,
          0.8 + (b / baubleCount) * 0.25,
        );
      }
    }

    // 6. Six colorful 3D wrapped gift boxes with gold/red ribbons around the base!
    for (let gi = 0; gi < GIFT_SPECS.length; gi++) {
      const g = GIFT_SPECS[gi];
      const radA = (g.deg * Math.PI) / 180;
      const gcx = Math.cos(radA) * g.dist;
      const gcy = BASE_Y + g.sy * 0.5;
      const gcz = Math.sin(radA) * g.dist;
      const boxCol = new THREE.Color(g.box);
      const ribCol = new THREE.Color(g.ribbon);
      const cyaw = Math.cos(g.yaw);
      const syaw = Math.sin(g.yaw);

      for (let p = 0; p < ptsPerGift; p++) {
        const face = p % 6;
        let lx = (Math.random() - 0.5) * g.sx;
        let ly = (Math.random() - 0.5) * g.sy;
        let lz = (Math.random() - 0.5) * g.sz;
        if (face === 0) lx = g.sx * 0.5;
        else if (face === 1) lx = -g.sx * 0.5;
        else if (face === 2) ly = g.sy * 0.5;
        else if (face === 3) ly = -g.sy * 0.5;
        else if (face === 4) lz = g.sz * 0.5;
        else lz = -g.sz * 0.5;

        const isRibbon = Math.abs(lx) < g.sx * 0.14 || Math.abs(lz) < g.sz * 0.14;
        const c = isRibbon ? ribCol : boxCol;
        const rx = lx * cyaw + lz * syaw;
        const rz = -lx * syaw + lz * cyaw;
        push(
          gcx + rx,
          gcy + ly,
          gcz + rz,
          c.r,
          c.g,
          c.b,
          isRibbon ? 5 : 7,
          0.92,
          isRibbon ? 0.55 : 0.0,
          0.32 + gi * 0.08,
        );
      }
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
        uBuildTime: { value: this.buildTime },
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
    this.buildTime = 2.0;
  }

  triggerChristmasTree(): void {
    this.stage = 'tree';
    this.shockLife = 0.001;
    this.buildTime = 0.0;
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
    this.buildTime = Math.min(3.0, this.buildTime + dt * 1.25);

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

    const treeForm = this.showAlpha * (1 - this.morphOpen) * clamp((this.buildTime - 0.55) / 0.5, 0, 1);
    this.crownStar.visible = treeForm > 0.2;
    this.crownStar.rotation.z = this.elapsed * 0.7;
    this.crownStar.scale.setScalar(clamp((treeForm - 0.2) / 0.8, 0, 1));
    this.crownMat.opacity = clamp((treeForm - 0.2) / 0.8, 0, 1);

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
