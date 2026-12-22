import * as THREE from 'three';
import { clamp, lerp } from '../utils/math';

const SHOW_VERTEX = /* glsl */ `
  attribute vec3 aTreePos;
  attribute vec3 aBurstVel;
  attribute vec3 aColor;
  attribute float aSeed;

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
    // 1. Exploded swirling cosmos around the magician's hands
    float t = uTime * (0.85 + fract(aSeed * 4.3) * 0.6) + aSeed * 6.28318;
    vec3 burstPos = position + aBurstVel * (1.2 + uMorphOpen * 2.15) + vec3(
      sin(t + aSeed * 9.0) * 0.68,
      cos(t * 0.9 + aSeed * 7.0) * 0.56,
      sin(t * 1.1 - aSeed * 11.0) * 0.68
    ) * uMorphOpen;

    // 2. Grand 3D Spiral Christmas Tree formation
    float cs = cos(uTreeSpin);
    float sn = sin(uTreeSpin);
    vec3 treePos = vec3(
      aTreePos.x * cs - aTreePos.z * sn,
      aTreePos.y + sin(uTime * 1.6 + aSeed * 15.0) * 0.025,
      aTreePos.x * sn + aTreePos.z * cs
    );

    // Continuous analog morph: 0.0 = solid 3D Christmas Tree, 1.0 = exploded cosmos (can stop at any %!)
    float openEase = uMorphOpen * uMorphOpen * (3.0 - 2.0 * uMorphOpen);
    vec3 pos = mix(treePos, burstPos, openEase);

    // 5-Fingertip Continuous Force Field (push + swirl + velocity wind!)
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
    float sz = mix(17.0, 21.0, openEase);
    gl_PointSize = clamp((sz * twinkle * uPixelRatio) / max(-mvPos.z, 1.2), 2.0, 24.0);

    vColor = aColor * (1.32 * twinkle);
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
    float halo = smoothstep(0.5, 0.0, d) * 0.55;
    gl_FragColor = vec4(vColor * (1.4 * core + halo), (core + halo * 0.55) * vAlpha);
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
    vAlpha = sin(p * 3.14159265) * 0.24 * (1.0 - p * 0.35);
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

interface FlyingHeart {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  vel: THREE.Vector3;
  spin: number;
  age: number;
  life: number;
}

export type ShowStage = 'book' | 'exploded' | 'tree';

function createHeartGeometry(): THREE.ShapeGeometry {
  const s = new THREE.Shape();
  s.moveTo(0, -0.14);
  s.bezierCurveTo(-0.18, 0.02, -0.22, 0.22, -0.09, 0.24);
  s.bezierCurveTo(-0.02, 0.25, 0, 0.16, 0, 0.13);
  s.bezierCurveTo(0, 0.16, 0.02, 0.25, 0.09, 0.24);
  s.bezierCurveTo(0.22, 0.22, 0.18, 0.02, 0, -0.14);
  return new THREE.ShapeGeometry(s, 14);
}

/**
 * Freeform Magical Performance VFX:
 * - Book Explosion (HDR Shockwave + Volumetric Smoke Plume + 5,000 colored particles)
 * - Grand 3D Spiral Christmas Tree + HDR Star Crown (formed on Fist!)
 * - Snap-triggered 3D Glowing Flying Hearts (works at ANY moment!)
 */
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
  private readonly heartGeo = createHeartGeometry();
  private hearts: FlyingHeart[] = [];

  private stage: ShowStage = 'book';
  private showAlpha = 0;
  private morphOpen = 1;
  private treeSpin = 0;
  private readonly fingerVecs: THREE.Vector3[] = Array.from({ length: 5 }, () => new THREE.Vector3());
  private readonly fingerPows: number[] = [0, 0, 0, 0, 0];
  private smokeLife = 1;
  private shockLife = 1;
  private shakeEnergy = 0;
  private elapsed = 0;
  private pixelRatio = 1;
  private primaryColor = new THREE.Color(0xffd98a);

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
      const r = i % 2 === 0 ? 0.3 : 0.12;
      const a = (i * Math.PI) / 5 + Math.PI / 2;
      if (i === 0) starShape.moveTo(Math.cos(a) * r, Math.sin(a) * r);
      else starShape.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    starShape.closePath();
    this.crownMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(1.8, 1.55, 1.0),
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0,
    });
    this.crownStar = new THREE.Mesh(new THREE.ShapeGeometry(starShape), this.crownMat);
    this.crownStar.position.set(0, 2.02, 0);
    this.group.add(this.crownStar);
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

    if (this.particles) {
      this.particles.geometry.dispose();
      this.partMat?.dispose();
      this.group.remove(this.particles);
    }

    const total = Math.max(count, 2200);
    const home = new Float32Array(total * 3);
    const tree = new Float32Array(total * 3);
    const burst = new Float32Array(total * 3);
    const colors = new Float32Array(total * 3);
    const seeds = new Float32Array(total);
    const palette = photoTints.length > 0 ? photoTints : [this.primaryColor];

    for (let i = 0; i < total; i++) {
      // Home: distributed inside the book's 3D volume
      home[i * 3] = (Math.random() - 0.5) * 3.6;
      home[i * 3 + 1] = (Math.random() - 0.5) * 2.4;
      home[i * 3 + 2] = (Math.random() - 0.5) * 0.35;

      // Tree: lush 3D Fibonacci spiral Christmas Tree with layered boughs
      const t = i / total;
      const spiral = t * Math.PI * 22 + (i % 4) * (Math.PI * 0.5);
      const bough = 0.8 + 0.26 * Math.sin(t * Math.PI * 8);
      const rad = (1 - t) * 1.55 * bough;
      tree[i * 3] = Math.cos(spiral) * rad + (Math.random() - 0.5) * 0.09;
      tree[i * 3 + 1] = -1.65 + t * 3.55 + (Math.random() - 0.5) * 0.06;
      tree[i * 3 + 2] = Math.sin(spiral) * rad + (Math.random() - 0.5) * 0.09;

      // Explosion velocity vector
      const th = Math.random() * Math.PI * 2;
      const ph = Math.acos(2 * Math.random() - 1);
      const spd = 0.5 + Math.random() * 1.3;
      burst[i * 3] = Math.sin(ph) * Math.cos(th) * spd;
      burst[i * 3 + 1] = Math.cos(ph) * spd * 0.82;
      burst[i * 3 + 2] = Math.sin(ph) * Math.sin(th) * spd;

      const isOrn = i % 9 === 0;
      const c = isOrn
        ? palette[i % palette.length]
        : this.primaryColor.clone().lerp(palette[i % palette.length], 0.38);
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

  /** Explodes the book with HDR shockwave, volumetric smoke, and camera shake! */
  triggerExplosion(): void {
    this.stage = 'exploded';
    this.smokeLife = 0.001;
    this.shockLife = 0.001;
    this.shakeEnergy = 1.0;
  }

  /** Pulls all exploded stardust together into a Grand 3D Christmas Tree! */
  triggerChristmasTree(): void {
    this.stage = 'tree';
    this.shockLife = 0.001;
  }

  /** Returns gracefully to the Candlelit Book! */
  returnToBook(): void {
    this.stage = 'book';
  }

  nudgeTreeSpin(delta: number): void {
    this.treeSpin += delta;
  }

  /** Finger-snap burst: emits a radiant flock of glowing 3D hearts from the snap point! */
  spawnHearts(origin: THREE.Vector3): void {
    const heartColors = [
      new THREE.Color(1.75, 0.55, 0.78),
      new THREE.Color(1.75, 1.35, 0.72),
      new THREE.Color(1.85, 0.85, 0.95),
    ];

    for (let i = 0; i < 16; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: heartColors[i % heartColors.length],
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 1,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(this.heartGeo, mat);
      mesh.position.copy(origin).add(
        new THREE.Vector3((Math.random() - 0.5) * 0.35, (Math.random() - 0.5) * 0.35, (Math.random() - 0.5) * 0.25),
      );
      const scale = 0.45 + Math.random() * 0.75;
      mesh.scale.setScalar(scale);

      const angle = (i / 16) * Math.PI * 2 + Math.random() * 0.4;
      const spd = 0.75 + Math.random() * 1.15;
      const vel = new THREE.Vector3(Math.cos(angle) * spd, 0.8 + Math.random() * 1.2, (Math.random() - 0.5) * 0.8);

      this.group.add(mesh);
      this.hearts.push({
        mesh,
        mat,
        vel,
        spin: (Math.random() - 0.5) * 3.5,
        age: 0,
        life: 1.9 + Math.random() * 1.0,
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

    // When hand is active in show mode, hand openness [0..1] continuously sculpts Tree <-> Exploded!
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

    // Volumetric smoke update
    if (this.smokeLife < 1) {
      this.smokeLife = Math.min(1, this.smokeLife + dt * 0.72);
      this.smokeMat.uniforms.uSmokeLife.value = this.smokeLife;
    }

    // HDR Shockwave ring update
    if (this.shockLife < 1) {
      this.shockLife = Math.min(1, this.shockLife + dt * 1.85);
      this.shockRing.visible = true;
      const scale = 0.4 + this.shockLife * 6.2;
      this.shockRing.scale.setScalar(scale);
      this.shockMat.opacity = Math.pow(1 - this.shockLife, 1.8) * 0.9;
    } else {
      this.shockRing.visible = false;
    }

    // Grand Christmas Tree star crown scales proportionally as particles form the Tree!
    const treeForm = this.showAlpha * (1 - this.morphOpen);
    this.crownStar.visible = treeForm > 0.25;
    this.crownStar.rotation.z = this.elapsed * 0.7;
    this.crownStar.scale.setScalar(clamp((treeForm - 0.25) / 0.75, 0, 1));
    this.crownMat.opacity = clamp((treeForm - 0.25) / 0.75, 0, 1);

    // Update flying glowing 3D hearts
    for (let i = this.hearts.length - 1; i >= 0; i--) {
      const h = this.hearts[i];
      h.age += dt;
      if (h.age >= h.life) {
        this.group.remove(h.mesh);
        h.mat.dispose();
        this.hearts.splice(i, 1);
        continue;
      }
      const p = h.age / h.life;
      h.vel.y += dt * 0.25;
      h.vel.x *= 0.985;
      h.mesh.position.addScaledVector(h.vel, dt);
      h.mesh.rotation.y += h.spin * dt;
      h.mesh.rotation.z = Math.sin(h.age * 4 + i) * 0.22;
      h.mat.opacity = p < 0.15 ? p / 0.15 : Math.pow(1 - (p - 0.15) / 0.85, 1.4);
    }
  }
}
