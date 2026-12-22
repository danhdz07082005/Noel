import * as THREE from 'three';
import { clamp, lerp } from '../utils/math';

const MIRROR_VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

/**
 * Cinematic Midnight Winter Magic Mirror backdrop:
 * Mirrors the webcam feed naturally, dims luminance safely below HDR bloom threshold (< 0.5),
 * and tints into dreamy cool nocturnal tones with soft vignette so 3D flames & stardust pop!
 */
const MIRROR_FRAGMENT = /* glsl */ `
  uniform sampler2D uVideo;
  uniform float uOpacity;
  uniform vec3 uTint;
  varying vec2 vUv;

  void main() {
    if (uOpacity < 0.01) discard;
    vec2 mUv = vec2(1.0 - vUv.x, vUv.y);
    vec3 cam = texture2D(uVideo, mUv).rgb;
    float luma = dot(cam, vec3(0.2126, 0.7152, 0.0722));

    // Cool nocturnal silhouette grading — keeps user visibly present without stealing bloom
    vec3 graded = mix(vec3(luma), cam, 0.42) * uTint * 0.44;
    float vig = smoothstep(0.95, 0.18, length((vUv - 0.5) * vec2(1.35, 1.1)));
    graded *= vig;

    gl_FragColor = vec4(min(graded, vec3(0.48)), uOpacity * 0.88);
  }
`;

const BONES: ReadonlyArray<[number, number]> = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [17, 18], [18, 19], [19, 20],
  [0, 17],
];

/**
 * Renders:
 * 1. The Cinematic Magic Mirror webcam backdrop inside WebGL (fully compatible with UnrealBloomPass!)
 * 2. A delicate 3D luminous filament skeleton connecting all 21 hand landmarks + palm energy core.
 */
export class HandVisual {
  readonly group = new THREE.Group();

  private readonly mirrorMesh: THREE.Mesh;
  private readonly mirrorMat: THREE.ShaderMaterial;
  private videoTex: THREE.VideoTexture | null = null;

  private readonly skeletonLine: THREE.LineSegments;
  private readonly skelPosAttr: THREE.BufferAttribute;
  private readonly skelMat: THREE.LineBasicMaterial;
  private readonly palmCore: THREE.Mesh;
  private readonly palmMat: THREE.MeshBasicMaterial;

  private mirrorOpacity = 0;
  private handOpacity = 0;

  constructor(private readonly videoEl: HTMLVideoElement) {
    const dummy = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
    dummy.needsUpdate = true;

    this.mirrorMat = new THREE.ShaderMaterial({
      vertexShader: MIRROR_VERTEX,
      fragmentShader: MIRROR_FRAGMENT,
      uniforms: {
        uVideo: { value: dummy },
        uOpacity: { value: 0 },
        uTint: { value: new THREE.Color('#8cb6e8') },
      },
      transparent: true,
      depthWrite: false,
    });
    this.mirrorMesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.mirrorMat);
    this.mirrorMesh.position.set(0, 0, -14);
    this.mirrorMesh.renderOrder = -10;
    this.group.add(this.mirrorMesh);

    // 21-joint luminous hand filament skeleton (subtle HDR glow)
    const boneCoords = new Float32Array(BONES.length * 2 * 3);
    const skelGeo = new THREE.BufferGeometry();
    this.skelPosAttr = new THREE.BufferAttribute(boneCoords, 3);
    skelGeo.setAttribute('position', this.skelPosAttr);
    this.skelMat = new THREE.LineBasicMaterial({
      color: new THREE.Color(1.35, 1.15, 0.78),
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.skeletonLine = new THREE.LineSegments(skelGeo, this.skelMat);
    this.skeletonLine.frustumCulled = false;
    this.group.add(this.skeletonLine);

    // Palm energy core that compresses & brightens as you close your fist
    this.palmMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(1.55, 1.32, 0.88),
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.palmCore = new THREE.Mesh(new THREE.SphereGeometry(0.08, 14, 14), this.palmMat);
    this.palmCore.visible = false;
    this.group.add(this.palmCore);
  }

  setAccent(hex: string): void {
    const c = new THREE.Color(hex);
    this.skelMat.color.copy(c).multiplyScalar(1.25);
    this.palmMat.color.copy(c).multiplyScalar(1.45);
  }

  fitToCamera(camera: THREE.PerspectiveCamera): void {
    const dist = Math.abs(camera.position.z - this.mirrorMesh.position.z);
    const vH = 2 * Math.tan(THREE.MathUtils.degToRad(camera.fov * 0.5)) * dist;
    const vW = vH * camera.aspect;
    this.mirrorMesh.scale.set(vW * 1.08, vH * 1.08, 1);
  }

  private ensureVideoTexture(): void {
    if (this.videoTex || this.videoEl.readyState < 2 || this.videoEl.videoWidth === 0) return;
    this.videoTex = new THREE.VideoTexture(this.videoEl);
    this.videoTex.colorSpace = THREE.SRGBColorSpace;
    this.videoTex.minFilter = THREE.LinearFilter;
    this.videoTex.magFilter = THREE.LinearFilter;
    this.mirrorMat.uniforms.uVideo.value = this.videoTex;
  }

  update(
    dt: number,
    camera: THREE.PerspectiveCamera,
    mirrorEnabled: boolean,
    cameraActive: boolean,
    landmarksNdc: Array<{ x: number; y: number; z: number }>,
    openness: number,
  ): void {
    this.fitToCamera(camera);
    if (cameraActive) this.ensureVideoTexture();

    const wantMirror = mirrorEnabled && cameraActive && Boolean(this.videoTex);
    this.mirrorOpacity = lerp(this.mirrorOpacity, wantMirror ? 1 : 0, clamp(dt * 3.5, 0, 1));
    this.mirrorMesh.visible = this.mirrorOpacity > 0.01;
    this.mirrorMat.uniforms.uOpacity.value = this.mirrorOpacity;

    const hasHand = landmarksNdc.length === 21;
    this.handOpacity = lerp(this.handOpacity, hasHand ? 1 : 0, clamp(dt * 8, 0, 1));
    this.skeletonLine.visible = this.handOpacity > 0.02;
    this.palmCore.visible = this.handOpacity > 0.02;

    if (!hasHand) return;

    const project = (ndcX: number, ndcY: number, zBias: number): THREE.Vector3 => {
      const v = new THREE.Vector3(ndcX, ndcY, 0.5).unproject(camera);
      const dir = v.sub(camera.position).normalize();
      const targetZ = 1.05 - zBias * 1.2;
      const dist = (targetZ - camera.position.z) / (dir.z || -0.0001);
      return camera.position.clone().add(dir.multiplyScalar(dist));
    };

    const worldPts = landmarksNdc.map((pt) => project(pt.x, pt.y, pt.z));
    const arr = this.skelPosAttr.array as Float32Array;
    for (let i = 0; i < BONES.length; i++) {
      const a = worldPts[BONES[i][0]];
      const b = worldPts[BONES[i][1]];
      const o = i * 6;
      arr[o] = a.x;
      arr[o + 1] = a.y;
      arr[o + 2] = a.z;
      arr[o + 3] = b.x;
      arr[o + 4] = b.y;
      arr[o + 5] = b.z;
    }
    this.skelPosAttr.needsUpdate = true;
    this.skelMat.opacity = this.handOpacity * 0.42;

    // Palm core brightens and pulses as hand closes into a fist (gathering energy!)
    this.palmCore.position.copy(worldPts[9]);
    const energy = 1 - openness;
    this.palmCore.scale.setScalar(0.65 + energy * 1.15);
    this.palmMat.opacity = this.handOpacity * (0.25 + energy * 0.65);
  }
}
