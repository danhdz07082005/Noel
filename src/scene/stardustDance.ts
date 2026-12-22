import * as THREE from 'three';
import { clamp, lerp } from '../utils/math';

const DANCE_VERTEX = /* glsl */ `
  attribute vec3 aColor;
  attribute vec3 aScatter;
  attribute float aSeed;

  uniform float uTime;
  uniform float uDissolve;
  uniform float uVortex;
  uniform float uPixelRatio;
  uniform vec3 uHand;
  uniform vec2 uWind;
  uniform float uHandActive;
  uniform vec3 uAccent;

  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    vec3 home = position;

    // 3D flowing silk/galaxy ribbon trajectory during dance
    float t = uTime * (0.75 + fract(aSeed * 3.7) * 0.65) + aSeed * 6.28318;
    vec3 flow = vec3(
      sin(t * 1.15 + home.y * 1.9) * 0.72 + cos(t * 0.7 + aSeed * 12.0) * 0.35,
      cos(t * 0.95 + home.x * 1.8) * 0.58 + sin(t * 0.8 + aSeed * 9.0) * 0.28,
      sin(t * 0.85 + home.x * 1.4 - home.y * 1.2) * 0.85
    );

    vec3 danced = home + aScatter * 1.85 + flow * 0.95;

    // Hand conducting force: open hand sweeps & swirls particles; pinch pulls a spinning galaxy vortex!
    if (uHandActive > 0.01 && uDissolve > 0.05) {
      vec3 toHand = uHand - danced;
      float d = length(toHand) + 0.001;
      vec3 dir = toHand / d;
      vec3 tangent = normalize(vec3(-dir.y, dir.x, dir.z * 0.35) + vec3(0.001));

      // Gentle magnetic wave follows open hand
      float reach = exp(-d * 0.55) * uHandActive * uDissolve;
      danced += tangent * (reach * 0.95) + vec3(uWind.x, uWind.y, 0.0) * (reach * 1.35);

      // Pinch vortex: pulls all particles into an orbiting glowing spiral around fingertips!
      if (uVortex > 0.01) {
        float orbitAngle = uTime * (2.6 + fract(aSeed * 5.1) * 1.8) + aSeed * 6.28318;
        float orbitR = 0.28 + fract(aSeed * 11.3) * 1.55;
        vec3 vortexPos = uHand + vec3(
          cos(orbitAngle) * orbitR,
          sin(orbitAngle) * orbitR * 0.82,
          sin(orbitAngle * 1.7 + aSeed * 9.0) * 0.65
        );
        danced = mix(danced, vortexPos, uVortex * uDissolve * 0.86);
      }
    }

    // Smooth ease between locked crisp photo pixels (0) and free-dancing 3D stardust (1)
    float ease = uDissolve * uDissolve * (3.0 - 2.0 * uDissolve);
    vec3 pos = mix(home, danced, ease);

    vec4 mvPos = modelViewMatrix * vec4(pos, 1.0);
    gl_Position = projectionMatrix * mvPos;

    float twinkle = 0.78 + 0.22 * sin(uTime * 3.8 + aSeed * 37.0);
    float baseSize = mix(11.0, 22.0 + uVortex * 6.0, ease);
    gl_PointSize = clamp((baseSize * twinkle * uPixelRatio) / max(-mvPos.z, 1.2), 1.8, 22.0);

    // Preserve real photo colors while adding warm stardust sparkle during flight
    vColor = mix(aColor, mix(aColor, uAccent, 0.42), ease * (0.45 + uVortex * 0.35));
    vAlpha = clamp(smoothstep(0.0, 0.14, uDissolve) * (0.85 + uVortex * 0.15), 0.0, 1.0);
  }
`;

const DANCE_FRAGMENT = /* glsl */ `
  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    vec2 uv = gl_PointCoord - vec2(0.5);
    float d = length(uv);
    if (d > 0.5) discard;
    float core = exp(-d * d * 20.0);
    float halo = smoothstep(0.5, 0.0, d) * 0.52;
    gl_FragColor = vec4(vColor * (1.35 * core + halo), (core + halo * 0.55) * vAlpha);
  }
`;

export class StardustDance {
  readonly group = new THREE.Group();
  private points: THREE.Points | null = null;
  private mat: THREE.ShaderMaterial | null = null;

  private active = false;
  private dissolve = 0;
  private targetDissolve = 0;
  private vortex = 0;
  private elapsed = 0;
  private pixelRatio = 1;
  private accent = new THREE.Color(0xf8dfa4);
  private onReassembleDone?: () => void;

  isDancing(): boolean {
    return this.active || this.dissolve > 0.02;
  }

  isActive(): boolean {
    return this.active;
  }

  getDissolve(): number {
    return this.dissolve;
  }

  setStyle(pixelRatio: number, accentHex: string): void {
    this.pixelRatio = pixelRatio;
    this.accent.set(accentHex);
    if (this.mat) {
      this.mat.uniforms.uPixelRatio.value = pixelRatio;
      this.mat.uniforms.uAccent.value.copy(this.accent);
    }
  }

  /**
   * Samples an exact colored particle cloud (~6,000–12,000 pts) from the focused Polaroid image
   * in < 5ms and bursts it into 3D dancing stardust.
   */
  burstFromImage(
    img: HTMLImageElement,
    originPos: THREE.Vector3,
    scale: number,
    cols: number,
    rows: number,
  ): void {
    const sample = document.createElement('canvas');
    sample.width = cols;
    sample.height = rows;
    const ctx = sample.getContext('2d', { willReadFrequently: true })!;
    ctx.drawImage(img, 0, 0, cols, rows);
    const { data } = ctx.getImageData(0, 0, cols, rows);

    const count = cols * rows;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const scatters = new Float32Array(count * 3);
    const seeds = new Float32Array(count);

    // Match the exact inner photo window of the Polaroid (2.22 x 2.78)
    const photoW = 2.22 * 0.884 * scale;
    const photoH = 2.78 * 0.794 * scale;
    const yBias = 2.78 * 0.045 * scale;

    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        const i = y * cols + x;
        const p = i * 4;
        const u = x / (cols - 1) - 0.5;
        const v = 0.5 - y / (rows - 1);

        positions[i * 3] = originPos.x + u * photoW;
        positions[i * 3 + 1] = originPos.y + v * photoH + yBias;
        positions[i * 3 + 2] = originPos.z + 0.04;

        colors[i * 3] = Math.min(1, data[p] / 255 * 1.15 + 0.06);
        colors[i * 3 + 1] = Math.min(1, data[p + 1] / 255 * 1.15 + 0.05);
        colors[i * 3 + 2] = Math.min(1, data[p + 2] / 255 * 1.15 + 0.04);

        // Spherical burst direction
        const theta = Math.random() * Math.PI * 2;
        const phi = Math.acos(2 * Math.random() - 1);
        const r = 0.5 + Math.random() * 1.35;
        scatters[i * 3] = Math.sin(phi) * Math.cos(theta) * r;
        scatters[i * 3 + 1] = Math.cos(phi) * r * 0.85;
        scatters[i * 3 + 2] = Math.sin(phi) * Math.sin(theta) * r;

        seeds[i] = Math.random();
      }
    }

    this.disposePoints();
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
    geo.setAttribute('aScatter', new THREE.BufferAttribute(scatters, 3));
    geo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));

    this.mat = new THREE.ShaderMaterial({
      vertexShader: DANCE_VERTEX,
      fragmentShader: DANCE_FRAGMENT,
      uniforms: {
        uTime: { value: this.elapsed },
        uDissolve: { value: 0.01 },
        uVortex: { value: 0 },
        uPixelRatio: { value: this.pixelRatio },
        uHand: { value: new THREE.Vector3(0, 0, 0.8) },
        uWind: { value: new THREE.Vector2(0, 0) },
        uHandActive: { value: 0 },
        uAccent: { value: this.accent.clone() },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    this.points = new THREE.Points(geo, this.mat);
    this.points.frustumCulled = false;
    this.group.add(this.points);

    this.active = true;
    this.dissolve = 0.02;
    this.targetDissolve = 1.0;
    this.onReassembleDone = undefined;
  }

  reassemble(onDone?: () => void): void {
    this.active = false;
    this.targetDissolve = 0.0;
    this.onReassembleDone = onDone;
  }

  update(
    dt: number,
    handWorld: THREE.Vector3,
    windX: number,
    windY: number,
    handActive: boolean,
    vortexActive: boolean,
  ): void {
    this.elapsed += dt;
    if (!this.points || !this.mat) return;

    const speed = this.targetDissolve > this.dissolve ? 2.4 : 2.8;
    this.dissolve = lerp(this.dissolve, this.targetDissolve, clamp(dt * speed, 0, 1));
    this.vortex = lerp(this.vortex, vortexActive && this.active ? 1 : 0, clamp(dt * 6, 0, 1));

    const u = this.mat.uniforms;
    u.uTime.value = this.elapsed;
    u.uDissolve.value = this.dissolve;
    u.uVortex.value = this.vortex;
    u.uHand.value.lerp(handWorld, clamp(dt * 10, 0, 1));
    u.uWind.value.set(windX, windY);
    u.uHandActive.value = lerp(u.uHandActive.value as number, handActive ? 1 : 0, clamp(dt * 8, 0, 1));

    if (!this.active && this.dissolve < 0.03) {
      this.dissolve = 0;
      this.disposePoints();
      const cb = this.onReassembleDone;
      this.onReassembleDone = undefined;
      cb?.();
    }
  }

  private disposePoints(): void {
    if (this.points) {
      this.points.geometry.dispose();
      this.mat?.dispose();
      this.group.remove(this.points);
      this.points = null;
      this.mat = null;
    }
  }
}
