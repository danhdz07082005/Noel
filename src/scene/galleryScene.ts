import * as THREE from 'three';
import { renderColorAsciiCanvas } from '../core/asciiRenderer';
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
import {
  BOKEH_FRAGMENT,
  BOKEH_VERTEX,
  BULB_FRAGMENT,
  BULB_VERTEX,
  POLAROID_FRAGMENT,
  POLAROID_VERTEX,
  SNOW_FRAGMENT,
  SNOW_VERTEX,
} from './artShaders';
import { StardustDance } from './stardustDance';

interface ArtCard {
  mesh: THREE.Mesh;
  material: THREE.ShaderMaterial;
  texture: THREE.Texture;
  asciiTexture: THREE.CanvasTexture;
  image: HTMLImageElement;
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
const GARLAND_SEGMENTS = 42;
const GARLAND_BULBS = 19;
const FIREFLY_TRAIL = 24;

export class GalleryScene {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera: THREE.PerspectiveCamera;
  private readonly raycaster = new THREE.Raycaster();
  private readonly cardsGroup = new THREE.Group();
  private readonly stardust = new StardustDance();

  private cards: ArtCard[] = [];
  private snowPoints: THREE.Points | null = null;
  private snowMat: THREE.ShaderMaterial | null = null;
  private bokehPoints: THREE.Points | null = null;
  private bokehMat: THREE.ShaderMaterial | null = null;

  // Fairy-light garland draped above Polaroids (sags dynamically when pulling a card!)
  private garlandLine: THREE.Line;
  private garlandPositions: Float32Array;
  private garlandMat: THREE.LineBasicMaterial;
  private bulbPoints: THREE.Points;
  private bulbPositions: Float32Array;
  private bulbMat: THREE.ShaderMaterial;

  // Elastic luminous string connecting pinched fingers/cursor to grabbed Polaroid
  private stringLine: THREE.Line;
  private stringPositions: Float32Array;
  private stringMat: THREE.LineBasicMaterial;
  private lockRing: THREE.Mesh;

  // Firefly light cursor following open hand / mouse
  private fireflyLine: THREE.Line;
  private fireflyPositions: Float32Array;
  private fireflyMat: THREE.LineBasicMaterial;
  private fireflyCore: THREE.Mesh;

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
  private pointerMoved = false;

  private windX = 0;
  private windY = 0;
  private garlandSag = 0;
  private garlandPullX = 0;
  private danceHandWorld = new THREE.Vector3(0, 0, 0.9);
  private danceHandActive = false;
  private danceVortex = false;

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
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;

    this.camera = new THREE.PerspectiveCamera(42, 1, 0.1, 45);
    this.camera.position.set(0, 0.06, 5.95);
    this.scene.add(this.cardsGroup);
    this.scene.add(this.stardust.group);

    // Fairy-light garland wire + glowing bulbs
    this.garlandPositions = new Float32Array(GARLAND_SEGMENTS * 3);
    const garlandGeo = new THREE.BufferGeometry();
    garlandGeo.setAttribute('position', new THREE.BufferAttribute(this.garlandPositions, 3));
    this.garlandMat = new THREE.LineBasicMaterial({
      color: 0xd99648,
      transparent: true,
      opacity: 0.45,
    });
    this.garlandLine = new THREE.Line(garlandGeo, this.garlandMat);
    this.scene.add(this.garlandLine);

    this.bulbPositions = new Float32Array(GARLAND_BULBS * 3);
    const bulbPhases = new Float32Array(GARLAND_BULBS);
    for (let i = 0; i < GARLAND_BULBS; i++) bulbPhases[i] = i * 0.41;
    const bulbGeo = new THREE.BufferGeometry();
    bulbGeo.setAttribute('position', new THREE.BufferAttribute(this.bulbPositions, 3));
    bulbGeo.setAttribute('aPhase', new THREE.BufferAttribute(bulbPhases, 1));
    this.bulbMat = new THREE.ShaderMaterial({
      vertexShader: BULB_VERTEX,
      fragmentShader: BULB_FRAGMENT,
      uniforms: {
        uTime: { value: 0 },
        uPixelRatio: { value: 1 },
        uColor: { value: new THREE.Color(0xf8dfa4) },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.bulbPoints = new THREE.Points(bulbGeo, this.bulbMat);
    this.scene.add(this.bulbPoints);

    // Elastic string + magnetic lock ring
    this.stringPositions = new Float32Array(STRING_SEGMENTS * 3);
    const stringGeo = new THREE.BufferGeometry();
    stringGeo.setAttribute('position', new THREE.BufferAttribute(this.stringPositions, 3));
    this.stringMat = new THREE.LineBasicMaterial({
      color: 0xf8dfa4,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.stringLine = new THREE.Line(stringGeo, this.stringMat);
    this.stringLine.visible = false;
    this.scene.add(this.stringLine);

    this.lockRing = new THREE.Mesh(
      new THREE.RingGeometry(0.055, 0.082, 24),
      new THREE.MeshBasicMaterial({
        color: 0xfff5d6,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.9,
        blending: THREE.AdditiveBlending,
      }),
    );
    this.lockRing.visible = false;
    this.scene.add(this.lockRing);

    // Firefly light cursor trail
    this.fireflyPositions = new Float32Array(FIREFLY_TRAIL * 3);
    const flyGeo = new THREE.BufferGeometry();
    flyGeo.setAttribute('position', new THREE.BufferAttribute(this.fireflyPositions, 3));
    this.fireflyMat = new THREE.LineBasicMaterial({
      color: 0xf8dfa4,
      transparent: true,
      opacity: 0.55,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.fireflyLine = new THREE.Line(flyGeo, this.fireflyMat);
    this.fireflyLine.visible = false;
    this.scene.add(this.fireflyLine);

    this.fireflyCore = new THREE.Mesh(
      new THREE.SphereGeometry(0.04, 10, 10),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85 }),
    );
    this.fireflyCore.visible = false;
    this.scene.add(this.fireflyCore);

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
      this.lastPointerX = e.clientX;
      this.canvas.setPointerCapture(e.pointerId);

      if (this.stardust.isActive()) {
        this.danceHandWorld.copy(this.ndcToPlane(this.pointerNdc.x, this.pointerNdc.y, 0.9));
        this.danceHandActive = true;
        this.danceVortex = true;
        return;
      }

      const hit = this.pickCardAt(this.pointerNdc.x, this.pointerNdc.y);
      if (hit !== null) {
        this.pointerMode = 'grab';
        this.grabbedIndex = hit;
        this.grabbedWorld.copy(this.ndcToPlane(this.pointerNdc.x, this.pointerNdc.y, 1.3));
        this.callbacks.onGrabStart?.();
      } else {
        this.pointerMode = 'scroll';
      }
    });

    this.canvas.addEventListener('pointermove', (e) => {
      const prevX = this.pointerNdc.x;
      updateNdc(e);
      this.pointerMoved = true;
      this.windX = clamp(this.windX + (this.pointerNdc.x - prevX) * 4.5, -1.8, 1.8);

      if (this.stardust.isActive()) {
        this.danceHandWorld.copy(this.ndcToPlane(this.pointerNdc.x, this.pointerNdc.y, 0.9));
        this.danceHandActive = true;
        return;
      }

      if (!this.pointerDown) return;
      if (this.pointerMode === 'grab') {
        this.grabbedWorld.copy(this.ndcToPlane(this.pointerNdc.x, this.pointerNdc.y, 1.3));
      } else if (this.pointerMode === 'scroll') {
        const dx = e.clientX - this.lastPointerX;
        this.lastPointerX = e.clientX;
        this.targetScroll = clamp(this.targetScroll - dx * 0.0045, 0, Math.max(this.cards.length - 1, 0));
      }
    });

    const release = () => {
      this.danceVortex = false;
      if (this.pointerMode === 'grab' && this.grabbedIndex !== null) {
        this.focusCard(this.grabbedIndex, false);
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
        const step = Math.sign(e.deltaY) * 0.55;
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
    if (this.bokehMat) this.bokehMat.uniforms.uPixelRatio.value = dpr;
    this.bulbMat.uniforms.uPixelRatio.value = dpr;
    this.stardust.setStyle(dpr, PALETTES[this.paletteId].primary);
  }

  private buildAtmosphere(): void {
    const spec = QUALITY_PRESETS[this.quality];
    const dpr = Math.min(window.devicePixelRatio || 1, spec.pixelRatioCap);
    const palette = PALETTES[this.paletteId];

    // Background out-of-focus Christmas bokeh lights (~0% GPU)
    if (this.bokehPoints) {
      this.bokehPoints.geometry.dispose();
      this.bokehMat?.dispose();
      this.scene.remove(this.bokehPoints);
    }
    const bPos = new Float32Array(spec.bokehCount * 3);
    const bSeed = new Float32Array(spec.bokehCount);
    for (let i = 0; i < spec.bokehCount; i++) {
      bPos[i * 3] = (Math.random() - 0.5) * 16;
      bPos[i * 3 + 1] = (Math.random() - 0.5) * 9.5;
      bPos[i * 3 + 2] = -4.5 - Math.random() * 5.5;
      bSeed[i] = Math.random();
    }
    const bGeo = new THREE.BufferGeometry();
    bGeo.setAttribute('position', new THREE.BufferAttribute(bPos, 3));
    bGeo.setAttribute('aSeed', new THREE.BufferAttribute(bSeed, 1));
    this.bokehMat = new THREE.ShaderMaterial({
      vertexShader: BOKEH_VERTEX,
      fragmentShader: BOKEH_FRAGMENT,
      uniforms: {
        uTime: { value: this.elapsed },
        uPixelRatio: { value: dpr },
        uWarm: { value: new THREE.Color(palette.primary) },
        uCool: { value: new THREE.Color('#78c8f0') },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.bokehPoints = new THREE.Points(bGeo, this.bokehMat);
    this.bokehPoints.frustumCulled = false;
    this.scene.add(this.bokehPoints);

    // Wind-reactive figure-eight snow
    if (this.snowPoints) {
      this.snowPoints.geometry.dispose();
      this.snowMat?.dispose();
      this.scene.remove(this.snowPoints);
    }
    const sPos = new Float32Array(spec.snowCount * 3);
    const sSeed = new Float32Array(spec.snowCount);
    for (let i = 0; i < spec.snowCount; i++) {
      sPos[i * 3] = (Math.random() - 0.5) * 13;
      sPos[i * 3 + 1] = (Math.random() - 0.5) * 11;
      sPos[i * 3 + 2] = (Math.random() - 0.5) * 8 - 1.5;
      sSeed[i] = Math.random();
    }
    const sGeo = new THREE.BufferGeometry();
    sGeo.setAttribute('position', new THREE.BufferAttribute(sPos, 3));
    sGeo.setAttribute('aSeed', new THREE.BufferAttribute(sSeed, 1));
    this.snowMat = new THREE.ShaderMaterial({
      vertexShader: SNOW_VERTEX,
      fragmentShader: SNOW_FRAGMENT,
      uniforms: {
        uTime: { value: this.elapsed },
        uPixelRatio: { value: dpr },
        uBurst: { value: 0 },
        uWind: { value: new THREE.Vector2(0, 0) },
        uColor: { value: new THREE.Color(palette.snow) },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.snowPoints = new THREE.Points(sGeo, this.snowMat);
    this.snowPoints.frustumCulled = false;
    this.scene.add(this.snowPoints);
  }

  private loadImageElement(dataUrl: string): Promise<HTMLImageElement> {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('Không thể đọc dữ liệu ảnh.'));
      img.src = dataUrl;
    });
  }

  private clearCards(): void {
    for (const card of this.cards) {
      card.mesh.geometry.dispose();
      card.material.dispose();
      card.texture.dispose();
      card.asciiTexture.dispose();
      this.cardsGroup.remove(card.mesh);
    }
    this.cards = [];
  }

  async applyConfig(config: GiftConfig, focusNewIndex?: number): Promise<void> {
    const qualityChanged = config.quality !== this.quality || !this.snowPoints || !this.bokehPoints;
    this.quality = config.quality;
    this.paletteId = config.palette;
    this.style = config.style;
    this.strokeStrength = config.strokeStrength;

    const palette = PALETTES[config.palette];
    document.documentElement.style.setProperty('--bg', palette.bg);
    document.documentElement.style.setProperty('--accent', palette.primary);

    this.stringMat.color.set(palette.primary);
    this.fireflyMat.color.set(palette.primary);
    this.garlandMat.color.set(palette.secondary);
    this.bulbMat.uniforms.uColor.value.set(palette.primary);
    const dprNow = Math.min(window.devicePixelRatio || 1, QUALITY_PRESETS[config.quality].pixelRatioCap);
    this.stardust.setStyle(dprNow, palette.primary);

    if (qualityChanged) {
      this.resize();
      this.buildAtmosphere();
    } else {
      this.snowMat?.uniforms.uColor.value.set(palette.snow);
      this.bokehMat?.uniforms.uWarm.value.set(palette.primary);
    }

    const imagesKey = config.images.join('||');
    if (imagesKey === this.lastImagesKey && this.cards.length === config.images.length) {
      for (const card of this.cards) {
        const u = card.material.uniforms;
        u.uStyle.value = ART_STYLES[this.style].code;
        u.uStroke.value = this.strokeStrength;
        u.uPrimary.value.set(palette.primary);
        u.uSecondary.value.set(palette.secondary);
        u.uPaper.value.set(palette.paper);
        u.uPolaroid.value.set(palette.polaroid);
      }
      if (focusNewIndex !== undefined) this.focusCard(focusNewIndex, true);
      return;
    }

    const seq = ++this.loadSeq;
    const elements = await Promise.all(config.images.map((url) => this.loadImageElement(url)));
    if (seq !== this.loadSeq) return;

    this.lastImagesKey = imagesKey;
    this.clearCards();

    const styleCode = ART_STYLES[this.style].code;
    elements.forEach((img, index) => {
      const tex = new THREE.Texture(img);
      tex.needsUpdate = true;
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.minFilter = THREE.LinearFilter;
      tex.magFilter = THREE.LinearFilter;

      // Pre-bake Color ASCII once per photo (zero per-frame GPU filter overhead!)
      const asciiCanvas = renderColorAsciiCanvas(img);
      const asciiTex = new THREE.CanvasTexture(asciiCanvas);
      asciiTex.colorSpace = THREE.SRGBColorSpace;
      asciiTex.minFilter = THREE.LinearFilter;
      asciiTex.magFilter = THREE.LinearFilter;

      const geo = new THREE.PlaneGeometry(2.22, 2.78, 1, 1);
      const mat = new THREE.ShaderMaterial({
        vertexShader: POLAROID_VERTEX,
        fragmentShader: POLAROID_FRAGMENT,
        uniforms: {
          uTex: { value: tex },
          uAsciiTex: { value: asciiTex },
          uTexel: { value: new THREE.Vector2(1 / (img.width || 512), 1 / (img.height || 640)) },
          uStyle: { value: styleCode },
          uStroke: { value: this.strokeStrength },
          uDrawProgress: { value: 0.02 },
          uTime: { value: this.elapsed },
          uFocus: { value: 0 },
          uGrabGlow: { value: 0 },
          uPrimary: { value: new THREE.Color(palette.primary) },
          uSecondary: { value: new THREE.Color(palette.secondary) },
          uPaper: { value: new THREE.Color(palette.paper) },
          uPolaroid: { value: new THREE.Color(palette.polaroid) },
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
        asciiTexture: asciiTex,
        image: img,
        index,
        offset: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        drawProgress: 0.02,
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
      this.cards[clamped].drawProgress = 0.02;
    }
    this.callbacks.onFocusChange?.(clamped, this.cards.length);
  }

  stepGallery(delta: number): void {
    this.focusCard(this.focusedIndex + delta, true);
  }

  replayDrawAndBurst(): void {
    this.burstEnergy = 1.0;
    const focused = this.cards[this.focusedIndex];
    if (focused) focused.drawProgress = 0.01;
  }

  /**
   * Toggles the 10,000-particle Stardust Dance:
   * - From Polaroid -> shatters the focused photo into glowing colored particles you can conduct!
   * - From Dance -> rewinds all particles back into the NEXT Polaroid artwork!
   */
  toggleStardustDance(): boolean {
    if (this.stardust.isActive()) {
      const nextIdx = this.cards.length > 1 ? (this.focusedIndex + 1) % this.cards.length : 0;
      this.stardust.reassemble(() => {
        this.focusCard(nextIdx, true);
      });
      this.burstEnergy = 0.8;
      return false;
    }

    const card = this.cards[this.focusedIndex];
    if (!card) return false;

    const gridMap: Record<QualityTier, [number, number]> = {
      low: [72, 90],
      medium: [92, 115],
      high: [110, 136],
    };
    const [cols, rows] = gridMap[this.quality];
    this.grabbedIndex = null;
    this.burstEnergy = 1.0;
    this.stardust.burstFromImage(card.image, card.mesh.position, card.mesh.scale.x, cols, rows);
    return true;
  }

  isDancing(): boolean {
    return this.stardust.isActive();
  }

  applyHandControl(ctrl: ArtistControl): void {
    if (!ctrl.active) {
      this.danceHandActive = false;
      this.danceVortex = false;
      if (this.pointerMode !== 'grab' && this.grabbedIndex !== null) {
        this.focusCard(this.grabbedIndex, false);
        this.grabbedIndex = null;
        this.callbacks.onGrabRelease?.();
      }
      return;
    }

    // Hand velocity blows snow aside organically
    this.windX = clamp(this.windX + ctrl.velX * 3.8, -2.2, 2.2);
    this.windY = clamp(this.windY + ctrl.velY * 2.2, -1.2, 1.2);

    const handWorld = this.ndcToPlane(ctrl.ndcX, ctrl.ndcY, 1.15);

    if (ctrl.triggerRedraw) {
      this.toggleStardustDance();
      return;
    }

    if (this.stardust.isActive()) {
      this.danceHandWorld.copy(handWorld);
      this.danceHandActive = true;
      this.danceVortex = ctrl.grabbing;
      this.pushFireflyPoint(handWorld);
      return;
    }

    if (Math.abs(ctrl.scrollDelta) > 0.002) {
      this.targetScroll = clamp(
        this.targetScroll + ctrl.scrollDelta,
        0,
        Math.max(this.cards.length - 1, 0),
      );
    }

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
      this.focusCard(this.grabbedIndex, false);
      this.grabbedIndex = null;
      this.callbacks.onGrabRelease?.();
    }

    this.pushFireflyPoint(handWorld);
    this.applyBrushHover(ctrl.ndcX, ctrl.ndcY, 0.9);
  }

  private pushFireflyPoint(pt: THREE.Vector3): void {
    for (let i = FIREFLY_TRAIL - 1; i > 0; i--) {
      this.fireflyPositions[i * 3] = this.fireflyPositions[(i - 1) * 3];
      this.fireflyPositions[i * 3 + 1] = this.fireflyPositions[(i - 1) * 3 + 1];
      this.fireflyPositions[i * 3 + 2] = this.fireflyPositions[(i - 1) * 3 + 2];
    }
    this.fireflyPositions[0] = pt.x;
    this.fireflyPositions[1] = pt.y;
    this.fireflyPositions[2] = pt.z;
    (this.fireflyLine.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
    this.fireflyLine.visible = true;
    this.fireflyCore.position.copy(pt);
    this.fireflyCore.visible = true;
  }

  private applyBrushHover(ndcX: number, ndcY: number, intensity: number): void {
    if (this.cards.length === 0) return;
    this.raycaster.setFromCamera(new THREE.Vector2(ndcX, ndcY), this.camera);
    const hits = this.raycaster.intersectObjects(this.cards.map((c) => c.mesh), false);
    if (hits.length > 0 && hits[0].uv) {
      const card = this.cards.find((c) => c.mesh === hits[0].object);
      if (card) {
        // Convert card UV into inner photo UV window
        const px = clamp((hits[0].uv.x - 0.058) / 0.884, 0, 1);
        const py = clamp((hits[0].uv.y - 0.148) / 0.794, 0, 1);
        card.material.uniforms.uBrushUv.value.set(px, py);
        card.material.uniforms.uBrushGlow.value = Math.max(card.material.uniforms.uBrushGlow.value, intensity);
      }
    }
  }

  private updateGarland(dt: number): void {
    const targetSag = this.grabbedIndex !== null ? clamp(-this.grabbedWorld.y * 0.25 + 0.32, 0.12, 0.65) : 0;
    const targetPullX = this.grabbedIndex !== null ? clamp(this.grabbedWorld.x, -4.5, 4.5) : 0;
    this.garlandSag = lerp(this.garlandSag, targetSag, clamp(dt * 6, 0, 1));
    this.garlandPullX = lerp(this.garlandPullX, targetPullX, clamp(dt * 6, 0, 1));

    const span = 10.6;
    const evalY = (x: number) => {
      const norm = x / (span * 0.5);
      const catenary = 2.02 - (1 - norm * norm) * 0.52;
      const pullInfluence = Math.exp(-Math.pow((x - this.garlandPullX) * 0.55, 2)) * this.garlandSag;
      const breeze = Math.sin(this.elapsed * 1.1 + x * 0.6) * 0.03;
      return catenary - pullInfluence + breeze;
    };

    for (let i = 0; i < GARLAND_SEGMENTS; i++) {
      const t = i / (GARLAND_SEGMENTS - 1);
      const x = (t - 0.5) * span;
      this.garlandPositions[i * 3] = x;
      this.garlandPositions[i * 3 + 1] = evalY(x);
      this.garlandPositions[i * 3 + 2] = -0.35 - Math.abs(t - 0.5) * 0.8;
    }
    (this.garlandLine.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;

    for (let i = 0; i < GARLAND_BULBS; i++) {
      const t = (i + 0.5) / GARLAND_BULBS;
      const x = (t - 0.5) * (span * 0.94);
      this.bulbPositions[i * 3] = x;
      this.bulbPositions[i * 3 + 1] = evalY(x) - 0.05;
      this.bulbPositions[i * 3 + 2] = -0.32 - Math.abs(t - 0.5) * 0.78;
    }
    (this.bulbPoints.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
    this.bulbMat.uniforms.uTime.value = this.elapsed;
  }

  private updateElasticString(card: ArtCard): void {
    const start = this.grabbedWorld;
    const end = card.mesh.position.clone().add(new THREE.Vector3(0, 0.3, 0.08));
    const mid = start.clone().lerp(end, 0.5);
    const stretch = start.distanceTo(end);
    mid.y -= 0.14 + Math.min(stretch * 0.14, 0.48);
    mid.z += 0.24;
    mid.x += Math.sin(this.elapsed * 18) * 0.015 * Math.min(stretch, 1.2);

    for (let i = 0; i < STRING_SEGMENTS; i++) {
      const t = i / (STRING_SEGMENTS - 1);
      const omt = 1 - t;
      this.stringPositions[i * 3] = omt * omt * start.x + 2 * omt * t * mid.x + t * t * end.x;
      this.stringPositions[i * 3 + 1] = omt * omt * start.y + 2 * omt * t * mid.y + t * t * end.y;
      this.stringPositions[i * 3 + 2] = omt * omt * start.z + 2 * omt * t * mid.z + t * t * end.z;
    }

    (this.stringLine.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
    this.stringLine.visible = true;
    this.lockRing.position.copy(start);
    this.lockRing.scale.setScalar(0.92 + Math.sin(this.elapsed * 8) * 0.1);
    this.lockRing.visible = true;
  }

  render(dt: number): void {
    this.elapsed += dt;
    this.burstEnergy *= 0.94;
    this.windX *= 0.93;
    this.windY *= 0.93;

    // Gentle living cinematic camera breathing
    this.camera.position.x = Math.sin(this.elapsed * 0.22) * 0.14;
    this.camera.position.y = 0.06 + Math.cos(this.elapsed * 0.17) * 0.06;
    this.camera.lookAt(0, -0.04, 0);

    if (this.pointerMoved && this.pointerMode === 'none') {
      const pt = this.ndcToPlane(this.pointerNdc.x, this.pointerNdc.y, 1.3);
      this.pushFireflyPoint(pt);
      this.applyBrushHover(this.pointerNdc.x, this.pointerNdc.y, 0.7);
      this.pointerMoved = false;
    } else if (this.grabbedIndex === null && this.fireflyLine.visible) {
      this.fireflyMat.opacity = lerp(this.fireflyMat.opacity, 0, dt * 3.0);
      if (this.fireflyMat.opacity < 0.03) {
        this.fireflyLine.visible = false;
        this.fireflyCore.visible = false;
        this.fireflyMat.opacity = 0.55;
      }
    } else {
      this.fireflyMat.opacity = 0.62;
    }

    this.scrollPos = lerp(this.scrollPos, this.targetScroll, clamp(dt * 7.2, 0, 1));
    const nearest = clamp(Math.round(this.scrollPos), 0, Math.max(this.cards.length - 1, 0));
    if (nearest !== this.focusedIndex) {
      this.focusedIndex = nearest;
      this.callbacks.onFocusChange?.(nearest, this.cards.length);
    }

    this.updateGarland(dt);
    this.stardust.update(
      dt,
      this.danceHandWorld,
      this.windX,
      this.windY,
      this.danceHandActive || this.pointerDown,
      this.danceVortex,
    );

    const dissolve = this.stardust.getDissolve();
    this.cardsGroup.visible = dissolve < 0.25;
    this.garlandLine.visible = dissolve < 0.35;
    this.bulbPoints.visible = dissolve < 0.35;

    // Polaroids hanging from the garland with visual hierarchy + chain-reaction sway
    for (let i = 0; i < this.cards.length; i++) {
      const card = this.cards[i];
      const rel = i - this.scrollPos;
      const isGrabbed = this.grabbedIndex === i;
      const focusVal = isGrabbed ? 1 : clamp(1 - Math.abs(rel) * 0.85, 0, 1);

      const baseX = rel * 2.68;
      const baseY = -0.14 + Math.sin(this.elapsed * 0.85 + i * 1.5) * 0.065 - Math.abs(rel) * 0.12;
      const baseZ = lerp(-1.15, 0.55, focusVal);
      const chainSway =
        this.grabbedIndex !== null && !isGrabbed
          ? Math.sign(i - this.grabbedIndex) * this.garlandSag * 0.16
          : 0;
      const baseRotY = clamp(-rel * 0.34, -0.7, 0.7);
      const baseRotZ = Math.sin(this.elapsed * 0.7 + i) * 0.025 + chainSway;

      const desiredOffset = isGrabbed
        ? new THREE.Vector3(
            clamp(this.grabbedWorld.x - baseX, -2.5, 2.5),
            clamp(this.grabbedWorld.y - baseY, -1.5, 1.5),
            1.28 - baseZ,
          )
        : new THREE.Vector3(0, 0, 0);

      const stiffness = isGrabbed ? 46 : 24;
      const damping = isGrabbed ? 9.2 : 7.2;
      card.vel.x += ((desiredOffset.x - card.offset.x) * stiffness - card.vel.x * damping) * dt;
      card.vel.y += ((desiredOffset.y - card.offset.y) * stiffness - card.vel.y * damping) * dt;
      card.vel.z += ((desiredOffset.z - card.offset.z) * stiffness - card.vel.z * damping) * dt;
      card.offset.addScaledVector(card.vel, dt);

      card.mesh.position.set(baseX + card.offset.x, baseY + card.offset.y, baseZ + card.offset.z);
      card.mesh.rotation.y = lerp(card.mesh.rotation.y, isGrabbed ? card.vel.x * 0.08 : baseRotY, clamp(dt * 8, 0, 1));
      card.mesh.rotation.z = lerp(card.mesh.rotation.z, isGrabbed ? -card.vel.x * 0.06 : baseRotZ, clamp(dt * 8, 0, 1));

      const scale = lerp(0.76, 1.08, focusVal) * (isGrabbed ? 1.05 : 1.0);
      card.mesh.scale.setScalar(scale);

      // Smooth 2-phase artist reveal (~2.4s full organic drawing)
      const drawSpeed = focusVal > 0.5 ? 0.42 : 0.32;
      card.drawProgress = Math.min(1, card.drawProgress + dt * drawSpeed);

      const u = card.material.uniforms;
      u.uTime.value = this.elapsed;
      u.uFocus.value = focusVal;
      u.uGrabGlow.value = lerp(u.uGrabGlow.value, isGrabbed ? 1 : 0, clamp(dt * 10, 0, 1));
      u.uDrawProgress.value = card.drawProgress;
      u.uBrushGlow.value *= 0.9;
    }

    if (this.grabbedIndex !== null && this.cards[this.grabbedIndex]) {
      this.updateElasticString(this.cards[this.grabbedIndex]);
    } else {
      this.stringLine.visible = false;
      this.lockRing.visible = false;
    }

    if (this.bokehMat) this.bokehMat.uniforms.uTime.value = this.elapsed;
    if (this.snowMat) {
      this.snowMat.uniforms.uTime.value = this.elapsed;
      this.snowMat.uniforms.uBurst.value = this.burstEnergy;
      this.snowMat.uniforms.uWind.value.set(this.windX, this.windY);
    }

    this.renderer.render(this.scene, this.camera);
  }
}
