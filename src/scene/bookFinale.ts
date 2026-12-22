import * as THREE from 'three';
import { clamp, lerp } from '../utils/math';

const TREE_VERTEX = /* glsl */ `
  attribute vec3 aColor;
  attribute float aSeed;
  uniform float uTime;
  uniform float uRise;
  uniform float uPixelRatio;
  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    // Particles spiral upward from the open book spine into a 3D Christmas Tree of Light!
    float ease = uRise * uRise * (3.0 - 2.0 * uRise);
    float swirlAngle = (1.0 - ease) * 4.5 + uTime * 0.38;
    float cs = cos(swirlAngle);
    float sn = sin(swirlAngle);

    vec3 target = position;
    vec3 rotated = vec3(
      target.x * cs - target.z * sn,
      target.y,
      target.x * sn + target.z * cs
    );
    vec3 origin = vec3(0.0, -0.35 + (aSeed - 0.5) * 0.6, 0.12);
    vec3 pos = mix(origin, rotated, ease);
    pos.y += sin(uTime * 1.8 + aSeed * 18.0) * 0.025 * ease;

    vec4 mvPos = modelViewMatrix * vec4(pos, 1.0);
    gl_Position = projectionMatrix * mvPos;

    float twinkle = 0.78 + 0.22 * sin(uTime * 3.6 + aSeed * 31.0);
    gl_PointSize = clamp((17.0 * twinkle * uPixelRatio) / max(-mvPos.z, 1.2), 2.0, 20.0);
    // HDR > 1.15 so Selective UnrealBloomPass creates radiant fairy-light glow!
    vColor = aColor * (1.28 * twinkle);
    vAlpha = clamp(ease * 0.95, 0.0, 1.0);
  }
`;

const TREE_FRAGMENT = /* glsl */ `
  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    float d = length(gl_PointCoord - vec2(0.5));
    if (d > 0.5) discard;
    float core = exp(-d * d * 22.0);
    float halo = smoothstep(0.5, 0.0, d) * 0.55;
    gl_FragColor = vec4(vColor * (1.35 * core + halo), (core + halo * 0.55) * vAlpha);
  }
`;

/**
 * Manages the book spine's delicate golden paper pop-up silhouette (Act II)
 * AND the radiant 3D Christmas Tree of Light blooming from the spine on the final spread (Act III).
 */
export class BookFinale {
  readonly group = new THREE.Group();
  private readonly popupMesh: THREE.Mesh;
  private readonly popupMat: THREE.MeshBasicMaterial;
  private readonly starMesh: THREE.Mesh;
  private readonly starMat: THREE.MeshBasicMaterial;

  private treePoints: THREE.Points | null = null;
  private treeMat: THREE.ShaderMaterial | null = null;

  private popupFold = 0;
  private treeRise = 0;
  private elapsed = 0;
  private pixelRatio = 1;
  private primaryColor = new THREE.Color(0xffd98a);

  constructor() {
    // Delicate golden paper-cut pine silhouette rising from the book spine
    const shape = new THREE.Shape();
    shape.moveTo(0, 0.85);
    shape.lineTo(-0.22, 0.52);
    shape.lineTo(-0.1, 0.52);
    shape.lineTo(-0.32, 0.22);
    shape.lineTo(-0.16, 0.22);
    shape.lineTo(-0.42, -0.05);
    shape.lineTo(0.42, -0.05);
    shape.lineTo(0.16, 0.22);
    shape.lineTo(0.32, 0.22);
    shape.lineTo(0.1, 0.52);
    shape.lineTo(0.22, 0.52);
    shape.closePath();

    const geo = new THREE.ShapeGeometry(shape);
    this.popupMat = new THREE.MeshBasicMaterial({
      color: 0xffd98a,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.72,
    });
    this.popupMesh = new THREE.Mesh(geo, this.popupMat);
    this.popupMesh.position.set(0, -0.15, 0.08);
    this.group.add(this.popupMesh);

    // Radiant crowning HDR star at top of Christmas Tree of Light
    const starShape = new THREE.Shape();
    for (let i = 0; i < 10; i++) {
      const r = i % 2 === 0 ? 0.22 : 0.09;
      const a = (i * Math.PI) / 5 + Math.PI / 2;
      if (i === 0) starShape.moveTo(Math.cos(a) * r, Math.sin(a) * r);
      else starShape.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    starShape.closePath();

    this.starMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(1.65, 1.45, 0.95),
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0,
    });
    this.starMesh = new THREE.Mesh(new THREE.ShapeGeometry(starShape), this.starMat);
    this.starMesh.position.set(0, 2.25, 0.72);
    this.group.add(this.starMesh);
  }

  rebuildTree(count: number, pixelRatio: number, primaryHex: string, photoTints: THREE.Color[]): void {
    this.pixelRatio = pixelRatio;
    this.primaryColor.set(primaryHex);
    this.popupMat.color.copy(this.primaryColor);

    if (this.treePoints) {
      this.treePoints.geometry.dispose();
      this.treeMat?.dispose();
      this.group.remove(this.treePoints);
    }

    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const seeds = new Float32Array(count);

    const palette = photoTints.length > 0 ? photoTints : [this.primaryColor];

    for (let i = 0; i < count; i++) {
      const t = i / count; // 0 = base, 1 = tip
      const spiral = t * Math.PI * 16 + (i % 3) * ((Math.PI * 2) / 3);
      const radius = (1 - t) * 1.15 * (0.86 + 0.24 * Math.sin(t * Math.PI * 7));
      const y = -0.05 + t * 2.22;

      positions[i * 3] = Math.cos(spiral) * radius + (Math.random() - 0.5) * 0.08;
      positions[i * 3 + 1] = y + (Math.random() - 0.5) * 0.05;
      positions[i * 3 + 2] = Math.sin(spiral) * radius + 0.72 + (Math.random() - 0.5) * 0.08;

      // Blend warm champagne gold with real colors extracted from the user's photos!
      const isOrnament = i % 11 === 0;
      const tint = isOrnament
        ? palette[i % palette.length]
        : this.primaryColor.clone().lerp(palette[i % palette.length], 0.32);

      colors[i * 3] = tint.r;
      colors[i * 3 + 1] = tint.g;
      colors[i * 3 + 2] = tint.b;
      seeds[i] = Math.random();
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
    geo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));

    this.treeMat = new THREE.ShaderMaterial({
      vertexShader: TREE_VERTEX,
      fragmentShader: TREE_FRAGMENT,
      uniforms: {
        uTime: { value: this.elapsed },
        uRise: { value: this.treeRise },
        uPixelRatio: { value: this.pixelRatio },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    this.treePoints = new THREE.Points(geo, this.treeMat);
    this.treePoints.frustumCulled = false;
    this.group.add(this.treePoints);
  }

  update(dt: number, bookOpenAmount: number, finaleActive: boolean): void {
    this.elapsed += dt;

    // Origami spine pop-up stands up gracefully on open memory pages, folds down on finale
    const targetPopup = bookOpenAmount > 0.55 && !finaleActive ? 1 : 0;
    this.popupFold = lerp(this.popupFold, targetPopup, clamp(dt * 4.5, 0, 1));
    this.popupMesh.visible = this.popupFold > 0.02;
    this.popupMesh.rotation.x = lerp(-Math.PI * 0.5, 0, this.popupFold);
    this.popupMat.opacity = this.popupFold * 0.65;

    // Final spread: Christmas Tree of Light spirals up from the open spine!
    const targetRise = finaleActive ? 1 : 0;
    this.treeRise = lerp(this.treeRise, targetRise, clamp(dt * 2.2, 0, 1));
    if (this.treeMat) {
      this.treeMat.uniforms.uTime.value = this.elapsed;
      this.treeMat.uniforms.uRise.value = this.treeRise;
    }

    this.starMesh.visible = this.treeRise > 0.2;
    this.starMesh.rotation.z = this.elapsed * 0.6;
    this.starMesh.scale.setScalar(clamp((this.treeRise - 0.25) / 0.75, 0, 1));
    this.starMat.opacity = clamp((this.treeRise - 0.25) / 0.75, 0, 1);
  }
}
