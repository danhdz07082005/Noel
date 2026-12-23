import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { clamp, lerp } from '../utils/math';

const BASE_Y = -1.48;
const TREE_H = 3.08;
const TREE_R = 1.42;
const TIERS = 7;

function pineRadius(h: number, ang: number): number {
  const frac = (h * TIERS) % 1;
  const tierIdx = Math.floor(h * TIERS);
  const boughs = 7 + (TIERS - tierIdx);
  const scallopAmp = 0.09 * clamp((0.92 - h) / 0.25, 0, 1);
  const scallop = 1 - scallopAmp + scallopAmp * Math.cos(ang * boughs + tierIdx * 1.1);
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
  // Place jewels right on the outer shell so they glint cleanly around the sculpted heart!
  const r = lo * (1.01 + Math.random() * 0.04);
  return new THREE.Vector3(dx * r * sc, (dy * r + 0.14) * sc + 0.08, dz * r * sc);
}

function createCandyCaneTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#fff6ee';
  ctx.fillRect(0, 0, 128, 128);
  ctx.fillStyle = '#a52236';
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

// Coordinated Luxury Holiday Palette (Wine Red, Deep Evergreen, Warm Ivory, Antique Bronze-Gold)
const LUXURY_GIFT_SPECS: ReadonlyArray<{
  deg: number;
  dist: number;
  sx: number;
  sy: number;
  sz: number;
  yaw: number;
  box: string;
  ribbon: string;
}> = [
  { deg: 16, dist: 1.24, sx: 0.38, sy: 0.30, sz: 0.36, yaw: 0.35, box: '#7c1622', ribbon: '#d8ae42' },
  { deg: 68, dist: 1.14, sx: 0.34, sy: 0.38, sz: 0.32, yaw: -0.25, box: '#0f3d26', ribbon: '#d8be7e' },
  { deg: 122, dist: 1.28, sx: 0.40, sy: 0.28, sz: 0.36, yaw: 0.58, box: '#b8aa96', ribbon: '#9e162a' },
  { deg: 174, dist: 1.18, sx: 0.34, sy: 0.32, sz: 0.34, yaw: -0.4, box: '#8a5a19', ribbon: '#d8ccb8' },
  { deg: 226, dist: 1.24, sx: 0.38, sy: 0.27, sz: 0.35, yaw: 0.22, box: '#7c1622', ribbon: '#d8be7e' },
  { deg: 280, dist: 1.18, sx: 0.36, sy: 0.35, sz: 0.34, yaw: -0.52, box: '#0f3d26', ribbon: '#d8ae42' },
  { deg: 332, dist: 1.12, sx: 0.32, sy: 0.26, sz: 0.32, yaw: 0.3, box: '#b8aa96', ribbon: '#9e162a' },
];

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
 * Midnight Champagne Luxury 3D PBR Ornaments + RoundedBox Wrapped Gift Boxes + Beveled 3D Star:
 * - Only 3 curated instanced batches (24K Gold spheres, Clearcoat Ruby baubles, Striped Candy Canes)
 *   spaced tastefully in clusters so the 3-layer deep evergreen pine foliage shines clearly!
 * - Zero per-frame GC allocation; 100% locked right-handed +Y rotation.
 */
export class LuxuryOrnaments {
  readonly group = new THREE.Group();

  private readonly candyTex = createCandyCaneTexture();
  private readonly starMesh: THREE.Mesh;
  private readonly starMat: THREE.MeshStandardMaterial;
  private readonly giftsGroup = new THREE.Group();
  private batches: InstancedBatch[] = [];

  private readonly dummy = new THREE.Object3D();
  private readonly tmpTree = new THREE.Vector3();
  private readonly tmpPos = new THREE.Vector3();
  private readonly tmpHeart = new THREE.Vector3();

  constructor() {
    // 1. Crisp 3D Extruded Beveled Gold Star Topper (faceted, never blown out to flat white!)
    const starShape = new THREE.Shape();
    for (let i = 0; i < 10; i++) {
      const r = i % 2 === 0 ? 0.27 : 0.115;
      const a = (i * Math.PI) / 5 + Math.PI / 2;
      if (i === 0) starShape.moveTo(Math.cos(a) * r, Math.sin(a) * r);
      else starShape.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    starShape.closePath();

    const starGeo = new THREE.ExtrudeGeometry(starShape, {
      depth: 0.075,
      bevelEnabled: true,
      bevelThickness: 0.028,
      bevelSize: 0.02,
      bevelSegments: 3,
    });
    starGeo.translate(0, 0, -0.0375);

    this.starMat = new THREE.MeshStandardMaterial({
      color: 0xf0c248,
      emissive: 0xc27e10,
      emissiveIntensity: 0.22,
      metalness: 0.88,
      roughness: 0.24,
      envMapIntensity: 0.95,
    });
    this.starMesh = new THREE.Mesh(starGeo, this.starMat);
    this.starMesh.position.set(0, BASE_Y + 0.16 + TREE_H + 0.14, 0);
    this.group.add(this.starMesh);

    // 2. Seven Beveled Luxury Holiday Gift Boxes with Metallic Ribbons & Bows
    this.buildLuxuryGifts();
    this.group.add(this.giftsGroup);
  }

  private buildLuxuryGifts(): void {
    const bowGeo = new THREE.TorusGeometry(0.048, 0.014, 8, 16);
    for (const g of LUXURY_GIFT_SPECS) {
      const holder = new THREE.Group();
      const radA = (g.deg * Math.PI) / 180;
      holder.position.set(Math.cos(radA) * g.dist, BASE_Y + g.sy * 0.5, Math.sin(radA) * g.dist);
      holder.rotation.y = g.yaw;

      const boxMat = new THREE.MeshStandardMaterial({
        color: g.box,
        roughness: 0.58,
        metalness: 0.06,
        envMapIntensity: 0.42,
      });
      const ribMat = new THREE.MeshStandardMaterial({
        color: g.ribbon,
        roughness: 0.32,
        metalness: 0.68,
        envMapIntensity: 0.72,
      });

      const box = new THREE.Mesh(new RoundedBoxGeometry(g.sx, g.sy, g.sz, 3, 0.02), boxMat);
      holder.add(box);

      const rib1 = new THREE.Mesh(new THREE.BoxGeometry(g.sx + 0.012, g.sy + 0.012, g.sz * 0.16), ribMat);
      const rib2 = new THREE.Mesh(new THREE.BoxGeometry(g.sx * 0.16, g.sy + 0.012, g.sz + 0.012), ribMat);
      holder.add(rib1, rib2);

      const bowL = new THREE.Mesh(bowGeo, ribMat);
      bowL.position.set(-0.04, g.sy * 0.5 + 0.03, 0);
      bowL.rotation.set(0.3, 0.4, 0.5);
      const bowR = new THREE.Mesh(bowGeo, ribMat);
      bowR.position.set(0.04, g.sy * 0.5 + 0.03, 0);
      bowR.rotation.set(0.3, -0.4, -0.5);
      holder.add(bowL, bowR);

      this.giftsGroup.add(holder);
    }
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

    const s = clamp(densityScale, 0.7, 1.25);
    // Curated ~74 tasteful luxury ornaments (clustered with breathing space, zero neon clutter!)
    const goldSphereCount = Math.round(36 * s);
    const rubySphereCount = Math.round(26 * s);
    const caneCount = Math.round(12 * s);

    const sphereGeo = new THREE.SphereGeometry(0.048, 16, 14);
    const caneCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, -0.075, 0),
      new THREE.Vector3(0, 0.04, 0),
      new THREE.Vector3(0.022, 0.074, 0),
      new THREE.Vector3(0.05, 0.058, 0),
    ]);
    const caneGeo = new THREE.TubeGeometry(caneCurve, 14, 0.011, 8, false);

    const goldMat = new THREE.MeshStandardMaterial({
      color: 0xe6be56,
      metalness: 0.95,
      roughness: 0.16,
      envMapIntensity: 1.25,
      emissive: 0x241600,
      emissiveIntensity: 0.05,
    });

    const rubyMat = new THREE.MeshPhysicalMaterial({
      color: 0xa51c34,
      metalness: 0.22,
      roughness: 0.14,
      clearcoat: 1.0,
      clearcoatRoughness: 0.08,
      envMapIntensity: 1.2,
      emissive: 0x200006,
      emissiveIntensity: 0.05,
    });

    const caneMat = new THREE.MeshStandardMaterial({
      map: this.candyTex,
      roughness: 0.38,
      metalness: 0.06,
      envMapIntensity: 0.85,
    });

    const makeItems = (count: number, scaleMin: number, scaleMax: number, ringBias: number): OrnamentDatum[] => {
      const list: OrnamentDatum[] = [];
      for (let i = 0; i < count; i++) {
        const h = 0.08 + Math.pow((i + 0.5) / count, 0.88) * 0.84;
        // Subtle clustering along golden-angle spiral so pine boughs have elegant negative space
        const ang = i * 2.39996 + ringBias + Math.sin(i * 1.7) * 0.28;
        const r = pineRadius(h, ang) * 1.02;
        const treePos = new THREE.Vector3(Math.cos(ang) * r, BASE_Y + 0.16 + h * TREE_H, Math.sin(ang) * r);

        // Strictly behind ALL photo frames (z in [-5.5, -1.7]) so ZERO ornaments ever overlap a photo!
        const th = Math.random() * Math.PI * 2;
        const rXy = 2.2 + Math.random() * 2.8;
        const scatterPos = new THREE.Vector3(
          Math.cos(th) * rXy,
          (Math.random() - 0.5) * 4.2,
          -1.7 - Math.random() * 3.8,
        );

        const heartPos = sampleTaubinSurface(1.52);

        list.push({
          treePos,
          scatterPos,
          heartPos,
          baseScale: scaleMin + Math.random() * (scaleMax - scaleMin),
          spin: new THREE.Vector3(
            (Math.random() - 0.5) * 1.2,
            (Math.random() - 0.5) * 1.2,
            (Math.random() - 0.5) * 1.2,
          ),
          phase: Math.random() * Math.PI * 2,
        });
      }
      return list;
    };

    const addBatch = (geo: THREE.BufferGeometry, mat: THREE.Material, items: OrnamentDatum[]) => {
      const mesh = new THREE.InstancedMesh(geo, mat, items.length);
      mesh.frustumCulled = false;
      this.group.add(mesh);
      this.batches.push({ mesh, items });
    };

    addBatch(sphereGeo, goldMat, makeItems(goldSphereCount, 0.85, 1.22, 0.0));
    addBatch(sphereGeo.clone(), rubyMat, makeItems(rubySphereCount, 0.88, 1.24, 1.5));
    addBatch(caneGeo, caneMat, makeItems(caneCount, 0.9, 1.2, 3.2));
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
    const lub = Math.exp(-Math.pow((bt - 0.14) * 14, 2)) * 0.06;
    const dub = Math.exp(-Math.pow((bt - 0.3) * 16, 2)) * 0.035;
    const beat = 1 + lub + dub;
    const hAngle = Math.sin(elapsed * 0.42) * 0.34;
    const hcs = Math.cos(hAngle);
    const hsn = Math.sin(hAngle);

    const tcs = Math.cos(treeSpin);
    const tsn = Math.sin(treeSpin);
    const treeForm = showAlpha * (1 - openEase) * (1 - heartEase);

    // Solid Luxury Gift Boxes rotate in 100% lockstep with the tree
    this.giftsGroup.visible = treeForm > 0.04;
    this.giftsGroup.rotation.y = treeSpin;
    this.giftsGroup.scale.setScalar(clamp(treeForm, 0.001, 1));

    // Extruded Beveled 3D Star cleanly hides whenever entering Heart/Explode (zero stray center dot!)
    const starVis = treeForm * clamp((buildTime - 0.45) / 0.45, 0, 1);
    this.starMesh.visible = starVis > 0.08 && heartAmt < 0.12;
    this.starMesh.scale.setScalar(clamp(starVis, 0.001, 1) * (1 + Math.sin(elapsed * 2.6) * 0.04));
    this.starMesh.rotation.y = treeSpin;

    const globalScale = clamp(showAlpha, 0, 1);
    for (let bi = 0; bi < this.batches.length; bi++) {
      const batch = this.batches[bi];
      const items = batch.items;
      // During HEART, keep subtle gleaming 24K gold & ruby baubles without breaking silhouette!
      const heartScaleMul = bi < 2 ? 0.52 : 0.0;

      for (let i = 0; i < items.length; i++) {
        const it = items[i];

        this.tmpTree.set(
          it.treePos.x * tcs + it.treePos.z * tsn,
          it.treePos.y,
          -it.treePos.x * tsn + it.treePos.z * tcs,
        );

        this.tmpPos.lerpVectors(this.tmpTree, it.scatterPos, openEase);
        if (openEase > 0.01) {
          this.tmpPos.y += Math.sin(elapsed * 0.9 + it.phase) * 0.14 * openEase;
        }

        if (heartEase > 0.005) {
          this.tmpHeart.set(
            (it.heartPos.x * hcs + it.heartPos.z * hsn) * beat,
            it.heartPos.y * beat,
            (-it.heartPos.x * hsn + it.heartPos.z * hcs) * beat,
          );
          this.tmpPos.lerp(this.tmpHeart, heartEase);
        }

        this.dummy.position.copy(this.tmpPos);
        if (openEase > 0.15) {
          this.dummy.rotation.set(elapsed * it.spin.x, elapsed * it.spin.y, elapsed * it.spin.z);
        } else {
          this.dummy.rotation.set(0, treeSpin + it.phase, 0);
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
