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
  const r = lo * (0.95 + Math.random() * 0.05);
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

const SOLID_GIFT_SPECS: ReadonlyArray<{
  deg: number;
  dist: number;
  sx: number;
  sy: number;
  sz: number;
  yaw: number;
  box: string;
  ribbon: string;
}> = [
  { deg: 15, dist: 1.38, sx: 0.44, sy: 0.36, sz: 0.42, yaw: 0.35, box: '#c41e3a', ribbon: '#f5c842' },
  { deg: 68, dist: 1.26, sx: 0.38, sy: 0.46, sz: 0.36, yaw: -0.25, box: '#147a42', ribbon: '#e62e3d' },
  { deg: 122, dist: 1.44, sx: 0.48, sy: 0.34, sz: 0.42, yaw: 0.58, box: '#2252b8', ribbon: '#f5c842' },
  { deg: 175, dist: 1.32, sx: 0.40, sy: 0.38, sz: 0.38, yaw: -0.4, box: '#7e3cb8', ribbon: '#f5c842' },
  { deg: 228, dist: 1.40, sx: 0.44, sy: 0.32, sz: 0.40, yaw: 0.22, box: '#d8721e', ribbon: '#fff0c2' },
  { deg: 282, dist: 1.34, sx: 0.42, sy: 0.42, sz: 0.40, yaw: -0.52, box: '#b81848', ribbon: '#f5c842' },
  { deg: 332, dist: 1.24, sx: 0.36, sy: 0.30, sz: 0.36, yaw: 0.3, box: '#d8a628', ribbon: '#c41e3a' },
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
 * Refined, Tasteful Luxury 3D PBR Ornaments + Solid Wrapped Gift Boxes + Beveled 3D Star:
 * - Kept sleek & well-spaced so the lush deep emerald 7-tier pine foliage is the star!
 * - Uses 100% unified right-handed +Y rotation (x' = x*cs + z*sn, z' = -x*sn + z*cs) so
 *   tree needles, ornaments, gift boxes, photos, and top star rotate in perfect lockstep!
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
    // 1. Crisp 3D Extruded Beveled Gold Star Topper
    const starShape = new THREE.Shape();
    for (let i = 0; i < 10; i++) {
      const r = i % 2 === 0 ? 0.30 : 0.125;
      const a = (i * Math.PI) / 5 + Math.PI / 2;
      if (i === 0) starShape.moveTo(Math.cos(a) * r, Math.sin(a) * r);
      else starShape.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    starShape.closePath();

    const starGeo = new THREE.ExtrudeGeometry(starShape, {
      depth: 0.08,
      bevelEnabled: true,
      bevelThickness: 0.03,
      bevelSize: 0.022,
      bevelSegments: 3,
    });
    // Center strictly along Z only so geometric star origin stays dead-center at (0, 0, 0)!
    starGeo.translate(0, 0, -0.04);

    this.starMat = new THREE.MeshStandardMaterial({
      color: 0xffd250,
      emissive: 0xffa618,
      emissiveIntensity: 0.42,
      metalness: 0.92,
      roughness: 0.18,
      envMapIntensity: 1.25,
    });
    this.starMesh = new THREE.Mesh(starGeo, this.starMat);
    // Seated dead-center directly on top of the cone apex (BASE_Y + 0.18 + TREE_H)
    this.starMesh.position.set(0, BASE_Y + 0.18 + TREE_H + 0.14, 0);
    this.group.add(this.starMesh);

    // 2. Seven Solid 3D Wrapped Gift Boxes with Crisp Metallic Cross Ribbons around the base!
    this.buildSolidGifts();
    this.group.add(this.giftsGroup);
  }

  private buildSolidGifts(): void {
    const bowGeo = new THREE.TorusGeometry(0.055, 0.016, 8, 16);
    for (const g of SOLID_GIFT_SPECS) {
      const holder = new THREE.Group();
      const radA = (g.deg * Math.PI) / 180;
      holder.position.set(Math.cos(radA) * g.dist, BASE_Y + g.sy * 0.5, Math.sin(radA) * g.dist);
      holder.rotation.y = g.yaw;

      const boxMat = new THREE.MeshStandardMaterial({
        color: g.box,
        roughness: 0.38,
        metalness: 0.18,
        envMapIntensity: 0.9,
      });
      const ribMat = new THREE.MeshStandardMaterial({
        color: g.ribbon,
        roughness: 0.22,
        metalness: 0.78,
        envMapIntensity: 1.25,
      });

      const box = new THREE.Mesh(new THREE.BoxGeometry(g.sx, g.sy, g.sz), boxMat);
      holder.add(box);

      // Cross ribbons wrapping cleanly around all 4 sides + top
      const rib1 = new THREE.Mesh(new THREE.BoxGeometry(g.sx + 0.014, g.sy + 0.014, g.sz * 0.18), ribMat);
      const rib2 = new THREE.Mesh(new THREE.BoxGeometry(g.sx * 0.18, g.sy + 0.014, g.sz + 0.014), ribMat);
      holder.add(rib1, rib2);

      // Little 3D ribbon bow loops on top
      const bowL = new THREE.Mesh(bowGeo, ribMat);
      bowL.position.set(-0.045, g.sy * 0.5 + 0.035, 0);
      bowL.rotation.set(0.3, 0.4, 0.5);
      const bowR = new THREE.Mesh(bowGeo, ribMat);
      bowR.position.set(0.045, g.sy * 0.5 + 0.035, 0);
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

    const s = clamp(densityScale, 0.65, 1.3);
    // Tasteful, well-spaced counts so rich emerald green pine foliage stays clearly visible!
    const goldSphereCount = Math.round(46 * s);
    const rubySphereCount = Math.round(38 * s);
    const jewelCubeCount = Math.round(22 * s);
    const caneCount = Math.round(18 * s);

    const sphereGeo = new THREE.SphereGeometry(0.052, 16, 14);
    const cubeGeo = new THREE.BoxGeometry(0.062, 0.062, 0.062);
    const caneCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, -0.085, 0),
      new THREE.Vector3(0, 0.045, 0),
      new THREE.Vector3(0.025, 0.082, 0),
      new THREE.Vector3(0.056, 0.064, 0),
    ]);
    const caneGeo = new THREE.TubeGeometry(caneCurve, 14, 0.013, 8, false);

    const goldMat = new THREE.MeshStandardMaterial({
      color: 0xeeb82c,
      metalness: 0.94,
      roughness: 0.18,
      envMapIntensity: 1.15,
      emissive: 0x261800,
      emissiveIntensity: 0.06,
    });

    const rubyMat = new THREE.MeshPhysicalMaterial({
      color: 0xb00a20,
      metalness: 0.2,
      roughness: 0.15,
      clearcoat: 1.0,
      clearcoatRoughness: 0.08,
      envMapIntensity: 1.1,
      emissive: 0x220006,
      emissiveIntensity: 0.06,
    });

    const cubeMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      metalness: 0.65,
      roughness: 0.26,
      envMapIntensity: 1.0,
      emissive: 0x0a0804,
      emissiveIntensity: 0.05,
    });

    const caneMat = new THREE.MeshStandardMaterial({
      map: this.candyTex,
      roughness: 0.38,
      metalness: 0.06,
      envMapIntensity: 0.8,
    });

    const makeItems = (count: number, scaleMin: number, scaleMax: number, ringBias: number): OrnamentDatum[] => {
      const list: OrnamentDatum[] = [];
      for (let i = 0; i < count; i++) {
        const h = 0.08 + Math.pow((i + 0.5) / count, 0.88) * 0.84;
        const ang = i * 2.39996 + ringBias;
        const r = pineRadius(h, ang) * 1.03;
        const treePos = new THREE.Vector3(Math.cos(ang) * r, BASE_Y + 0.18 + h * TREE_H, Math.sin(ang) * r);

        // Keep scattered 3D ornaments strictly BEHIND the photos (z <= -0.3) so they NEVER block faces!
        const th = Math.random() * Math.PI * 2;
        const rXy = 1.9 + Math.random() * 2.8;
        const scatterPos = new THREE.Vector3(
          Math.cos(th) * rXy,
          (Math.random() - 0.5) * 4.4,
          -0.4 - Math.random() * 3.4,
        );

        const heartPos = sampleTaubinSurface(1.58);

        list.push({
          treePos,
          scatterPos,
          heartPos,
          baseScale: scaleMin + Math.random() * (scaleMax - scaleMin),
          spin: new THREE.Vector3(
            (Math.random() - 0.5) * 1.3,
            (Math.random() - 0.5) * 1.3,
            (Math.random() - 0.5) * 1.3,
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

    addBatch(sphereGeo, goldMat, makeItems(goldSphereCount, 0.85, 1.25, 0.0));
    addBatch(sphereGeo.clone(), rubyMat, makeItems(rubySphereCount, 0.88, 1.28, 1.4));
    addBatch(
      cubeGeo,
      cubeMat,
      makeItems(jewelCubeCount, 0.8, 1.2, 2.7),
      [
        new THREE.Color('#2874f0'),
        new THREE.Color('#f0c238'),
        new THREE.Color('#c81c36'),
        new THREE.Color('#9c56e8'),
      ],
    );
    addBatch(caneGeo, caneMat, makeItems(caneCount, 0.9, 1.25, 4.1));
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

    // Unified right-handed +Y rotation matching Three.js Object3D.rotation.y = +treeSpin!
    const tcs = Math.cos(treeSpin);
    const tsn = Math.sin(treeSpin);

    const treeForm = showAlpha * (1 - openEase) * (1 - heartEase);

    // Solid 3D Gift Boxes rotate in 100% lockstep with the tree!
    this.giftsGroup.visible = treeForm > 0.04;
    this.giftsGroup.rotation.y = treeSpin;
    this.giftsGroup.scale.setScalar(clamp(treeForm, 0.001, 1));

    // Extruded Beveled 3D Star rotates in 100% lockstep with the tree!
    const starVis = treeForm * clamp((buildTime - 0.45) / 0.45, 0, 1);
    this.starMesh.visible = starVis > 0.05;
    this.starMesh.scale.setScalar(clamp(starVis, 0.001, 1) * (1 + Math.sin(elapsed * 2.8) * 0.05));
    this.starMesh.rotation.y = treeSpin;

    const globalScale = clamp(showAlpha, 0, 1);
    for (let bi = 0; bi < this.batches.length; bi++) {
      const batch = this.batches[bi];
      const items = batch.items;
      // During HEART, keep ONLY sleek gold & ruby spheres; hide blue/purple cubes & candy canes cleanly!
      const heartScaleMul = bi === 0 || bi === 1 ? 0.65 : 0.0;

      for (let i = 0; i < items.length; i++) {
        const it = items[i];

        // Exact right-handed +Y rotation: x' = x*cos + z*sin, z' = -x*sin + z*cos
        this.tmpTree.set(
          it.treePos.x * tcs + it.treePos.z * tsn,
          it.treePos.y,
          -it.treePos.x * tsn + it.treePos.z * tcs,
        );

        this.tmpPos.lerpVectors(this.tmpTree, it.scatterPos, openEase);
        if (openEase > 0.01) {
          this.tmpPos.y += Math.sin(elapsed * 0.9 + it.phase) * 0.16 * openEase;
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
