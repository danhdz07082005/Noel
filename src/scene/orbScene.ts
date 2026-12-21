import * as THREE from 'three';
import { sampleDualClouds } from '../core/pointSampler';
import {
  PALETTES,
  QUALITY_PRESETS,
  type GiftConfig,
  type PaletteId,
  type QualityTier,
} from '../types';
import { clamp, degToRad, lerp, radToDeg, shortestAngleDelta } from '../utils/math';

const PARTICLE_VERTEX = /* glsl */ `
  attribute vec3 aTarget1;
  attribute vec3 aTarget2;
  attribute vec3 aColor1;
  attribute vec3 aColor2;
  attribute float aSize;
  attribute float aPhase;

  uniform float uTime;
  uniform float uMorph;
  uniform float uOrbYaw;
  uniform float uExplode;
  uniform float uCharge;
  uniform float uReveal;
  uniform float uSnapGlow;
  uniform float uPixelRatio;
  uniform vec2 uHand;
  uniform float uHandActive;
  uniform vec3 uPrimary;
  uniform vec3 uSecondary;

  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    // Choose facing orientation so both 0/180 and +90/-90 show upright portraits.
    float flip1 = cos(uOrbYaw) >= 0.0 ? 1.0 : -1.0;
    float flip2 = sin(uOrbYaw) >= 0.0 ? 1.0 : -1.0;

    vec3 p1 = vec3(aTarget1.x * flip1, aTarget1.y, aTarget1.z * flip1);
    vec3 p2 = vec3(-aTarget2.z * flip2, aTarget2.y, aTarget2.x * flip2);

    vec3 pos = mix(p1, p2, uMorph);

    // Mid-angle spherical swirl so intermediate rotations look like a mystical woven orb.
    float swirl = sin(uMorph * 3.14159265);
    float angle = aPhase * 6.2831853 + uTime * 0.45;
    float radius = length(pos) + 0.001;
    vec3 sphereDir = normalize(pos + vec3(cos(angle), sin(angle * 0.7), sin(angle)) * 0.35);
    vec3 orbPos = sphereDir * mix(1.42, 1.76, fract(aPhase * 7.13));
    pos = mix(pos, orbPos, swirl * 0.78);

    // Living breath & subtle wave.
    float breath = sin(uTime * 1.1 + aPhase * 12.0) * 0.025;
    pos += normalize(pos + vec3(0.0001)) * breath;

    // Gentle attraction/ripple toward fingertip cursor.
    if (uHandActive > 0.01) {
      vec3 handPos = vec3(uHand.x * 2.1, uHand.y * 1.7, 0.9);
      vec3 toHand = handPos - pos;
      float d = length(toHand);
      float pull = exp(-d * 1.15) * 0.24 * uHandActive;
      pos += normalize(toHand + vec3(0.0001)) * pull;
    }

    // Charge pulls energy inward; Explode bursts outward into stardust.
    pos *= mix(1.0, 0.34, uCharge);
    vec3 burstDir = normalize(vec3(
      sin(aPhase * 43.1 + 1.2),
      cos(aPhase * 29.7 + 2.5),
      sin(aPhase * 61.3 + 0.4)
    ));
    float burstDist = 2.6 + fract(aPhase * 17.3) * 3.2;
    pos += burstDir * (uExplode * burstDist);

    // Reveal gently expands the portrait into a radiant halo.
    pos *= mix(1.0, 1.18, uReveal);

    vec4 mvPos = modelViewMatrix * vec4(pos, 1.0);
    gl_Position = projectionMatrix * mvPos;

    float twinkle = 0.8 + 0.2 * sin(uTime * 2.6 + aPhase * 31.4);
    float boost = 1.0 + uSnapGlow * 0.28 + uCharge * 0.45 + uReveal * 0.35;
    gl_PointSize = clamp((aSize * (22.0 + uExplode * 8.0) * uPixelRatio * twinkle * boost) / max(-mvPos.z, 1.2), 1.5, 28.0);

    vec3 photoColor = mix(aColor1, aColor2, uMorph);
    vec3 themeTint = mix(uSecondary, uPrimary, clamp(photoColor.r * 0.5 + photoColor.g * 0.5, 0.0, 1.0));
    vColor = mix(themeTint, photoColor, 0.42) * boost;
    vAlpha = clamp((0.68 + uSnapGlow * 0.22 + uReveal * 0.16) * (1.0 - uExplode * 0.22), 0.15, 1.0);
  }
`;

const PARTICLE_FRAGMENT = /* glsl */ `
  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    vec2 uv = gl_PointCoord - vec2(0.5);
    float d = length(uv);
    if (d > 0.5) discard;
    float core = exp(-d * d * 18.0);
    float halo = smoothstep(0.5, 0.0, d) * 0.55;
    gl_FragColor = vec4(vColor * (core * 1.45 + halo), (core + halo * 0.6) * vAlpha);
  }
`;

const SNOW_VERTEX = /* glsl */ `
  attribute float aSeed;
  uniform float uTime;
  uniform float uPixelRatio;
  varying float vOpacity;

  void main() {
    vec3 p = position;
    float speed = 0.28 + fract(aSeed * 5.7) * 0.35;
    p.y = mod(p.y - uTime * speed + 6.0, 12.0) - 6.0;
    p.x += sin(uTime * 0.6 + aSeed * 20.0) * 0.25;
    p.z += cos(uTime * 0.45 + aSeed * 15.0) * 0.2;

    vec4 mvPos = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mvPos;
    gl_PointSize = clamp((10.0 + fract(aSeed * 9.3) * 14.0) * uPixelRatio / max(-mvPos.z, 1.5), 1.5, 11.0);
    vOpacity = 0.28 + 0.42 * fract(aSeed * 3.9);
  }
`;

const SNOW_FRAGMENT = /* glsl */ `
  uniform vec3 uColor;
  varying float vOpacity;

  void main() {
    float d = length(gl_PointCoord - vec2(0.5));
    if (d > 0.5) discard;
    float glow = smoothstep(0.5, 0.0, d);
    gl_FragColor = vec4(uColor, glow * glow * vOpacity);
  }
`;

export interface SceneCallbacks {
  onSnap?: (angleDeg: number) => void;
  onAutoDowngrade?: () => void;
  onAngleChange?: (deg: number, snapped: boolean) => void;
}

export class OrbScene {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera: THREE.PerspectiveCamera;
  private readonly orbGroup = new THREE.Group();
  private readonly shellGroup = new THREE.Group();

  private pointsMesh: THREE.Points | null = null;
  private particleMat: THREE.ShaderMaterial | null = null;
  private shellLines: THREE.LineSegments | null = null;
  private shellBasePositions: Float32Array | null = null;
  private shellMat: THREE.LineBasicMaterial | null = null;
  private snowPoints: THREE.Points | null = null;
  private snowMat: THREE.ShaderMaterial | null = null;
  private trailPoints: THREE.Points | null = null;
  private trailPositions: Float32Array;
  private trailCursor = 0;

  private quality: QualityTier = 'medium';
  private paletteId: PaletteId = 'champagne';
  private snapEnterDeg = 8;
  private snapExitDeg = 12;

  private orbYaw = 0;
  private orbPitch = 0;
  private velYaw = 0;
  private velPitch = 0;
  private zoom = 1;
  private targetZoom = 1;
  private isSnapped = true;
  private lastSnappedAngle = 0;
  private snapGlow = 0;

  private handX = 0;
  private handY = 0;
  private handActive = 0;
  private explodeFactor = 0;
  private chargeFactor = 0;
  private revealFactor = 0;

  private dragging = false;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private lastInteractMs = 0;

  private perfSampleStart = 0;
  private perfFrames = 0;
  private perfDone = false;

  private elapsed = 0;
  private loadSeq = 0;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly callbacks: SceneCallbacks = {},
  ) {
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setClearColor(0x000000, 0);

    this.camera = new THREE.PerspectiveCamera(42, 1, 0.1, 40);
    this.camera.position.set(0, 0, 5.4);

    this.scene.add(this.orbGroup);
    this.orbGroup.add(this.shellGroup);

    this.trailPositions = new Float32Array(28 * 3);
    this.buildTrail();
    this.resize();
    this.bindPointerEvents();
  }

  private buildTrail(): void {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.trailPositions, 3));
    const mat = new THREE.PointsMaterial({
      color: 0xfff0c8,
      size: 0.08,
      transparent: true,
      opacity: 0.65,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.trailPoints = new THREE.Points(geo, mat);
    this.trailPoints.visible = false;
    this.scene.add(this.trailPoints);
  }

  private bindPointerEvents(): void {
    this.canvas.addEventListener('pointerdown', (e) => {
      this.dragging = true;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
      this.lastInteractMs = performance.now();
      this.canvas.setPointerCapture(e.pointerId);
    });

    this.canvas.addEventListener('pointermove', (e) => {
      const rect = this.canvas.getBoundingClientRect();
      const nx = ((e.clientX - rect.left) / Math.max(rect.width, 1)) * 2 - 1;
      const ny = -(((e.clientY - rect.top) / Math.max(rect.height, 1)) * 2 - 1);
      if (this.dragging) {
        const dx = e.clientX - this.lastPointerX;
        const dy = e.clientY - this.lastPointerY;
        this.lastPointerX = e.clientX;
        this.lastPointerY = e.clientY;
        this.velYaw = dx * 0.0065;
        this.velPitch = dy * 0.0038;
        this.orbYaw += this.velYaw;
        this.orbPitch = clamp(this.orbPitch + this.velPitch, -0.52, 0.52);
        this.lastInteractMs = performance.now();
      }
      this.handX = nx;
      this.handY = ny;
      this.handActive = Math.max(this.handActive, this.dragging ? 0.85 : 0.35);
    });

    const endDrag = () => {
      this.dragging = false;
    };
    this.canvas.addEventListener('pointerup', endDrag);
    this.canvas.addEventListener('pointercancel', endDrag);

    this.canvas.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        this.targetZoom = clamp(this.targetZoom + e.deltaY * 0.0008, 0.72, 1.55);
        this.lastInteractMs = performance.now();
      },
      { passive: false },
    );
  }

  resize(): void {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, QUALITY_PRESETS[this.quality].pixelRatioCap);
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / Math.max(h, 1);
    this.camera.updateProjectionMatrix();
    if (this.particleMat) this.particleMat.uniforms.uPixelRatio.value = dpr;
    if (this.snowMat) this.snowMat.uniforms.uPixelRatio.value = dpr;
  }

  private buildShell(): void {
    if (this.shellLines) {
      this.shellLines.geometry.dispose();
      this.shellMat?.dispose();
      this.shellGroup.remove(this.shellLines);
    }

    const spec = QUALITY_PRESETS[this.quality];
    const verts: number[] = [];
    const radius = 2.02;

    // Tilted orbital filaments — low overdraw, rich armillary depth.
    for (let r = 0; r < spec.shellRings; r++) {
      const tiltX = (r / spec.shellRings) * Math.PI;
      const tiltZ = ((r * 1.618) % 1) * Math.PI;
      const quat = new THREE.Quaternion().setFromEuler(new THREE.Euler(tiltX, r * 0.45, tiltZ));
      const ringRadius = radius * (0.94 + (r % 3) * 0.055);
      const steps = spec.shellPointsPerRing;

      for (let i = 0; i < steps; i++) {
        const a0 = (i / steps) * Math.PI * 2;
        const a1 = ((i + 1) / steps) * Math.PI * 2;
        const v0 = new THREE.Vector3(Math.cos(a0) * ringRadius, Math.sin(a0) * ringRadius, 0).applyQuaternion(quat);
        const v1 = new THREE.Vector3(Math.cos(a1) * ringRadius, Math.sin(a1) * ringRadius, 0).applyQuaternion(quat);
        verts.push(v0.x, v0.y, v0.z, v1.x, v1.y, v1.z);
      }
    }

    const posArray = new Float32Array(verts);
    this.shellBasePositions = new Float32Array(posArray);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(posArray, 3));

    const palette = PALETTES[this.paletteId];
    this.shellMat = new THREE.LineBasicMaterial({
      color: new THREE.Color(palette.thread),
      transparent: true,
      opacity: 0.22,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    this.shellLines = new THREE.LineSegments(geo, this.shellMat);
    this.shellGroup.add(this.shellLines);
  }

  private buildSnow(): void {
    if (this.snowPoints) {
      this.snowPoints.geometry.dispose();
      this.snowMat?.dispose();
      this.scene.remove(this.snowPoints);
    }

    const spec = QUALITY_PRESETS[this.quality];
    const positions = new Float32Array(spec.snowCount * 3);
    const seeds = new Float32Array(spec.snowCount);
    for (let i = 0; i < spec.snowCount; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 14;
      positions[i * 3 + 1] = (Math.random() - 0.5) * 12;
      positions[i * 3 + 2] = (Math.random() - 0.5) * 10 - 1.5;
      seeds[i] = Math.random();
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));

    const dpr = Math.min(window.devicePixelRatio || 1, spec.pixelRatioCap);
    this.snowMat = new THREE.ShaderMaterial({
      vertexShader: SNOW_VERTEX,
      fragmentShader: SNOW_FRAGMENT,
      uniforms: {
        uTime: { value: 0 },
        uPixelRatio: { value: dpr },
        uColor: { value: new THREE.Color(PALETTES[this.paletteId].snow) },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    this.snowPoints = new THREE.Points(geo, this.snowMat);
    this.scene.add(this.snowPoints);
  }

  async applyConfig(config: GiftConfig): Promise<void> {
    const seq = ++this.loadSeq;
    const qualityChanged = config.quality !== this.quality || !this.shellLines || !this.snowPoints;
    this.quality = config.quality;
    this.paletteId = config.palette;
    this.snapEnterDeg = config.snapEnterDeg;
    this.snapExitDeg = config.snapExitDeg;

    const palette = PALETTES[config.palette];
    document.documentElement.style.setProperty('--bg', palette.bg);
    document.documentElement.style.setProperty('--accent', palette.primary);

    if (qualityChanged) {
      this.resize();
      this.buildShell();
      this.buildSnow();
    } else {
      this.shellMat?.color.set(palette.thread);
      this.snowMat?.uniforms.uColor.value.set(palette.snow);
    }

    const spec = QUALITY_PRESETS[config.quality];
    const { cloud1, cloud2 } = await sampleDualClouds(
      config.image1DataUrl,
      config.image2DataUrl,
      spec.particles,
      config.contrast,
      config.vignette,
    );
    if (seq !== this.loadSeq) return;

    const phases = new Float32Array(spec.particles);
    for (let i = 0; i < spec.particles; i++) phases[i] = Math.random();

    if (this.pointsMesh) {
      this.pointsMesh.geometry.dispose();
      this.particleMat?.dispose();
      this.orbGroup.remove(this.pointsMesh);
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(cloud1.positions), 3));
    geo.setAttribute('aTarget1', new THREE.BufferAttribute(cloud1.positions, 3));
    geo.setAttribute('aTarget2', new THREE.BufferAttribute(cloud2.positions, 3));
    geo.setAttribute('aColor1', new THREE.BufferAttribute(cloud1.colors, 3));
    geo.setAttribute('aColor2', new THREE.BufferAttribute(cloud2.colors, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(cloud1.sizes, 1));
    geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));

    const dpr = Math.min(window.devicePixelRatio || 1, spec.pixelRatioCap);
    this.particleMat = new THREE.ShaderMaterial({
      vertexShader: PARTICLE_VERTEX,
      fragmentShader: PARTICLE_FRAGMENT,
      uniforms: {
        uTime: { value: this.elapsed },
        uMorph: { value: 0 },
        uOrbYaw: { value: this.orbYaw },
        uExplode: { value: 0 },
        uCharge: { value: 0 },
        uReveal: { value: 0 },
        uSnapGlow: { value: 0 },
        uPixelRatio: { value: dpr },
        uHand: { value: new THREE.Vector2(0, 0) },
        uHandActive: { value: 0 },
        uPrimary: { value: new THREE.Color(palette.primary) },
        uSecondary: { value: new THREE.Color(palette.secondary) },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    this.pointsMesh = new THREE.Points(geo, this.particleMat);
    this.orbGroup.add(this.pointsMesh);
  }

  applyExternalControl(
    deltaYaw: number,
    deltaPitch: number,
    targetZoom: number,
    explode: number,
    charge: number,
    reveal: boolean,
    handX: number,
    handY: number,
    handActive: boolean,
  ): void {
    if (Math.abs(deltaYaw) > 0.0001 || Math.abs(deltaPitch) > 0.0001) {
      this.velYaw = lerp(this.velYaw, deltaYaw, 0.45);
      this.velPitch = lerp(this.velPitch, deltaPitch, 0.45);
      this.orbYaw += deltaYaw;
      this.orbPitch = clamp(this.orbPitch + deltaPitch, -0.52, 0.52);
      this.lastInteractMs = performance.now();
    }
    if (handActive) {
      this.handX = handX;
      this.handY = handY;
      this.handActive = 1;
      this.lastInteractMs = performance.now();
      this.targetZoom = targetZoom;
    }
    this.explodeFactor = explode;
    this.chargeFactor = charge;
    this.revealFactor = lerp(this.revealFactor, reveal ? 1 : 0, 0.06);
  }

  nudgeOrbit(deltaYaw: number, deltaPitch = 0): void {
    this.orbYaw += deltaYaw;
    this.orbPitch = clamp(this.orbPitch + deltaPitch, -0.52, 0.52);
    this.lastInteractMs = performance.now();
  }

  triggerBurstDemo(): void {
    this.explodeFactor = 1;
    this.lastInteractMs = performance.now();
  }

  resetView(): void {
    this.orbYaw = 0;
    this.orbPitch = 0;
    this.velYaw = 0;
    this.velPitch = 0;
    this.targetZoom = 1;
    this.lastInteractMs = performance.now();
  }

  private updateMagneticSnap(dt: number, nowMs: number): void {
    const idleFor = nowMs - this.lastInteractMs;
    if (!this.dragging && idleFor > 5200 && Math.abs(this.velYaw) < 0.002) {
      // Gentle living showcase drift when idle
      this.orbYaw += dt * 0.14;
      this.isSnapped = false;
    } else if (!this.dragging) {
      this.orbYaw += this.velYaw;
      this.orbPitch = clamp(this.orbPitch + this.velPitch, -0.52, 0.52);
      this.velYaw *= 0.91;
      this.velPitch *= 0.91;
    }

    const targets = [0, Math.PI / 2, Math.PI, -Math.PI / 2];
    let nearestTarget = 0;
    let nearestDist = Infinity;
    for (const t of targets) {
      const d = Math.abs(shortestAngleDelta(this.orbYaw, t));
      if (d < nearestDist) {
        nearestDist = d;
        nearestTarget = t;
      }
    }

    const enterRad = degToRad(this.snapEnterDeg);
    const exitRad = degToRad(this.snapExitDeg);

    if (!this.isSnapped && !this.dragging && Math.abs(this.velYaw) < 0.015 && nearestDist <= enterRad) {
      this.isSnapped = true;
      this.lastSnappedAngle = nearestTarget;
      this.snapGlow = 1;
      const deg = ((Math.round(radToDeg(nearestTarget)) % 360) + 360) % 360;
      this.callbacks.onSnap?.(deg);
    } else if (this.isSnapped && Math.abs(shortestAngleDelta(this.orbYaw, this.lastSnappedAngle)) > exitRad) {
      this.isSnapped = false;
    }

    if (this.isSnapped && !this.dragging) {
      const pull = shortestAngleDelta(this.orbYaw, this.lastSnappedAngle);
      this.orbYaw += pull * 0.14;
      this.orbPitch = lerp(this.orbPitch, 0, 0.08);
    }

    this.snapGlow *= 0.94;
    const displayDeg = ((Math.round(radToDeg(this.orbYaw)) % 360) + 360) % 360;
    this.callbacks.onAngleChange?.(displayDeg, this.isSnapped);
  }

  private animateShell(): void {
    if (!this.shellLines || !this.shellBasePositions) return;
    const attr = this.shellLines.geometry.getAttribute('position') as THREE.BufferAttribute;
    const arr = attr.array as Float32Array;
    const base = this.shellBasePositions;
    const hx = this.handX * 2.1;
    const hy = this.handY * 1.7;
    const waveScale = 0.025 + this.explodeFactor * 0.35;

    for (let i = 0; i < arr.length; i += 3) {
      const bx = base[i];
      const by = base[i + 1];
      const bz = base[i + 2];
      const wobble = Math.sin(this.elapsed * 1.2 + bx * 2.1 + by * 1.7) * waveScale;
      let ox = bx * (1 + wobble - this.chargeFactor * 0.38);
      let oy = by * (1 + wobble - this.chargeFactor * 0.38);
      let oz = bz * (1 + wobble - this.chargeFactor * 0.38);

      if (this.handActive > 0.05) {
        const dx = hx - ox;
        const dy = hy - oy;
        const dist = Math.hypot(dx, dy, 0.8 - oz);
        const pull = Math.exp(-dist * 1.0) * 0.16 * this.handActive;
        ox += dx * pull;
        oy += dy * pull;
      }

      arr[i] = ox;
      arr[i + 1] = oy;
      arr[i + 2] = oz;
    }
    attr.needsUpdate = true;

    this.shellGroup.rotation.y = this.elapsed * 0.08;
    this.shellGroup.rotation.x = Math.sin(this.elapsed * 0.12) * 0.15;
    if (this.shellMat) {
      this.shellMat.opacity = 0.18 + Math.sin(Math.abs(Math.sin(this.orbYaw * 2)) * 1.57) * 0.12 + this.snapGlow * 0.14;
    }
  }

  private updateTrail(): void {
    if (!this.trailPoints) return;
    this.trailPoints.visible = this.handActive > 0.2;
    if (!this.trailPoints.visible) return;
    const idx = this.trailCursor * 3;
    this.trailPositions[idx] = this.handX * 2.4;
    this.trailPositions[idx + 1] = this.handY * 1.75;
    this.trailPositions[idx + 2] = 1.2;
    this.trailCursor = (this.trailCursor + 1) % 28;
    (this.trailPoints.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
  }

  private trackPerf(nowMs: number): void {
    if (this.perfDone || this.quality === 'low') return;
    if (this.perfSampleStart === 0) {
      this.perfSampleStart = nowMs;
      return;
    }
    this.perfFrames++;
    const elapsedMs = nowMs - this.perfSampleStart;
    if (elapsedMs >= 3200) {
      const avgFps = (this.perfFrames * 1000) / elapsedMs;
      this.perfDone = true;
      if (avgFps < 24) {
        this.callbacks.onAutoDowngrade?.();
      }
    }
  }

  render(dt: number, nowMs: number): void {
    this.elapsed += dt;
    this.trackPerf(nowMs);
    this.updateMagneticSnap(dt, nowMs);

    this.zoom = lerp(this.zoom, this.targetZoom, 0.08);
    this.camera.position.z = 5.4 * this.zoom;

    this.orbGroup.rotation.y = this.orbYaw;
    this.orbGroup.rotation.x = this.orbPitch;

    // 0 at 0°/180° (Image 1), 1 at ±90° (Image 2), smooth S-curve morph in between.
    const s = Math.abs(Math.sin(this.orbYaw));
    const t = clamp((s - 0.14) / (0.86 - 0.14), 0, 1);
    const morph = t * t * (3 - 2 * t);

    if (this.particleMat) {
      const u = this.particleMat.uniforms;
      u.uTime.value = this.elapsed;
      u.uMorph.value = morph;
      u.uOrbYaw.value = this.orbYaw;
      u.uExplode.value = this.explodeFactor;
      u.uCharge.value = this.chargeFactor;
      u.uReveal.value = this.revealFactor;
      u.uSnapGlow.value = this.snapGlow;
      u.uHand.value.set(this.handX, this.handY);
      u.uHandActive.value = this.handActive;
    }

    if (this.snowMat) {
      this.snowMat.uniforms.uTime.value = this.elapsed;
    }

    this.animateShell();
    this.updateTrail();

    this.handActive *= 0.94;
    this.explodeFactor *= 0.94;
    this.renderer.render(this.scene, this.camera);
  }
}
