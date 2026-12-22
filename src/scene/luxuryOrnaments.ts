import * as THREE from 'three';
import { clamp, lerp } from '../utils/math';

const BASE_Y = -1.64;
const TREE_H = 3.35;
const TREE_R = 1.54;
const TIERS = 7;

function pineRadius(h: number, ang: number): number {
  const frac = (h * TIERS) % 1;
  const tierIdx = Math.floor(h * TIERS);
  const boughs = 7 + (TIERS - tierIdx);
  const scallop = 0.91 + 0.09 * Math.cos(ang * boughs + tierIdx * 1.1);
  return TREE_R * Math.pow(1 - h, 0.92) * (0.58 + 0.42 * (1 - frac)) * scallop;
}

function taubinHeart(x: number, y: number, z: number): number {
  const a = x * x + 2.25 * z * z + y * y - 1;
  return a * a * a - x * x * y * y * y - 0.1125 * z * z * y * y * y;
}

function sampleTaubinSurface(sc: number): THREE.Vector3 {
  const u = Math.random() * 2 - 1;
  const phi = Math.random() * Math.PI * 2;
  const sinT = Math.sqrt(Math.max(0, 1 - u * u));
  const dx = sinT * Math.cos(phi);
  const dy = u;
  const dz = sinT * Math.sin(phi) * 0.66;

  let lo = 0;
  let hi = 1.48;
  for (let it = 0; it < 9; it++) {
    const mid = (lo + hi) * 0.5;
    if (taubinHeart(dx * mid, dy * mid + 0.14, dz * mid) <= 0) lo = mid;
    else hi = mid;
  }
  const r = lo * (0.94 + Math.random() * 0.07);
  return new THREE.Vector3(dx * r * sc, (dy * r + 0.14) * sc + 0.05, dz * r * sc);
}

function createCandyCaneTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#fff9f5';
  ctx.fillRect(0, 0, 128, 128);
  ctx.fillStyle = '#c81224';
  ctx.beginPath();
  for (let i = -128; i < 256; i += 32) {
    ctx.moveTo(i, 0);
    ctx.lineTo(i + 32, 128);
    ctx.lineTo(i + 15, 128);
    ctx.lineTo(i - 17, 0);
  }
  ctx.fill();
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  return tex;
}

interface OrnamentDatum {
  treePos: THREE.Vector3;
  scatterPos: THREE.Vector3;
  heartPos: THREE.Vector3;
  baseScale: number;
  spin: THREE.Vector3;
  phase: number;
}

interface InstancedBatch {
  mesh: THREE.InstancedMesh;
  items: OrnamentDatum[];
}

/**
 * Luxury 3D PBR InstancedMesh Ornaments + Extruded Beveled 3D Gold Star:
 * - Mirror-Gold Metallic Spheres (metalness: 1.0, roughness: 0.12)
 * - Glossy Clearcoat Ruby Baubles (clearcoat: 1.0)
 * - Multi-Color Metallic Gift Cubes (emerald / gold / ruby / sapphire)
 * - Procedural Striped 3D Candy Canes (TubeGeometry)
 * All rendered in just 4 GPU instanced draw calls + 1 beveled 3D star mesh!
 */
export class LuxuryOrnaments {
  readonly group = new THREE.Group();

  private readonly candyTex = createCandyCaneTexture();
  private readonly starMesh: THREE.Mesh;
  private readonly starMat: THREE.MeshStandardMaterial;
  private batches: InstancedBatch[] = [];

  // Reusable scratch objects (zero per-frame GC allocation!)
  private readonly dummy = new THREE.Object3D();
  private readonly tmpTree = new THREE.Vector3();
  private readonly tmpPos = new THREE.Vector3();
  private readonly tmpHeart = new THREE.Vector3();

  constructor() {
    // Real 3D Extruded Beveled Gold Star Topper
    const starShape = new THREE.Shape();
    for (let i = 0; i < 10; i++) {
      const r = i % 2 === 0 ? 0.34 : 0.145;
      const a = (i * Math.PI) / 5 + Math.PI / 2;
      if (i === 0) starShape.moveTo(Math.cos(a) * r, Math.sin(a) * r);
      else starShape.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    starShape.closePath();

    const starGeo = new THREE.ExtrudeGeometry(starShape, {
      depth: 0.09,
      bevelEnabled: true,
      bevelThickness: 0.035,
      bevelSize: 0.025,
      bevelSegments: 3,
    });
    starGeo.center();

    this.starMat = new THREE.MeshStandardMaterial({
      color: 0xffd562,
      emissive: 0xffa820,
      emissiveIntensity: 0.58,
      metalness: 0.92,
      roughness: 0.16,
      envMapIntensity: 1.35,
    });
    this.starMesh = new THREE.Mesh(starGeo, this.starMat);
    this.starMesh.position.set(0, BASE_Y + TREE_H + 0.24, 0);
    this.group.add(this.starMesh);
  }

  private clearBatches(): void {
    for (const b of this.batches) {
      b.mesh.geometry.dispose();
      if (Array.isArray(b.mesh.material)) b.mesh.material.forEach((m) => m.dispose());
      else b.mesh.material.dispose();
      this.group.remove(b.mesh);
    }
    this.batches = [];
  }

  rebuild(densityScale: number): void {
    this.clearBatches();

    const s = clamp(densityScale, 0.55, 1.35);
    const goldSphereCount = Math.round(150 * s);
    const rubySphereCount = Math.round(115 * s);
    const cubeCount = Math.round(105 * s);
    const caneCount = Math.round(42 * s);

    const sphereGeo = new THREE.SphereGeometry(0.064, 16, 14);
    const cubeGeo = new THREE.BoxGeometry(0.078, 0.078, 0.078);
    const caneCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, -0.095, 0),
      new THREE.Vector3(0, 0.05, 0),
      new THREE.Vector3(0.028, 0.092, 0),
      new THREE.Vector3(0.064, 0.072, 0),
    ]);
    const caneGeo = new THREE.TubeGeometry(caneCurve, 14, 0.015, 8, false);

    const goldMat = new THREE.MeshStandardMaterial({
      color: 0xf5c43d,
      metalness: 0.96,
      roughness: 0.16,
      envMapIntensity: 1.35,
      emissive: 0x3a2600,
      emissiveIntensity: 0.14,
    });

    const rubyMat = new THREE.MeshPhysicalMaterial({
      color: 0xb80c22,
      metalness: 0.22,
      roughness: 0.14,
      clearcoat: 1.0,
      clearcoatRoughness: 0.08,
      envMapIntensity: 1.25,
      emissive: 0x2e0008,
      emissiveIntensity: 0.14,
    });

    const cubeMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      metalness: 0.68,
      roughness: 0.24,
      envMapIntensity: 1.2,
      emissive: 0x0e0a04,
      emissiveIntensity: 0.12,
    });

    const caneMat = new THREE.MeshStandardMaterial({
      map: this.candyTex,
      roughness: 0.35,
      metalness: 0.08,
      envMapIntensity: 0.9,
    });

    const makeItems = (count: number, scaleMin: number, scaleMax: number, ringBias: number): OrnamentDatum[] => {
      const list: OrnamentDatum[] = [];
      for (let i = 0; i < count; i++) {
        // Golden-angle spiral distribution on the 7-tier pine surface
        const h = 0.04 + Math.pow((i + 0.5) / count, 0.88) * 0.91;
        const ang = i * 2.39996 + ringBias;
        const r = pineRadius(h, ang) * (0.94 + Math.random() * 0.13);
        const treePos = new THREE.Vector3(Math.cos(ang) * r, BASE_Y + 0.18 + h * TREE_H, Math.sin(ang) * r);

        // Wide luxury galaxy scatter sphere
        const th = Math.random() * Math.PI * 2;
        const ph = Math.acos(2 * Math.random() - 1);
        const rScat = 2.4 + Math.random() * 2.8;
        const scatterPos = new THREE.Vector3(
          rScat * Math.sin(ph) * Math.cos(th),
          rScat * Math.cos(ph) * 0.78,
          rScat * Math.sin(ph) * Math.sin(th),
        );

        // Exact sculpted Taubin 3D Heart shell so ornaments form a Jeweled 3D Heart!
        const heartPos = sampleTaubinSurface(1.58);

        list.push({
          treePos,
          scatterPos,
          heartPos,
          baseScale: scaleMin + Math.random() * (scaleMax - scaleMin),
          spin: new THREE.Vector3(
            (Math.random() - 0.5) * 1.4,
            (Math.random() - 0.5) * 1.4,
            (Math.random() - 0.5) * 1.4,
          ),
          phase: Math.random() * Math.PI * 2,
        });
      }
      return list;
    };

    const addBatch = (
      geo: THREE.BufferGeometry,
      mat: THREE.Material,
      items: OrnamentDatum[],
      palette?: THREE.Color[],
    ) => {
      const mesh = new THREE.InstancedMesh(geo, mat, items.length);
      mesh.frustumCulled = false;
      if (palette) {
        for (let i = 0; i < items.length; i++) {
          mesh.setColorAt(i, palette[i % palette.length]);
        }
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      }
      this.group.add(mesh);
      this.batches.push({ mesh, items });
    };

    addBatch(sphereGeo, goldMat, makeItems(goldSphereCount, 0.72, 1.32, 0.0));
    addBatch(sphereGeo.clone(), rubyMat, makeItems(rubySphereCount, 0.78, 1.38, 1.4));
    addBatch(
      cubeGeo,
      cubeMat,
      makeItems(cubeCount, 0.75, 1.35, 2.7),
      [
        new THREE.Color('#0c6e38'),
        new THREE.Color('#ffd866'),
        new THREE.Color('#cc1c34'),
        new THREE.Color('#2d6ae6'),
        new THREE.Color('#9c56e8'),
      ],
    );
    addBatch(caneGeo, caneMat, makeItems(caneCount, 0.9, 1.35, 4.1));
  }

  update(
    elapsed: number,
    showAlpha: number,
    morphOpen: number,
    heartAmt: number,
    treeSpin: number,
    buildTime: number,
  ): void {
    const visible = showAlpha > 0.02;
    this.group.visible = visible;
    if (!visible) return;

    const openEase = morphOpen * morphOpen * (3 - 2 * morphOpen);
    const heartEase = heartAmt * heartAmt * (3 - 2 * heartAmt);

    // Realistic lub-dub heartbeat & gentle sway matching the particle heart
    const bt = (elapsed * 1.15) % 1;
    const lub = Math.exp(-Math.pow((bt - 0.14) * 14, 2)) * 0.065;
    const dub = Math.exp(-Math.pow((bt - 0.3) * 16, 2)) * 0.038;
    const beat = 1 + lub + dub;
    const hAngle = Math.sin(elapsed * 0.42) * 0.36;
    const hcs = Math.cos(hAngle);
    const hsn = Math.sin(hAngle);

    const tcs = Math.cos(treeSpin);
    const tsn = Math.sin(treeSpin);

    // Animate Extruded Beveled 3D Star Topper
    const starVis = showAlpha * (1 - openEase) * (1 - heartEase) * clamp((buildTime - 0.45) / 0.45, 0, 1);
    this.starMesh.visible = starVis > 0.05;
    this.starMesh.scale.setScalar(clamp(starVis, 0.001, 1) * (1 + Math.sin(elapsed * 3.0) * 0.06));
    this.starMesh.rotation.y = elapsed * 0.85;
    this.starMesh.rotation.z = Math.sin(elapsed * 1.2) * 0.08;

    // Update all 4 GPU InstancedMeshes with zero allocations
    const globalScale = clamp(showAlpha, 0, 1);
    for (let bi = 0; bi < this.batches.length; bi++) {
      const batch = this.batches[bi];
      const items = batch.items;
      // Slightly shrink candy canes & emerald cubes during Heart so ruby+gold spheres shine brightest!
      const heartScaleMul = bi === 0 || bi === 1 ? 0.72 : 0.36;

      for (let i = 0; i < items.length; i++) {
        const it = items[i];

        // Rotated tree position
        this.tmpTree.set(
          it.treePos.x * tcs - it.treePos.z * tsn,
          it.treePos.y,
          it.treePos.x * tsn + it.treePos.z * tcs,
        );

        // Interpolate Tree -> Scatter
        this.tmpPos.lerpVectors(this.tmpTree, it.scatterPos, openEase);
        if (openEase > 0.01) {
          this.tmpPos.y += Math.sin(elapsed * 0.9 + it.phase) * 0.16 * openEase;
        }

        // Interpolate -> Jeweled 3D Heart
        if (heartEase > 0.005) {
          this.tmpHeart.set(
            (it.heartPos.x * hcs - it.heartPos.z * hsn) * beat,
            it.heartPos.y * beat,
            (it.heartPos.x * hsn + it.heartPos.z * hcs) * beat,
          );
          this.tmpPos.lerp(this.tmpHeart, heartEase);
        }

        this.dummy.position.copy(this.tmpPos);
        if (openEase > 0.15) {
          this.dummy.rotation.set(
            elapsed * it.spin.x,
            elapsed * it.spin.y,
            elapsed * it.spin.z,
          );
        } else {
          this.dummy.rotation.set(
            Math.sin(elapsed * 0.7 + it.phase) * 0.12,
            treeSpin + it.phase,
            Math.cos(elapsed * 0.6 + it.phase) * 0.12,
          );
        }

        const sc = it.baseScale * globalScale * lerp(1.0, heartScaleMul, heartEase);
        this.dummy.scale.setScalar(Math.max(0.0001, sc));
        this.dummy.updateMatrix();
        batch.mesh.setMatrixAt(i, this.dummy.matrix);
      }
      batch.mesh.instanceMatrix.needsUpdate = true;
    }
  }
}
