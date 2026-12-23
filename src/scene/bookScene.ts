import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { renderColorAsciiCanvas } from '../core/asciiRenderer';
import {
  ART_STYLES,
  PALETTES,
  QUALITY_PRESETS,
  type ArtStyle,
  type BookHandControl,
  type GiftConfig,
  type PaletteId,
  type QualityTier,
} from '../types';
import { clamp, lerp } from '../utils/math';
import { BookFinale } from './bookFinale';
import { HandVisual } from './handVisual';
import { MagicShow, type ShowStage } from './magicShow';
import {
  COVER_FRAGMENT,
  FLAME_FRAGMENT,
  FLAME_VERTEX,
  PAGE_CURL_VERTEX,
  PAGE_FRAGMENT,
  SNOW_FRAGMENT,
  SNOW_VERTEX,
} from './bookShaders';

const PAGE_W = 2.05;
const PAGE_H = 2.68;

interface PhotoAssets {
  tex: THREE.Texture;
  asciiTex: THREE.CanvasTexture;
  tint: THREE.Color;
  w: number;
  h: number;
}

interface BookSheet {
  mesh: THREE.Mesh;
  mat: THREE.ShaderMaterial;
  flip: number;
  targetFlip: number;
  drawProgress: number;
}

export interface BookSceneCallbacks {
  onSpreadChange?: (spread: number, totalSpreads: number, label: string) => void;
  onFlipSound?: () => void;
  onFinaleChange?: (active: boolean) => void;
  onMagicEffect?: (kind: ShowStage) => void;
}

function extractDominantColor(img: HTMLImageElement): THREE.Color {
  const c = document.createElement('canvas');
  c.width = 16;
  c.height = 16;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(img, 0, 0, 16, 16);
  const { data } = ctx.getImageData(0, 0, 16, 16);
  let r = 0;
  let g = 0;
  let b = 0;
  const n = data.length / 4;
  for (let i = 0; i < data.length; i += 4) {
    r += data[i];
    g += data[i + 1];
    b += data[i + 2];
  }
  return new THREE.Color(
    clamp((r / n / 255) * 1.15 + 0.1, 0.25, 1),
    clamp((g / n / 255) * 1.15 + 0.1, 0.25, 1),
    clamp((b / n / 255) * 1.15 + 0.1, 0.25, 1),
  );
}

function createPageGeometry(): THREE.PlaneGeometry {
  const geo = new THREE.PlaneGeometry(PAGE_W, PAGE_H, 26, 4);
  // Shift vertices so spine sits cleanly at x = 0 and outer edge at x = PAGE_W
  geo.translate(PAGE_W * 0.5, 0, 0);
  return geo;
}

export class BookScene {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera: THREE.PerspectiveCamera;
  private readonly bookGroup = new THREE.Group();
  private readonly finale = new BookFinale();
  private readonly magic = new MagicShow();
  private readonly handVisual: HandVisual;

  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;

  private readonly pageGeo = createPageGeometry();
  private readonly backCoverMesh: THREE.Mesh;
  private readonly backCoverMat: THREE.MeshBasicMaterial;
  private readonly leftBaseSheet: BookSheet;
  private readonly frontCoverSheet: BookSheet;
  private pageSheets: BookSheet[] = [];
  private photoAssets: PhotoAssets[] = [];

  // 5-fingertip warm candlelight system
  private readonly candlePositions: THREE.Vector3[] = Array.from({ length: 5 }, () => new THREE.Vector3(0, 0, 1.4));
  private readonly candlePowers: number[] = [0, 0, 0, 0, 0];
  private readonly flamePoints: THREE.Points;
  private readonly flamePosAttr: THREE.BufferAttribute;
  private readonly flamePowAttr: THREE.BufferAttribute;
  private readonly flameMat: THREE.ShaderMaterial;

  private snowPoints: THREE.Points | null = null;
  private snowMat: THREE.ShaderMaterial | null = null;

  private quality: QualityTier = 'medium';
  private paletteId: PaletteId = 'champagne';
  private style: ArtStyle = 'original';
  private strokeStrength = 1.0;

  /**
   * spreadIndex:
   * 0 = Closed velvet book (Act I)
   * 1..N = Open memory pages (Act II)
   * N+1 = Final spread: Christmas Tree of Light (Act III)
   */
  private spreadIndex = 0;
  private handZoom = false;
  private handCandlesOut = false;
  private handTiltX = 0;
  private handTiltY = 0;
  private handOpenness = 1;
  private handPalmNdcX = 0;
  private handVelX = 0;
  private handVelY = 0;
  private handLandmarksNdc: Array<{ x: number; y: number; z: number }> = [];

  private pointerDown = false;
  private pointerStartX = 0;
  private pointerNdc = new THREE.Vector2(0, 0);
  private pointerActive = false;
  private mouseZoom = false;

  private elapsed = 0;
  private loadSeq = 0;
  private lastImagesKey = '';
  private moodBg = new THREE.Color('#060710');

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly callbacks: BookSceneCallbacks = {},
  ) {
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
    });
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.02;

    this.camera = new THREE.PerspectiveCamera(40, 1, 0.1, 45);
    this.camera.position.set(0, 0.35, 6.2);
    this.camera.lookAt(0, 0, 0);

    this.scene.background = this.moodBg;
    this.setupStudioLighting();
    this.bookGroup.rotation.x = -0.14;
    this.scene.add(this.bookGroup);
    this.bookGroup.add(this.finale.group);
    this.scene.add(this.magic.group);
    this.handVisual = new HandVisual();
    this.scene.add(this.handVisual.group);

    // Back velvet cover plate (sits underneath right pages)
    this.backCoverMat = new THREE.MeshBasicMaterial({ color: 0x3d101b });
    const backGeo = new THREE.BoxGeometry(PAGE_W + 0.14, PAGE_H + 0.16, 0.08);
    backGeo.translate(PAGE_W * 0.5 + 0.02, 0, -0.07);
    this.backCoverMesh = new THREE.Mesh(backGeo, this.backCoverMat);
    this.bookGroup.add(this.backCoverMesh);

    // Decorative left base parchment (visible behind flipped pages)
    this.leftBaseSheet = this.createPageSheet(false, 1.0, -0.02);
    this.leftBaseSheet.flip = 1.0;
    this.leftBaseSheet.targetFlip = 1.0;
    this.bookGroup.add(this.leftBaseSheet.mesh);

    // Front velvet cover with gilded star & spine pulse
    const coverMat = new THREE.ShaderMaterial({
      vertexShader: PAGE_CURL_VERTEX,
      fragmentShader: COVER_FRAGMENT,
      uniforms: {
        uFlip: { value: 0 },
        uPageWidth: { value: PAGE_W + 0.08 },
        uCurlAmp: { value: 0.18 },
        uCoverColor: { value: new THREE.Color(0x3d101b) },
        uGold: { value: new THREE.Color(0xffd98a) },
        uTime: { value: 0 },
        uAwake: { value: 0 },
      },
      side: THREE.DoubleSide,
    });
    const coverGeo = new THREE.PlaneGeometry(PAGE_W + 0.08, PAGE_H + 0.1, 22, 4);
    coverGeo.translate((PAGE_W + 0.08) * 0.5, 0, 0.06);
    const coverMesh = new THREE.Mesh(coverGeo, coverMat);
    this.frontCoverSheet = { mesh: coverMesh, mat: coverMat, flip: 0, targetFlip: 0, drawProgress: 1 };
    this.bookGroup.add(coverMesh);

    // 5-fingertip candle flame sprites (HDR > 1.3 for Selective Bloom)
    const fPos = new Float32Array(5 * 3);
    const fPow = new Float32Array(5);
    const fPhase = new Float32Array([0.1, 1.4, 2.7, 4.1, 5.3]);
    const fGeo = new THREE.BufferGeometry();
    this.flamePosAttr = new THREE.BufferAttribute(fPos, 3);
    this.flamePowAttr = new THREE.BufferAttribute(fPow, 1);
    fGeo.setAttribute('position', this.flamePosAttr);
    fGeo.setAttribute('aPower', this.flamePowAttr);
    fGeo.setAttribute('aPhase', new THREE.BufferAttribute(fPhase, 1));

    this.flameMat = new THREE.ShaderMaterial({
      vertexShader: FLAME_VERTEX,
      fragmentShader: FLAME_FRAGMENT,
      uniforms: {
        uTime: { value: 0 },
        uPixelRatio: { value: 1 },
        uFlameColor: { value: new THREE.Color(0xffb85c) },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.flamePoints = new THREE.Points(fGeo, this.flameMat);
    this.flamePoints.frustumCulled = false;
    this.scene.add(this.flamePoints);

    this.setupComposer();
    this.resize();
    this.bindPointerEvents();
  }

  private createPageSheet(hasPhoto: boolean, initialFlip: number, zOffset: number): BookSheet {
    const p = PALETTES[this.paletteId];
    const dummyTex = new THREE.DataTexture(new Uint8Array([240, 232, 215, 255]), 1, 1);
    dummyTex.needsUpdate = true;

    const mat = new THREE.ShaderMaterial({
      vertexShader: PAGE_CURL_VERTEX,
      fragmentShader: PAGE_FRAGMENT,
      uniforms: {
        uFlip: { value: initialFlip },
        uPageWidth: { value: PAGE_W },
        uCurlAmp: { value: 0.42 },
        uTex: { value: dummyTex },
        uAsciiTex: { value: dummyTex },
        uTexel: { value: new THREE.Vector2(1 / 512, 1 / 640) },
        uStyle: { value: ART_STYLES[this.style].code },
        uStroke: { value: this.strokeStrength },
        uDrawProgress: { value: 0.02 },
        uHasPhoto: { value: hasPhoto ? 1 : 0 },
        uTime: { value: 0 },
        uParchment: { value: new THREE.Color(p.parchment) },
        uPrimary: { value: new THREE.Color(p.primary) },
        uSecondary: { value: new THREE.Color(p.secondary) },
        uCandlePos: { value: this.candlePositions },
        uCandlePower: { value: this.candlePowers },
        uAmbientLight: { value: 0.62 },
      },
      side: THREE.DoubleSide,
    });

    const mesh = new THREE.Mesh(this.pageGeo, mat);
    mesh.position.z = zOffset;
    return { mesh, mat, flip: initialFlip, targetFlip: initialFlip, drawProgress: 0.02 };
  }

  private setupStudioLighting(): void {
    // HDR Studio reflections (RoomEnvironment) for mirror-gold & clearcoat ruby 3D ornaments!
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    const ambient = new THREE.AmbientLight(0xffffff, 0.36);
    this.scene.add(ambient);

    const innerWarm = new THREE.PointLight(0xffb44c, 1.35, 10);
    innerWarm.position.set(0, 0.4, 0.4);
    this.scene.add(innerWarm);

    const keyGold = new THREE.SpotLight(0xffd27a, 14, 24, 0.65, 0.7);
    keyGold.position.set(5, 7, 7);
    this.scene.add(keyGold);

    const rimBlue = new THREE.SpotLight(0x5588ff, 12, 24, 0.7, 0.7);
    rimBlue.position.set(-6, 4, -5);
    this.scene.add(rimBlue);

    const fill = new THREE.DirectionalLight(0xfff0d4, 0.45);
    fill.position.set(0, 1, 8);
    this.scene.add(fill);
  }

  private setupComposer(): void {
    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    // Ultra-refined selective bloom: zero glare/haze, crisp emerald pine & solid wrapped gifts!
    this.bloomPass = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.18, 0.28, 0.98);
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(new OutputPass());
  }

  private ndcToBookPlane(ndcX: number, ndcY: number): THREE.Vector3 {
    const v = new THREE.Vector3(ndcX, ndcY, 0.5).unproject(this.camera);
    const dir = v.sub(this.camera.position).normalize();
    const dist = (0.75 - this.camera.position.z) / (dir.z || -0.0001);
    return this.camera.position.clone().add(dir.multiplyScalar(dist));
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
      this.pointerStartX = e.clientX;
      this.canvas.setPointerCapture(e.pointerId);
    });

    this.canvas.addEventListener('pointermove', (e) => {
      updateNdc(e);
      this.pointerActive = true;
    });

    this.canvas.addEventListener('pointerup', (e) => {
      if (!this.pointerDown) return;
      this.pointerDown = false;
      const dx = e.clientX - this.pointerStartX;
      if (this.magic.getStage() !== 'book') {
        if (Math.abs(dx) > 36) {
          this.magic.nudgeOrbit(dx * 0.008);
        }
        return;
      }
      if (Math.abs(dx) > 42) {
        // Swipe left -> next page, swipe right -> previous page
        this.stepSpread(dx < 0 ? 1 : -1);
      } else {
        // Click right side -> next page / open book; click left side -> previous page
        this.stepSpread(this.pointerNdc.x >= -0.05 ? 1 : -1);
      }
    });

    this.canvas.addEventListener('pointercancel', () => {
      this.pointerDown = false;
    });

    this.canvas.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        this.mouseZoom = e.deltaY < 0;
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
    this.composer?.setSize(w, h);
    this.bloomPass?.setSize(w, h);

    this.camera.aspect = w / Math.max(h, 1);
    this.camera.updateProjectionMatrix();
    this.flameMat.uniforms.uPixelRatio.value = dpr;
    if (this.snowMat) this.snowMat.uniforms.uPixelRatio.value = dpr;
  }

  private buildSnow(): void {
    if (this.snowPoints) {
      this.snowPoints.geometry.dispose();
      this.snowMat?.dispose();
      this.scene.remove(this.snowPoints);
    }

    const spec = QUALITY_PRESETS[this.quality];
    const pos = new Float32Array(spec.snowCount * 3);
    const seeds = new Float32Array(spec.snowCount);
    for (let i = 0; i < spec.snowCount; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 12;
      pos[i * 3 + 1] = (Math.random() - 0.5) * 10;
      pos[i * 3 + 2] = (Math.random() - 0.5) * 7 - 1.5;
      seeds[i] = Math.random();
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));

    const dpr = Math.min(window.devicePixelRatio || 1, spec.pixelRatioCap);
    this.snowMat = new THREE.ShaderMaterial({
      vertexShader: SNOW_VERTEX,
      fragmentShader: SNOW_FRAGMENT,
      uniforms: {
        uTime: { value: this.elapsed },
        uPixelRatio: { value: dpr },
        uColor: { value: new THREE.Color(PALETTES[this.paletteId].snow) },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.snowPoints = new THREE.Points(geo, this.snowMat);
    this.snowPoints.frustumCulled = false;
    this.scene.add(this.snowPoints);
  }

  private loadImage(url: string): Promise<HTMLImageElement> {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('Không thể đọc dữ liệu ảnh.'));
      img.src = url;
    });
  }

  private clearPages(): void {
    for (const sheet of this.pageSheets) {
      sheet.mat.dispose();
      this.bookGroup.remove(sheet.mesh);
    }
    for (const a of this.photoAssets) {
      a.tex.dispose();
      a.asciiTex.dispose();
    }
    this.pageSheets = [];
    this.photoAssets = [];
  }

  async applyConfig(config: GiftConfig, focusPhotoIndex?: number): Promise<void> {
    const qualityChanged = config.quality !== this.quality || !this.snowPoints;
    this.quality = config.quality;
    this.paletteId = config.palette;
    this.style = config.style;
    this.strokeStrength = config.strokeStrength;

    const p = PALETTES[config.palette];
    this.handVisual.setAccent(p.primary);
    this.magic.setAccent(p.primary);
    document.documentElement.style.setProperty('--bg', p.bg);
    document.documentElement.style.setProperty('--accent', p.primary);

    this.backCoverMat.color.set(p.cover);
    this.frontCoverSheet.mat.uniforms.uCoverColor.value.set(p.cover);
    this.frontCoverSheet.mat.uniforms.uGold.value.set(p.primary);
    this.leftBaseSheet.mat.uniforms.uParchment.value.set(p.parchment);
    this.leftBaseSheet.mat.uniforms.uSecondary.value.set(p.secondary);

    if (qualityChanged) {
      this.resize();
      this.buildSnow();
    } else {
      this.snowMat?.uniforms.uColor.value.set(p.snow);
    }

    const imagesKey = config.images.join('||');
    const spec = QUALITY_PRESETS[config.quality];
    const dpr = Math.min(window.devicePixelRatio || 1, spec.pixelRatioCap);

    if (imagesKey === this.lastImagesKey && this.pageSheets.length === config.images.length) {
      for (const sheet of this.pageSheets) {
        const u = sheet.mat.uniforms;
        u.uStyle.value = ART_STYLES[this.style].code;
        u.uStroke.value = this.strokeStrength;
        u.uParchment.value.set(p.parchment);
        u.uPrimary.value.set(p.primary);
        u.uSecondary.value.set(p.secondary);
      }
      if (qualityChanged) {
        this.finale.rebuildTree(
          spec.treeParticles,
          dpr,
          p.primary,
          this.photoAssets.map((a) => a.tint),
        );
        this.magic.rebuildParticles(Math.round(spec.treeParticles * 1.45), dpr, p.primary);
      }
      this.magic.setOrbitPhotos(
        this.photoAssets.map((a) => a.tex),
        p.primary,
      );
      if (focusPhotoIndex !== undefined) this.goToSpread(focusPhotoIndex + 1, false);
      return;
    }

    const seq = ++this.loadSeq;
    const imgs = await Promise.all(config.images.map((url) => this.loadImage(url)));
    if (seq !== this.loadSeq) return;

    this.lastImagesKey = imagesKey;
    this.clearPages();

    const maxAniso = Math.min(this.renderer.capabilities.getMaxAnisotropy(), 16);
    imgs.forEach((img, idx) => {
      const tex = new THREE.Texture(img);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.generateMipmaps = true;
      tex.minFilter = THREE.LinearMipmapLinearFilter;
      tex.magFilter = THREE.LinearFilter;
      tex.anisotropy = maxAniso;
      tex.needsUpdate = true;

      const asciiTex = new THREE.CanvasTexture(renderColorAsciiCanvas(img));
      asciiTex.colorSpace = THREE.SRGBColorSpace;

      const tint = extractDominantColor(img);
      this.photoAssets.push({ tex, asciiTex, tint, w: img.width || 512, h: img.height || 640 });

      const sheet = this.createPageSheet(true, 0, (imgs.length - idx) * 0.008);
      sheet.mat.uniforms.uTex.value = tex;
      sheet.mat.uniforms.uAsciiTex.value = asciiTex;
      sheet.mat.uniforms.uTexel.value.set(1 / (img.width || 512), 1 / (img.height || 640));
      this.pageSheets.push(sheet);
      this.bookGroup.add(sheet.mesh);
    });

    this.finale.rebuildTree(
      spec.treeParticles,
      dpr,
      p.primary,
      this.photoAssets.map((a) => a.tint),
    );
    this.magic.rebuildParticles(Math.round(spec.treeParticles * 1.45), dpr, p.primary);
    this.magic.setOrbitPhotos(
      this.photoAssets.map((a) => a.tex),
      p.primary,
    );

    if (focusPhotoIndex !== undefined) {
      this.goToSpread(focusPhotoIndex + 1, false);
    } else {
      this.goToSpread(Math.min(this.spreadIndex, this.getMaxSpread()), false);
    }
  }

  getMaxSpread(): number {
    return this.pageSheets.length + 1;
  }

  isFinale(): boolean {
    return this.spreadIndex >= this.getMaxSpread() && this.pageSheets.length > 0;
  }

  goToSpread(index: number, playSound = true): void {
    const maxSpread = this.getMaxSpread();
    const next = clamp(index, 0, maxSpread);
    const changed = next !== this.spreadIndex;
    const wasFinale = this.isFinale();
    this.spreadIndex = next;

    // Front cover opens whenever spread >= 1
    this.frontCoverSheet.targetFlip = next >= 1 ? 1 : 0;

    // Page i is flipped to left side when spreadIndex > i + 1
    for (let i = 0; i < this.pageSheets.length; i++) {
      const shouldFlip = next > i + 1 ? 1 : 0;
      this.pageSheets[i].targetFlip = shouldFlip;
      if (next === i + 1) {
        this.pageSheets[i].drawProgress = 0.02;
      }
    }

    if (changed && playSound) this.callbacks.onFlipSound?.();
    if (this.isFinale() !== wasFinale) this.callbacks.onFinaleChange?.(this.isFinale());

    const label =
      next === 0
        ? 'Bìa sách · Chạm hoặc vuốt tay để mở'
        : this.isFinale()
          ? 'Trang cuối · Cây Thông Ánh Sáng'
          : `Trang ${next} / ${this.pageSheets.length}`;
    this.callbacks.onSpreadChange?.(next, maxSpread, label);
  }

  stepSpread(delta: number): void {
    this.goToSpread(this.spreadIndex + delta, true);
  }

  getShowStage(): ShowStage {
    return this.magic.getStage();
  }

  private getStageLabel(stage: ShowStage): string {
    const idx = this.magic.getSelectedPhotoIndex() + 1;
    const total = Math.max(1, this.magic.getPhotoCount());
    if (stage === 'tree') return '🎄 Cây Thông Giáng Sinh · 🖐️ Xòe tay bung biển sao & ảnh';
    if (stage === 'explode') return `✨ Biển Sao · Ảnh ${idx}/${total} · Nghiêng tay đổi ảnh · 🤏 Phóng to`;
    if (stage === 'photo') return `🖼️ Ảnh ${idx}/${total} Cận Cảnh · Nghiêng tay đổi ảnh · ✊ Về Cây Thông`;
    if (stage === 'heart') return '❤️ Trái Tim Giáng Sinh 3D · ✊ Nắm tay về Cây Thông';
    return this.spreadIndex === 0
      ? '📖 Bìa sách · Chạm hoặc vuốt tay để mở'
      : `📖 Trang ${this.spreadIndex} / ${this.pageSheets.length}`;
  }

  setShowStage(next: ShowStage, silent = false): ShowStage {
    const prev = this.magic.getStage();
    this.magic.setStage(next);
    if (!silent && next !== prev) {
      this.callbacks.onMagicEffect?.(next);
    }
    if (next === 'book') {
      this.goToSpread(Math.max(1, this.spreadIndex), false);
    } else {
      this.callbacks.onSpreadChange?.(0, this.getMaxSpread(), this.getStageLabel(next));
    }
    return next;
  }

  /** Cycles seamlessly: Tree -> Explode + 5 Photos -> Photo Zoom -> Giant 3D Heart -> Tree */
  cycleMagicStage(): ShowStage {
    const cur = this.magic.getStage();
    const order: ShowStage[] = ['tree', 'explode', 'photo', 'heart'];
    const idx = order.indexOf(cur);
    const next = idx === -1 ? 'tree' : order[(idx + 1) % order.length];
    return this.setShowStage(next);
  }

  toggleHeartStage(): ShowStage {
    return this.setShowStage(this.magic.getStage() === 'heart' ? 'tree' : 'heart');
  }

  togglePhotoStage(): ShowStage {
    return this.setShowStage(this.magic.getStage() === 'photo' ? 'explode' : 'photo');
  }

  toggleBookMode(): ShowStage {
    return this.setShowStage(this.magic.getStage() === 'book' ? 'tree' : 'book');
  }

  nudgeOrbit(delta: number): void {
    this.magic.nudgeOrbit(delta);
    const stage = this.magic.getStage();
    if (stage === 'explode' || stage === 'photo') {
      this.callbacks.onFlipSound?.();
      this.callbacks.onSpreadChange?.(0, this.getMaxSpread(), this.getStageLabel(stage));
    }
  }

  applyHandControl(ctrl: BookHandControl): void {
    if (!ctrl.active) {
      this.handZoom = false;
      this.handCandlesOut = false;
      this.handTiltX = 0;
      this.handTiltY = 0;
      this.handPalmNdcX = 0;
      this.handVelX = 0;
      this.handVelY = 0;
      this.handLandmarksNdc = [];
      return;
    }

    this.handZoom = ctrl.zoomClose;
    this.handCandlesOut = ctrl.candlesOut;
    this.handTiltX = ctrl.palmNdcX * 0.16;
    this.handTiltY = ctrl.palmNdcY * 0.1;
    this.handOpenness = ctrl.openness;
    this.handPalmNdcX = ctrl.palmNdcX;
    this.handVelX = ctrl.velX;
    this.handVelY = ctrl.velY;
    this.handLandmarksNdc = ctrl.landmarksNdc;

    // Map all 5 fingertips directly into 3D candle flame coordinates
    for (let i = 0; i < 5; i++) {
      const c = ctrl.candles[i];
      const world = this.ndcToBookPlane(c.x, c.y);
      this.candlePositions[i].lerp(world, 0.45);
      this.candlePowers[i] = lerp(this.candlePowers[i], c.lit ? 1.0 : 0.0, 0.25);
    }

    const stage = this.magic.getStage();

    // Direct 4-state hand magic (Tree / Explode + Photos / Photo Zoom / Giant 3D Heart)
    if (stage !== 'book') {
      // Wrist tilt left/right or swipe cleanly switches to next/prev photo in EXPLODE or PHOTO!
      if (ctrl.flipDir !== 0 && (stage === 'explode' || stage === 'photo')) {
        this.magic.stepPhoto(ctrl.flipDir);
        this.callbacks.onFlipSound?.();
        this.callbacks.onSpreadChange?.(0, this.getMaxSpread(), this.getStageLabel(stage));
      }

      if (ctrl.pose === 'heart' || ctrl.triggerSnapHearts) {
        if (stage !== 'heart') this.setShowStage('heart');
      } else if (ctrl.pose === 'fist') {
        if (stage !== 'tree') this.setShowStage('tree');
      } else if (ctrl.pose === 'pinch') {
        if (stage === 'explode' || stage === 'photo') {
          if (stage !== 'photo') this.setShowStage('photo');
        }
      } else if (ctrl.pose === 'open') {
        if (stage !== 'explode') this.setShowStage('explode');
      }
      return;
    }

    // Book mode interactions
    if (ctrl.triggerExplode || ctrl.pose === 'heart') {
      this.setShowStage(ctrl.pose === 'heart' ? 'heart' : 'explode');
      return;
    }

    if (ctrl.flipDir !== 0) {
      this.stepSpread(ctrl.flipDir);
    } else if (this.spreadIndex === 0 && ctrl.pose === 'open' && ctrl.candles.some((c) => c.lit)) {
      this.frontCoverSheet.mat.uniforms.uAwake.value = lerp(
        this.frontCoverSheet.mat.uniforms.uAwake.value as number,
        1.0,
        0.1,
      );
    }
  }

  returnToBook(): void {
    this.setShowStage('book');
  }

  render(dt: number, hasActiveHand: boolean): void {
    this.elapsed += dt;

    // Fallback warm single candle following mouse when webcam isn't active
    if (!hasActiveHand) {
      const targetPt = this.pointerActive
        ? this.ndcToBookPlane(this.pointerNdc.x, this.pointerNdc.y)
        : new THREE.Vector3(Math.sin(this.elapsed * 0.7) * 0.8 + 0.7, Math.cos(this.elapsed * 0.5) * 0.4, 0.85);
      this.candlePositions[0].lerp(targetPt, clamp(dt * 12, 0, 1));
      this.candlePowers[0] = lerp(this.candlePowers[0], 1.0, clamp(dt * 6, 0, 1));
      for (let i = 1; i < 5; i++) this.candlePowers[i] = lerp(this.candlePowers[i], 0, clamp(dt * 8, 0, 1));
    }

    // Sync candle flame particle buffers
    const fPosArr = this.flamePosAttr.array as Float32Array;
    const fPowArr = this.flamePowAttr.array as Float32Array;
    for (let i = 0; i < 5; i++) {
      fPosArr[i * 3] = this.candlePositions[i].x;
      fPosArr[i * 3 + 1] = this.candlePositions[i].y;
      fPosArr[i * 3 + 2] = this.candlePositions[i].z;
      fPowArr[i] = this.candlePowers[i];
    }
    this.flamePosAttr.needsUpdate = true;
    this.flamePowAttr.needsUpdate = true;
    this.flameMat.uniforms.uTime.value = this.elapsed;

    // Smooth book center offset: centered nicely when closed, shifted so spine stays centered when open!
    const openAmt = this.frontCoverSheet.flip;
    const baseRotX = this.isFinale() ? -0.46 : -0.14;
    this.bookGroup.position.x = lerp(-PAGE_W * 0.5, 0, openAmt);
    this.bookGroup.rotation.y = lerp(this.bookGroup.rotation.y, this.handTiltX, clamp(dt * 5, 0, 1));
    this.bookGroup.rotation.x = lerp(this.bookGroup.rotation.x, baseRotX + this.handTiltY, clamp(dt * 4, 0, 1));

    // Smooth camera lean-in on pinch / zoom or finale elevation + explosion micro-shake
    const shake = this.magic.getShakeOffset();
    const isShow = this.magic.getStage() !== 'book';
    const targetCamZ = isShow ? 6.5 : this.isFinale() ? 6.6 : this.handZoom || this.mouseZoom ? 4.35 : 5.85;
    const targetCamY = isShow ? 0.25 : this.isFinale() ? 0.85 : this.handZoom || this.mouseZoom ? 0.1 : 0.35;
    this.camera.position.z = lerp(this.camera.position.z, targetCamZ, clamp(dt * 4.5, 0, 1));
    this.camera.position.y = lerp(this.camera.position.y, targetCamY, clamp(dt * 4.5, 0, 1)) + shake.y;
    this.camera.position.x = Math.sin(this.elapsed * 0.25) * 0.12 + shake.x;
    this.camera.lookAt(0, isShow ? 0.15 : this.isFinale() ? 0.45 : 0, 0);

    // Keep deep velvety midnight sky so gold tree, jewels & hearts pop with high contrast!
    const baseBg = new THREE.Color(PALETTES[this.paletteId].bg);
    const activePhoto = this.magic.getStage() === 'book' && this.spreadIndex >= 1 && this.spreadIndex <= this.photoAssets.length
      ? this.photoAssets[this.spreadIndex - 1]
      : null;
    const targetBg = activePhoto ? baseBg.clone().lerp(activePhoto.tint, 0.05) : baseBg;
    this.moodBg.lerp(targetBg, clamp(dt * 2.5, 0, 1));

    // Animate cover & page flips + z-layering so pages never intersect!
    this.frontCoverSheet.flip = lerp(this.frontCoverSheet.flip, this.frontCoverSheet.targetFlip, clamp(dt * 4.2, 0, 1));
    this.frontCoverSheet.mat.uniforms.uFlip.value = this.frontCoverSheet.flip;
    this.frontCoverSheet.mat.uniforms.uTime.value = this.elapsed;
    this.frontCoverSheet.mesh.position.z = this.frontCoverSheet.flip > 0.5 ? -0.04 : 0.06;

    const ambientTarget = this.handCandlesOut ? 0.2 : 0.58;
    this.leftBaseSheet.mesh.visible = this.frontCoverSheet.flip > 0.22;
    this.leftBaseSheet.mat.uniforms.uTime.value = this.elapsed;
    this.leftBaseSheet.mat.uniforms.uAmbientLight.value = lerp(
      this.leftBaseSheet.mat.uniforms.uAmbientLight.value as number,
      ambientTarget,
      clamp(dt * 5, 0, 1),
    );

    const n = this.pageSheets.length;
    for (let i = 0; i < n; i++) {
      const sheet = this.pageSheets[i];
      sheet.flip = lerp(sheet.flip, sheet.targetFlip, clamp(dt * 4.8, 0, 1));
      if (this.spreadIndex === i + 1) {
        sheet.drawProgress = Math.min(1, sheet.drawProgress + dt * 0.44);
      }

      // Cascading z-stacking: right pages stack top-down, flipped left pages stack bottom-up!
      const zRight = (n - i) * 0.008;
      const zLeft = (i + 1) * 0.008;
      sheet.mesh.position.z = sheet.flip < 0.5 ? zRight : zLeft;

      const u = sheet.mat.uniforms;
      u.uFlip.value = sheet.flip;
      u.uDrawProgress.value = sheet.drawProgress;
      u.uTime.value = this.elapsed;
      u.uAmbientLight.value = lerp(u.uAmbientLight.value as number, ambientTarget, clamp(dt * 5, 0, 1));
    }

    this.bookGroup.visible = this.magic.getStage() === 'book';
    this.finale.update(dt, openAmt, this.isFinale() && this.magic.getStage() === 'book');
    this.magic.update(
      dt,
      this.camera,
      this.candlePositions,
      this.candlePowers,
      this.handPalmNdcX,
      this.handVelX,
      this.handVelY,
      hasActiveHand,
    );
    this.handVisual.update(
      dt,
      this.camera,
      this.handLandmarksNdc,
      this.handOpenness,
    );
    if (this.snowMat) this.snowMat.uniforms.uTime.value = this.elapsed;

    // Selective HDR Bloom on Medium/High, direct WebGL render on Low for weak GPUs
    if (QUALITY_PRESETS[this.quality].useBloom && this.composer) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }
  }
}
