import * as THREE from 'three';
import { clamp, lerp } from '../utils/math';

const BONES: ReadonlyArray<[number, number]> = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [17, 18], [18, 19], [19, 20],
  [0, 17],
];

/**
 * Renders a delicate 3D luminous filament skeleton connecting all 21 hand landmarks
 * plus a soft palm energy core (no distracting full-screen webcam background!).
 */
export class HandVisual {
  readonly group = new THREE.Group();

  private readonly skeletonLine: THREE.LineSegments;
  private readonly skelPosAttr: THREE.BufferAttribute;
  private readonly skelMat: THREE.LineBasicMaterial;
  private readonly palmCore: THREE.Mesh;
  private readonly palmMat: THREE.MeshBasicMaterial;
  private handOpacity = 0;

  constructor() {
    const boneCoords = new Float32Array(BONES.length * 2 * 3);
    const skelGeo = new THREE.BufferGeometry();
    this.skelPosAttr = new THREE.BufferAttribute(boneCoords, 3);
    skelGeo.setAttribute('position', this.skelPosAttr);
    this.skelMat = new THREE.LineBasicMaterial({
      color: new THREE.Color(1.3, 1.1, 0.72),
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.skeletonLine = new THREE.LineSegments(skelGeo, this.skelMat);
    this.skeletonLine.frustumCulled = false;
    this.group.add(this.skeletonLine);

    this.palmMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(1.5, 1.28, 0.85),
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.palmCore = new THREE.Mesh(new THREE.SphereGeometry(0.075, 14, 14), this.palmMat);
    this.palmCore.visible = false;
    this.group.add(this.palmCore);
  }

  setAccent(hex: string): void {
    const c = new THREE.Color(hex);
    this.skelMat.color.copy(c).multiplyScalar(1.22);
    this.palmMat.color.copy(c).multiplyScalar(1.42);
  }

  update(
    dt: number,
    camera: THREE.PerspectiveCamera,
    landmarksNdc: Array<{ x: number; y: number; z: number }>,
    openness: number,
  ): void {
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
    this.skelMat.opacity = this.handOpacity * 0.38;

    this.palmCore.position.copy(worldPts[9]);
    const energy = 1 - openness;
    this.palmCore.scale.setScalar(0.6 + energy * 1.15);
    this.palmMat.opacity = this.handOpacity * (0.22 + energy * 0.65);
  }
}
