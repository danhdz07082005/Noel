import * as THREE from 'three';
import {
  ART_STYLES,
  PALETTES,
  QUALITY_PRESETS,
  type ArtStyle,
  type ArtistControl,
  type GiftConfig,
  type PaletteId,
  type QualityTier,
} from '../types';
import { clamp, lerp } from '../utils/math';

const CARD_VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

/**
 * Pure GPU artistic renderer: preserves 100% of original photo detail while stylizing into:
 * 0 = Luminous Hand-Drawn Sketch (Sobel ink + cross-hatching + live draw sweep)
 * 1 = Fast 4-Quadrant Kuwahara Painterly (oil/watercolor brush strokes)
 * 2 = Crisp Noel Pixel Art mosaic
 */
const CARD_FRAGMENT = /* glsl */ `
  uniform sampler2D uTex;
  uniform vec2 uTexel;
  uniform int uStyle;
  uniform float uStroke;
  uniform float uDrawProgress;
  uniform float uTime;
  uniform float uFocus;
  uniform vec3 uPrimary;
  uniform vec3 uSecondary;
  uniform vec3 uPaper;
  uniform vec2 uBrushUv;
  uniform float uBrushGlow;

  varying vec2 vUv;

  float luma(vec3 c) {
    return dot(c, vec3(0.299, 0.587, 0.114));
  }

  vec3 sampleSketch(vec2 uv) {
    vec2 t = uTexel * 1.15;
    float tl = luma(texture2D(uTex, uv + vec2(-t.x,  t.y)).rgb);
    float tc = luma(texture2D(uTex, uv + vec2( 0.0,  t.y)).rgb);
    float tr = luma(texture2D(uTex, uv + vec2( t.x,  t.y)).rgb);
    float ml = luma(texture2D(uTex, uv + vec2(-t.x,  0.0)).rgb);
    float mc = luma(texture2D(uTex, uv).rgb);
    float mr = luma(texture2D(uTex, uv + vec2( t.x,  0.0)).rgb);
    float bl = luma(texture2D(uTex, uv + vec2(-t.x, -t.y)).rgb);
    float bc = luma(texture2D(uTex, uv + vec2( 0.0, -t.y)).rgb);
    float br = luma(texture2D(uTex, uv + vec2( t.x, -t.y)).rgb);

    float gx = -tl - 2.0 * ml - bl + tr + 2.0 * mr + br;
    float gy = -tl - 2.0 * tc - tr + bl + 2.0 * bc + br;
    float edge = clamp(length(vec2(gx, gy)) * 1.75 * uStroke, 0.0, 1.0);

    // Subtle paper grain + diagonal hand-drawn cross-hatching in shadows
    vec2 px = uv * vec2(260.0, 325.0);
    float hatchA = smoothstep(0.35, 0.85, sin((px.x + px.y) * 1.55) * 0.5 + 0.5);
    float hatchB = smoothstep(0.42, 0.88, sin((px.x - px.y) * 1.35) * 0.5 + 0.5);
    float shadowMask = clamp(1.0 - mc * 1.25, 0.0, 1.0);
    float hatch = mix(1.0, 0.68 + 0.32 * hatchA * mix(1.0, hatchB, shadowMask), shadowMask * 0.55 * uStroke);

    vec3 orig = texture2D(uTex, uv).rgb;
    vec3 warmOrig = mix(vec3(mc), orig, 0.82) * hatch;
    vec3 glowInk = mix(uSecondary, uPrimary, 0.72) * (0.95 + 0.25 * uFocus);

    // Live drawing sweep: edges sketch in first, then full painted shading fills behind!
    float diag = (uv.x * 0.65 + (1.0 - uv.y) * 0.75) / 1.4;
    float sketchReveal = smoothstep(diag - 0.14, diag + 0.04, uDrawProgress * 1.18);
    float fillReveal = smoothstep(diag + 0.02, diag + 0.26, uDrawProgress * 1.22);
    float penHead = exp(-pow((diag - uDrawProgress * 1.12) * 14.0, 2.0)) * step(uDrawProgress, 0.98);

    vec3 outlineOnly = mix(uPaper, glowInk, edge * 1.15);
    vec3 shaded = mix(warmOrig, glowInk, edge * 0.68);
    vec3 col = mix(uPaper, outlineOnly, sketchReveal);
    col = mix(col, shaded, fillReveal);
    col += uPrimary * penHead * (0.35 + edge * 0.9);
    return col;
  }

  vec3 samplePainterly(vec2 uv) {
    // Fast 4-quadrant Kuwahara filter (16 samples total -> 60fps on integrated GPUs)
    vec3 mean[4];
    vec3 sq[4];
    vec2 offsets[4];
    offsets[0] = vec2(-1.0, -1.0);
    offsets[1] = vec2( 1.0, -1.0);
    offsets[2] = vec2(-1.0,  1.0);
    offsets[3] = vec2( 1.0,  1.0);

    vec2 stepUv = uTexel * (1.2 + uStroke * 1.1);
    for (int q = 0; q < 4; q++) {
      vec3 m = vec3(0.0);
      vec3 s = vec3(0.0);
      for (int y = 0; y < 2; y++) {
        for (int x = 0; x < 2; x++) {
          vec2 d = offsets[q] * vec2(float(x) + 0.5, float(y) + 0.5) * stepUv;
          vec3 c = texture2D(uTex, uv + d).rgb;
          m += c;
          s += c * c;
        }
      }
      mean[q] = m * 0.25;
      sq[q] = abs(s * 0.25 - mean[q] * mean[q]);
    }

    vec3 best = mean[0];
    float minVar = 100.0;
    for (int q = 0; q < 4; q++) {
      float v = sq[q].r + sq[q].g + sq[q].b;
      if (v < minVar) {
        minVar = v;
        best = mean[q];
      }
    }

    // Soft canvas weave + warm golden contour kiss
    float weave = 0.96 + 0.04 * sin(uv.x * 220.0) * sin(uv.y * 220.0);
    float diag = (uv.x * 0.55 + (1.0 - uv.y) * 0.8) / 1.35;
    float reveal = smoothstep(diag - 0.12, diag + 0.16, uDrawProgress * 1.2);
    return mix(uPaper, best * weave * 1.05, reveal);
  }

  vec3 samplePixel(vec2 uv) {
    float cols = mix(96.0, 54.0, clamp((uStroke - 0.4) / 1.2, 0.0, 1.0));
    vec2 grid = vec2(cols, floor(cols * 1.25));
    vec2 cell = floor(uv * grid);
    vec2 snapped = (cell + 0.5) / grid;
    vec2 f = fract(uv * grid);

    vec3 col = texture2D(uTex, snapped).rgb;
    // Slight warm posterize for crisp retro pixel art
    col = floor(col * 14.0 + 0.5) / 14.0;
    float gridLine = smoothstep(0.0, 0.08, f.x) * smoothstep(0.0, 0.08, f.y)
                   * smoothstep(0.0, 0.08, 1.0 - f.x) * smoothstep(0.0, 0.08, 1.0 - f.y);
    col *= mix(0.86, 1.04, gridLine);

    float diag = (snapped.x * 0.6 + (1.0 - snapped.y) * 0.7) / 1.3;
    float reveal = smoothstep(diag - 0.08, diag + 0.08, uDrawProgress * 1.15);
    return mix(uPaper, col, reveal);
  }

  void main() {
    vec3 art;
    if (uStyle == 1) art = samplePainterly(vUv);
    else if (uStyle == 2) art = samplePixel(vUv);
    else art = sampleSketch(vUv);

    // Interactive fingertip light-brush kiss on hovered card
    float brushDist = length((vUv - uBrushUv) * vec2(1.0, 1.25));
    float brushSpot = exp(-brushDist * brushDist * 14.0) * uBrushGlow;
    art += uPrimary * brushSpot * 0.28;

    // Delicate glowing art frame border
    vec2 edge = min(vUv, 1.0 - vUv);
    float border = 1.0 - smoothstep(0.012, 0.022, min(edge.x, edge.y));
    float innerRim = (1.0 - smoothstep(0.028, 0.036, min(edge.x, edge.y))) * smoothstep(0.02, 0.028, min(edge.x, edge.y));
    vec3 frameColor = mix(uSecondary, uPrimary, 0.65 + 0.35 * sin(uTime * 1.5 + vUv.x * 4.0));
    art = mix(art, frameColor * (1.0 + uFocus * 0.45), border * 0.92 + innerRim * 0.35);

    // Soft rounded corners
    vec2 corner = max(abs(vUv - 0.5) - vec2(0.465, 0.465), 0.0);
    float alpha = 1.0 - smoothstep(0.026, 0.036, length(corner));
    if (alpha < 0.02) discard;

    gl_FragColor = vec4(art, alpha * mix(0.84, 1.0, uFocus));
  }
`;

const SNOW_VERTEX = /* glsl */ `
  attribute float aSeed;
  uniform float uTime;
  uniform float uPixelRatio;
  uniform float uBurst;
  varying float vOpacity;

  void main() {
    vec3 p = position;
    float speed = 0.22 + fract(aSeed * 5.7) * 0.32 + uBurst * 1.4;
    p.y = mod(p.y - uTime * speed + 6.0, 12.0) - 6.0;
    p.x += sin(uTime * 0.55 + aSeed * 18.0) * (0.25 + uBurst * 0.5);
    vec4 mvPos = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mvPos;
    gl_PointSize = clamp((9.0 + fract(aSeed * 9.1) * 13.0) * uPixelRatio / max(-mvPos.z, 1.4), 1.5, 10.0);
    vOpacity = (0.26 + 0.42 * fract(aSeed * 4.3)) * (1.0 + uBurst * 0.6);
  }
`;

const SNOW_FRAGMENT = /* glsl */ `
  uniform vec3 uColor;
  varying float vOpacity;

  void main() {
    float d = length(gl_PointCoord - vec2(0.5));
    if (d > 0.5) discard;
    float g = smoothstep(0.5, 0.0, d);
    gl_FragColor = vec4(uColor, g * g * vOpacity);
  }
`;

interface ArtCard {
  mesh: THREE.Mesh;
  material: THREE.ShaderMaterial;
  texture: THREE.Texture;
  index: number;
  offset: THREE.Vector3;
  vel: THREE.Vector3;
  drawProgress: number;
}

export interface GalleryCallbacks {
  onFocusChange?: (index: number, total: number) => void;
  onGrabStart?: () => void;
  onGrabRelease?: () => void;
}

const STRING_SEGMENTS = 26;
const BRUSH_POINTS = 34;

export class GalleryScene {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera: THREE.PerspectiveCamera;
  private readonly raycaster = new THREE.Raycaster();
  private readonly cardsGroup = new THREE.Group();

  private cards: ArtCard[] = [];
  private snowPoints: THREE.Points | null = null;
  private snowMat: THREE.ShaderMaterial | null = null;

  // Elastic luminous string connecting fingertip/cursor to grabbed card
  private stringLine: THREE.Line;
  private stringPositions: Float32Array;
  private stringMat: THREE.LineBasicMaterial;
  private anchorDot: THREE.Mesh;

  // Calligraphic light-brush ribbon following fingertip / cursor
  private brushLine: THREE.Line;
  private brushPositions: Float32Array;
  private brushMat: THREE.LineBasicMaterial;
  private brushSpark: THREE.Mesh;

  private quality: QualityTier = 'medium';
  private paletteId: PaletteId = 'champagne';
  private style: ArtStyle = 'sketch';
  private strokeStrength = 1.0;

  private scrollPos = 0;
  private targetScroll = 0;
  private focusedIndex = 0;
  private grabbedIndex: number | null = null;
  private grabbedWorld = new THREE.Vector3();

  private pointerDown = false;
  private pointerMode: 'none' | 'grab' | 'scroll' = 'none';
  private pointerNdc = new THREE.Vector2(0, 0);
  private lastPointerX = 0;
  private pointerActive = false;

  private elapsed = 0;
  private burstEnergy = 0;
  private loadSeq = 0;
  private lastImagesKey = '';

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly callbacks: GalleryCallbacks = {},
  ) {
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setClearColor(0x000000, 0);

    this.camera = new THREE.PerspectiveCamera(42, 1, 0.1, 40);
    this.camera.position.set(0, 0, 5.8);
    this.scene.add(this.cardsGroup);

    // Elastic string geometry
    this.stringPositions = new Float32Array(STRING_SEGMENTS * 3);
    const stringGeo = new THREE.BufferGeometry();
    stringGeo.setAttribute('position', new THREE.BufferAttribute(this.stringPositions, 3));
    this.stringMat = new THREE.LineBasicMaterial({
      color: 0xf8dfa4,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.stringLine = new THREE.Line(stringGeo, this.stringMat);
    this.stringLine.visible = false;
    this.scene.add(this.stringLine);

    this.anchorDot = new THREE.Mesh(
      new THREE.SphereGeometry(0.055, 12, 12),
      new THREE.MeshBasicMaterial({ color: 0xfff5d6, transparent: true, opacity: 0.92 }),
    );
    this.anchorDot.visible = false;
    this.scene.add(this.anchorDot);

    // Calligraphic light brush ribbon
    this.brushPositions = new Float32Array(BRUSH_POINTS * 3);
    const brushGeo = new THREE.BufferGeometry();
    brushGeo.setAttribute('position', new THREE.BufferAttribute(this.brushPositions, 3));
    this.brushMat = new THREE.LineBasicMaterial({
      color: 0xf8dfa4,
      transparent: true,
      opacity: 0.65,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.brushLine = new THREE.Line(brushGeo, this.brushMat);
    this.brushLine.visible = false;
    this.scene.add(this.brushLine);

    this.brushSpark = new THREE.Mesh(
      new THREE.SphereGeometry(0.042, 10, 10),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85 }),
    );
    this.brushSpark.visible = false;
    this.scene.add(this.brushSpark);

    this.resize();
    this.bindPointerEvents();
  }

  private ndcToPlane(ndcX: number, ndcY: number, planeZ: number): THREE.Vector3 {
    const v = new THREE.Vector3(ndcX, ndcY, 0.5).unproject(this.camera);
    const dir = v.sub(this.camera.position).normalize();
    const dist = (planeZ - this.camera.position.z) / (dir.z || -0.0001);
    return this.camera.position.clone().add(dir.multiplyScalar(dist));
  }

  private pickCardAt(ndcX: number, ndcY: number): number | null {
    if (this.cards.length === 0) return null;
    this.raycaster.setFromCamera(new THREE.Vector2(ndcX, ndcY), this.camera);
    const hits = this.raycaster.intersectObjects(this.cards.map((c) => c.mesh), false);
    if (hits.length > 0) {
      const idx = this.cards.findIndex((c) => c.mesh === hits[0].object);
      if (idx >= 0) return idx;
    }
    return null;
  }

  private pickNearestCard(worldPt: THREE.Vector3): number | null {
    if (this.cards.length === 0) return null;
    let best = 0;
    let bestDist = Infinity;
    for (let i = 0; i < this.cards.length; i++) {
      const d = this.cards[i].mesh.position.distanceTo(worldPt);
      if (d < bestDist) {
        bestDist = d;
        best = i;
      }
    }
    return best;
  }

  private bindPointerEvents(): void {
    const updateNdc = (e: PointerEvent) => {
      const rect = this.canvas.getBoundingClientRect();
      this.pointerNdc.set(
        ((e.clientX - rect.left) / Math.max(rect.width, 1)) * 2 - 1,
        -(((e.clientY - rect.top) / Math.max(rect.height, 1)) * 2 - 1),
      );
    };

    this.canvas.addEventListener('pointerdown', (e) => {
      updateNdc(e);
      this.pointerDown = true;
      this.pointerActive = true;
      this.lastPointerX = e.clientX;
      this.canvas.setPointerCapture(e.pointerId);

      const hit = this.pickCardAt(this.pointerNdc.x, this.pointerNdc.y);
      if (hit !== null) {
        this.pointerMode = 'grab';
        this.grabbedIndex = hit;
        this.grabbedWorld.copy(this.ndcToPlane(this.pointerNdc.x, this.pointerNdc.y, 1.35));
        this.callbacks.onGrabStart?.();
      } else {
        this.pointerMode = 'scroll';
      }
    });

    this.canvas.addEventListener('pointermove', (e) => {
      updateNdc(e);
      this.pointerActive = true;
      if (!this.pointerDown) return;

      if (this.pointerMode === 'grab') {
        this.grabbedWorld.copy(this.ndcToPlane(this.pointerNdc.x, this.pointerNdc.y, 1.35));
      } else if (this.pointerMode === 'scroll') {
        const dx = e.clientX - this.lastPointerX;
        this.lastPointerX = e.clientX;
        this.targetScroll = clamp(this.targetScroll - dx * 0.0045, 0, Math.max(this.cards.length - 1, 0));
      }
    });

    const release = () => {
      if (this.pointerMode === 'grab' && this.grabbedIndex !== null) {
        this.focusCard(this.grabbedIndex);
        this.callbacks.onGrabRelease?.();
      }
      this.pointerDown = false;
      this.pointerMode = 'none';
      this.grabbedIndex = null;
    };
    this.canvas.addEventListener('pointerup', release);
    this.canvas.addEventListener('pointercancel', release);

    this.canvas.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        const step = Math.sign(e.deltaY) * 0.45;
        this.targetScroll = clamp(this.targetScroll + step, 0, Math.max(this.cards.length - 1, 0));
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
    if (this.snowMat) this.snowMat.uniforms.uPixelRatio.value = dpr;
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
      positions[i * 3 + 2] = (Math.random() - 0.5) * 9 - 2.2;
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
        uTime: { value: this.elapsed },
        uPixelRatio: { value: dpr },
        uBurst: { value: 0 },
        uColor: { value: new THREE.Color(PALETTES[this.paletteId].snow) },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    this.snowPoints = new THREE.Points(geo, this.snowMat);
    this.scene.add(this.snowPoints);
  }

  private loadTexture(dataUrl: string): Promise<THREE.Texture> {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        const tex = new THREE.Texture(img);
        tex.needsUpdate = true;
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.minFilter = THREE.LinearFilter;
        tex.magFilter = THREE.LinearFilter;
        resolve(tex);
      };
      img.onerror = () => reject(new Error('Không thể tạo texture từ ảnh.'));
      img.src = dataUrl;
    });
  }

  private clearCards(): void {
    for (const card of this.cards) {
      card.mesh.geometry.dispose();
      card.material.dispose();
      card.texture.dispose();
      this.cardsGroup.remove(card.mesh);
    }
    this.cards = [];
  }

  async applyConfig(config: GiftConfig, focusNewIndex?: number): Promise<void> {
    const qualityChanged = config.quality !== this.quality || !this.snowPoints;
    this.quality = config.quality;
    this.paletteId = config.palette;
    this.style = config.style;
    this.strokeStrength = config.strokeStrength;

    const palette = PALETTES[config.palette];
    document.documentElement.style.setProperty('--bg', palette.bg);
    document.documentElement.style.setProperty('--accent', palette.primary);

    this.stringMat.color.set(palette.primary);
    this.brushMat.color.set(palette.primary);
    if (qualityChanged) {
      this.resize();
      this.buildSnow();
    } else {
      this.snowMat?.uniforms.uColor.value.set(palette.snow);
    }

    const imagesKey = config.images.join('||');
    if (imagesKey === this.lastImagesKey && this.cards.length === config.images.length) {
      // Fast zero-rebuild uniform update (for style/palette/slider changes!)
      for (const card of this.cards) {
        const u = card.material.uniforms;
        u.uStyle.value = ART_STYLES[this.style].code;
        u.uStroke.value = this.strokeStrength;
        u.uPrimary.value.set(palette.primary);
        u.uSecondary.value.set(palette.secondary);
        u.uPaper.value.set(palette.paper);
      }
      if (focusNewIndex !== undefined) this.focusCard(focusNewIndex, true);
      return;
    }

    const seq = ++this.loadSeq;
    const textures = await Promise.all(config.images.map((url) => this.loadTexture(url)));
    if (seq !== this.loadSeq) {
      textures.forEach((t) => t.dispose());
      return;
    }

    this.lastImagesKey = imagesKey;
    this.clearCards();

    const styleCode = ART_STYLES[this.style].code;
    textures.forEach((tex, index) => {
      const img = tex.image as HTMLImageElement | undefined;
      const w = img?.width || 512;
      const h = img?.height || 640;
      const geo = new THREE.PlaneGeometry(2.15, 2.68, 1, 1);
      const mat = new THREE.ShaderMaterial({
        vertexShader: CARD_VERTEX,
        fragmentShader: CARD_FRAGMENT,
        uniforms: {
          uTex: { value: tex },
          uTexel: { value: new THREE.Vector2(1 / w, 1 / h) },
          uStyle: { value: styleCode },
          uStroke: { value: this.strokeStrength },
          uDrawProgress: { value: 0.05 },
          uTime: { value: this.elapsed },
          uFocus: { value: 0 },
          uPrimary: { value: new THREE.Color(palette.primary) },
          uSecondary: { value: new THREE.Color(palette.secondary) },
          uPaper: { value: new THREE.Color(palette.paper) },
          uBrushUv: { value: new THREE.Vector2(0.5, 0.5) },
          uBrushGlow: { value: 0 },
        },
        transparent: true,
      });

      const mesh = new THREE.Mesh(geo, mat);
      this.cardsGroup.add(mesh);
      this.cards.push({
        mesh,
        material: mat,
        texture: tex,
        index,
        offset: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        drawProgress: 0.05,
      });
    });

    const targetIdx =
      focusNewIndex !== undefined
        ? clamp(focusNewIndex, 0, Math.max(this.cards.length - 1, 0))
        : Math.min(this.focusedIndex, Math.max(this.cards.length - 1, 0));
    this.focusCard(targetIdx, true);
  }

  focusCard(index: number, replayDraw = false): void {
    const clamped = clamp(Math.round(index), 0, Math.max(this.cards.length - 1, 0));
    this.targetScroll = clamped;
    this.focusedIndex = clamped;
    if (replayDraw && this.cards[clamped]) {
      this.cards[clamped].drawProgress = 0.04;
    }
    this.callbacks.onFocusChange?.(clamped, this.cards.length);
  }

  stepGallery(delta: number): void {
    this.focusCard(this.focusedIndex + delta, false);
  }

  replayDrawAndBurst(): void {
    this.burstEnergy = 1.0;
    const focused = this.cards[this.focusedIndex];
    if (focused) focused.drawProgress = 0.02;
  }

  applyHandControl(ctrl: ArtistControl): void {
    if (!ctrl.active) {
      if (this.pointerMode !== 'grab' && this.grabbedIndex !== null) {
        this.focusCard(this.grabbedIndex);
        this.grabbedIndex = null;
        this.callbacks.onGrabRelease?.();
      }
      return;
    }

    if (ctrl.triggerRedraw) {
      this.replayDrawAndBurst();
    }

    if (Math.abs(ctrl.scrollDelta) > 0.002) {
      this.targetScroll = clamp(
        this.targetScroll + ctrl.scrollDelta,
        0,
        Math.max(this.cards.length - 1, 0),
      );
    }

    const handWorld = this.ndcToPlane(ctrl.ndcX, ctrl.ndcY, 1.35);

    if (ctrl.grabbing) {
      if (this.grabbedIndex === null) {
        const hit = this.pickCardAt(ctrl.ndcX, ctrl.ndcY) ?? this.pickNearestCard(handWorld);
        if (hit !== null) {
          this.grabbedIndex = hit;
          this.callbacks.onGrabStart?.();
        }
      }
      this.grabbedWorld.copy(handWorld);
    } else if (this.pointerMode !== 'grab' && this.grabbedIndex !== null) {
      this.focusCard(this.grabbedIndex);
      this.grabbedIndex = null;
      this.callbacks.onGrabRelease?.();
    }

    if (ctrl.painting || ctrl.grabbing) {
      this.pushBrushPoint(handWorld);
      this.applyBrushHover(ctrl.ndcX, ctrl.ndcY, ctrl.painting ? 1.0 : 0.45);
    }
  }

  private pushBrushPoint(pt: THREE.Vector3): void {
    // Shift trail points back for a silky fading ribbon
    for (let i = BRUSH_POINTS - 1; i > 0; i--) {
      this.brushPositions[i * 3] = this.brushPositions[(i - 1) * 3];
      this.brushPositions[i * 3 + 1] = this.brushPositions[(i - 1) * 3 + 1];
      this.brushPositions[i * 3 + 2] = this.brushPositions[(i - 1) * 3 + 2];
    }
    this.brushPositions[0] = pt.x;
    this.brushPositions[1] = pt.y;
    this.brushPositions[2] = pt.z;
    (this.brushLine.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
    this.brushLine.visible = true;
    this.brushSpark.position.copy(pt);
    this.brushSpark.visible = true;
  }

  private applyBrushHover(ndcX: number, ndcY: number, intensity: number): void {
    if (this.cards.length === 0) return;
    this.raycaster.setFromCamera(new THREE.Vector2(ndcX, ndcY), this.camera);
    const hits = this.raycaster.intersectObjects(this.cards.map((c) => c.mesh), false);
    if (hits.length > 0 && hits[0].uv) {
      const card = this.cards.find((c) => c.mesh === hits[0].object);
      if (card) {
        card.material.uniforms.uBrushUv.value.copy(hits[0].uv);
        card.material.uniforms.uBrushGlow.value = Math.max(card.material.uniforms.uBrushGlow.value, intensity);
        card.drawProgress = Math.min(1, card.drawProgress + 0.035);
      }
    }
  }

  private updateElasticString(card: ArtCard): void {
    const start = this.grabbedWorld;
    const end = card.mesh.position.clone().add(new THREE.Vector3(0, 0.25, 0.08));
    const mid = start.clone().lerp(end, 0.5);
    // Natural gravity sag + lively harmonic vibration like a pulled silk string
    const stretch = start.distanceTo(end);
    mid.y -= 0.14 + Math.min(stretch * 0.12, 0.45);
    mid.z += 0.22;
    mid.x += Math.sin(this.elapsed * 16) * 0.015 * Math.min(stretch, 1.2);

    for (let i = 0; i < STRING_SEGMENTS; i++) {
      const t = i / (STRING_SEGMENTS - 1);
      const omt = 1 - t;
      const x = omt * omt * start.x + 2 * omt * t * mid.x + t * t * end.x;
      const y = omt * omt * start.y + 2 * omt * t * mid.y + t * t * end.y;
      const z = omt * omt * start.z + 2 * omt * t * mid.z + t * t * end.z;
      this.stringPositions[i * 3] = x;
      this.stringPositions[i * 3 + 1] = y;
      this.stringPositions[i * 3 + 2] = z;
    }

    (this.stringLine.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
    this.stringLine.visible = true;
    this.anchorDot.position.copy(start);
    this.anchorDot.visible = true;
  }

  render(dt: number): void {
    this.elapsed += dt;
    this.burstEnergy *= 0.94;

    // Mouse hover light brush when no hand is grabbing
    if (this.pointerActive && this.pointerMode === 'none') {
      const pt = this.ndcToPlane(this.pointerNdc.x, this.pointerNdc.y, 1.35);
      this.pushBrushPoint(pt);
      this.applyBrushHover(this.pointerNdc.x, this.pointerNdc.y, 0.65);
      this.pointerActive = false;
    } else if (this.grabbedIndex === null && this.brushLine.visible) {
      this.brushMat.opacity = lerp(this.brushMat.opacity, 0.0, dt * 3.2);
      if (this.brushMat.opacity < 0.03) {
        this.brushLine.visible = false;
        this.brushSpark.visible = false;
        this.brushMat.opacity = 0.65;
      }
    } else {
      this.brushMat.opacity = 0.68;
    }

    // Smooth gallery glide & snap focus index
    this.scrollPos = lerp(this.scrollPos, this.targetScroll, clamp(dt * 7.5, 0, 1));
    const nearest = clamp(Math.round(this.scrollPos), 0, Math.max(this.cards.length - 1, 0));
    if (nearest !== this.focusedIndex) {
      this.focusedIndex = nearest;
      this.callbacks.onFocusChange?.(nearest, this.cards.length);
    }

    // Animate each floating artwork card with elastic spring physics
    for (let i = 0; i < this.cards.length; i++) {
      const card = this.cards[i];
      const rel = i - this.scrollPos;
      const baseX = rel * 2.55;
      const baseY = Math.sin(this.elapsed * 0.95 + i * 1.4) * 0.08 - Math.abs(rel) * 0.08;
      const baseZ = -Math.abs(rel) * 0.85;
      const baseRotY = clamp(-rel * 0.28, -0.65, 0.65);

      const isGrabbed = this.grabbedIndex === i;
      const desiredOffset = isGrabbed
        ? new THREE.Vector3(
            clamp(this.grabbedWorld.x - baseX, -2.4, 2.4),
            clamp(this.grabbedWorld.y - baseY, -1.6, 1.6),
            1.15 - baseZ,
          )
        : new THREE.Vector3(0, 0, 0);

      // Elastic spring-damper integration
      const stiffness = isGrabbed ? 48 : 26;
      const damping = isGrabbed ? 9.5 : 7.5;
      card.vel.x += ((desiredOffset.x - card.offset.x) * stiffness - card.vel.x * damping) * dt;
      card.vel.y += ((desiredOffset.y - card.offset.y) * stiffness - card.vel.y * damping) * dt;
      card.vel.z += ((desiredOffset.z - card.offset.z) * stiffness - card.vel.z * damping) * dt;
      card.offset.addScaledVector(card.vel, dt);

      card.mesh.position.set(baseX + card.offset.x, baseY + card.offset.y, baseZ + card.offset.z);
      card.mesh.rotation.y = lerp(card.mesh.rotation.y, isGrabbed ? card.vel.x * 0.08 : baseRotY, clamp(dt * 8, 0, 1));
      card.mesh.rotation.z = lerp(card.mesh.rotation.z, isGrabbed ? -card.vel.x * 0.06 : 0, clamp(dt * 8, 0, 1));

      const focusVal = isGrabbed ? 1 : clamp(1 - Math.abs(rel) * 0.75, 0, 1);
      const scale = lerp(0.84, 1.06, focusVal);
      card.mesh.scale.setScalar(scale);

      // Animate live hand-drawing sweep to 1.0
      const drawSpeed = focusVal > 0.5 ? 0.55 : 0.35;
      card.drawProgress = Math.min(1, card.drawProgress + dt * drawSpeed);

      const u = card.material.uniforms;
      u.uTime.value = this.elapsed;
      u.uFocus.value = focusVal;
      u.uDrawProgress.value = card.drawProgress;
      u.uBrushGlow.value *= 0.9;
    }

    if (this.grabbedIndex !== null && this.cards[this.grabbedIndex]) {
      this.updateElasticString(this.cards[this.grabbedIndex]);
    } else {
      this.stringLine.visible = false;
      this.anchorDot.visible = false;
    }

    if (this.snowMat) {
      this.snowMat.uniforms.uTime.value = this.elapsed;
      this.snowMat.uniforms.uBurst.value = this.burstEnergy;
    }

    this.renderer.render(this.scene, this.camera);
  }
}
