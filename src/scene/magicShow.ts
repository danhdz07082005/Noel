import * as THREE from 'three';
import { clamp, lerp } from '../utils/math';

const SHOW_VERTEX = /* glsl */ `
  attribute vec3 aTreePos;
  attribute vec3 aBurstVel;
  attribute vec3 aColor;
  attribute float aSeed;
  attribute float aSizeMul;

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
      aTreePos.y + sin(uTime * 1.6 + aSeed * 15.0) * 0.024,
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

    float twinkle = 0.78 + 0.22 * sin(uTime * 4.0 + aSeed * 31.0);
    float sz = mix(17.5, 21.5, openEase) * aSizeMul;
    gl_PointSize = clamp((sz * twinkle * uPixelRatio) / max(-mvPos.z, 1.2), 2.0, 32.0);

    vColor = aColor * (1.34 * twinkle);
    vAlpha = clamp(uShowAlpha, 0.0, 1.0);
  }
`;

const SHOW_FRAGMENT = /* glsl */ `
  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    if (vAlpha < 0.02) discard;
    float d = length(gl_PointCoord - vec2(0.5));
    if (d > 0.5) discard;
    float core = exp(-d * d * 20.0);
    float halo = smoothstep(0.5, 0.0, d) * 0.56;
    gl_FragColor = vec4(vColor * (1.42 * core + halo), (core + halo * 0.56) * vAlpha);
  }
`;

/**
 * Luminous soft-glowing SDF heart sprites (crystalline rose-gold aura, NOT flat cutouts!).
 */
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
    // Smooth analytical heart SDF in [-1.25 .. 1.25]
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

export class MagicShow {
  readonly group = new THREE.Group();

  private particles: THREE.Points | null = null;
  private partMat: THREE.ShaderMaterial | null = null;

  private readonly smokePoints: THREE.Points;
  private readonly smokeMat: THREE.ShaderMaterial;
  private readonly shockRing: THREE.Mesh;
  private readonly shockMat: THREE.MeshBasicMaterial;
  private readonly crownStar: THREE.Mesh;
  private readonly crownMat: THREE.MeshBasicMaterial;
  private readonly floorHalo: THREE.Mesh;
  private readonly floorMat: THREE.MeshBasicMaterial;

  // GPU glowing SDF heart particle pool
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

    // 3. Radiant HDR Star crowning the Grand Christmas Tree
    const starShape = new THREE.Shape();
    for (let i = 0; i < 10; i++) {
      const r = i % 2 === 0 ? 0.32 : 0.13;
      const a = (i * Math.PI) / 5 + Math.PI / 2;
      if (i === 0) starShape.moveTo(Math.cos(a) * r, Math.sin(a) * r);
      else starShape.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    starShape.closePath();
    this.crownMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(1.85, 1.58, 1.0),
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0,
    });
    this.crownStar = new THREE.Mesh(new THREE.ShapeGeometry(starShape), this.crownMat);
    this.crownStar.position.set(0, 2.04, 0);
    this.group.add(this.crownStar);

    // 4. Soft luminous floor ring underneath the Grand Christmas Tree (grounds it in 3D space!)
    this.floorMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(0xffd98a),
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.floorHalo = new THREE.Mesh(new THREE.RingGeometry(1.48, 1.54, 64), this.floorMat);
    this.floorHalo.rotation.x = -Math.PI * 0.5;
    this.floorHalo.position.set(0, -1.7, 0);
    this.floorHalo.visible = false;
    this.group.add(this.floorHalo);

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

    const total = Math.max(count, 2600);
    const home = new Float32Array(total * 3);
    const tree = new Float32Array(total * 3);
    const burst = new Float32Array(total * 3);
    const colors = new Float32Array(total * 3);
    const seeds = new Float32Array(total);
    const sizeMuls = new Float32Array(total);
    const palette = photoTints.length > 0 ? photoTints : [this.primaryColor];

    for (let i = 0; i < total; i++) {
      home[i * 3] = (Math.random() - 0.5) * 3.6;
      home[i * 3 + 1] = (Math.random() - 0.5) * 2.4;
      home[i * 3 + 2] = (Math.random() - 0.5) * 0.35;

      // Dual-layer Grand Christmas Tree: lush pine boughs + bright golden garland ribbon + jewel ornaments!
      const t = i / total;
      const isGarland = i % 5 === 0;
      const isOrn = i % 17 === 0;

      const spiral = isGarland
        ? t * Math.PI * 10
        : t * Math.PI * 24 + (i % 4) * (Math.PI * 0.5);
      const bough = isGarland ? 1.04 : 0.8 + 0.26 * Math.sin(t * Math.PI * 8);
      const rad = (1 - t) * 1.56 * bough;
      const jitter = isGarland ? 0.025 : 0.09;

      tree[i * 3] = Math.cos(spiral) * rad + (Math.random() - 0.5) * jitter;
      tree[i * 3 + 1] = -1.65 + t * 3.58 + (Math.random() - 0.5) * 0.05;
      tree[i * 3 + 2] = Math.sin(spiral) * rad + (Math.random() - 0.5) * jitter;

      const th = Math.random() * Math.PI * 2;
      const ph = Math.acos(2 * Math.random() - 1);
      const spd = 0.5 + Math.random() * 1.3;
      burst[i * 3] = Math.sin(ph) * Math.cos(th) * spd;
      burst[i * 3 + 1] = Math.cos(ph) * spd * 0.82;
      burst[i * 3 + 2] = Math.sin(ph) * Math.sin(th) * spd;

      let c: THREE.Color;
      if (isOrn) {
        c = i % 34 === 0 ? new THREE.Color('#ff6e8a') : new THREE.Color('#8ee6ff');
        sizeMuls[i] = 1.65;
      } else if (isGarland) {
        c = new THREE.Color('#ffe8a8');
        sizeMuls[i] = 1.25;
      } else {
        c = this.primaryColor.clone().lerp(palette[i % palette.length], 0.38);
        sizeMuls[i] = 0.92;
      }

      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
      seeds[i] = Math.random();
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(home, 3));
    geo.setAttribute('aTreePos', new THREE.BufferAttribute(tree, 3));
    geo.setAttribute('aBurstVel', new THREE.BufferAttribute(burst, 3));
    geo.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
    geo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));
    geo.setAttribute('aSizeMul', new THREE.BufferAttribute(sizeMuls, 1));

    this.partMat = new THREE.ShaderMaterial({
      vertexShader: SHOW_VERTEX,
      fragmentShader: SHOW_FRAGMENT,
      uniforms: {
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
      blending: THREE.AdditiveBlending,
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

  /** Emits a graceful spiral fountain of luminous glowing SDF heart sprites! */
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
    this.treeSpin += dt * (0.2 + (1 - this.morphOpen) * 0.42);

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

    this.floorHalo.visible = treeForm > 0.2;
    this.floorMat.opacity = treeForm * 0.16;

    // Update glowing SDF heart sprites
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
