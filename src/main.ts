import { createDefaultGiftConfig } from './config/defaultGift';
import { AudioEngine } from './core/audioEngine';
import { exportGiftHtml } from './core/giftExporter';
import { GalleryScene } from './scene/galleryScene';
import './style.css';
import { QUALITY_PRESETS, type AppMode, type ArtStyle, type GiftConfig, type HandFrame } from './types';
import { mountCreatePanel } from './ui/createPanel';
import { mountOpenOverlay } from './ui/openOverlay';
import { mountPerformHud } from './ui/performHud';
import { GestureFsm } from './vision/gestureFsm';
import { HandTracker } from './vision/handTracker';

const injectedGift = window.__NOEL_GIFT_DATA__ ?? null;
const isGiftOnly = Boolean(injectedGift);
let config: GiftConfig = injectedGift
  ? { ...createDefaultGiftConfig(), ...injectedGift }
  : createDefaultGiftConfig();
let mode: AppMode = 'open';
let latestHandFrame: HandFrame | null = null;

const canvas = document.getElementById('scene-canvas') as HTMLCanvasElement;
const openLayer = document.getElementById('open-layer') as HTMLElement;
const createEl = document.getElementById('create-panel') as HTMLElement;
const performEl = document.getElementById('perform-hud') as HTMLElement;
const toastEl = document.getElementById('toast') as HTMLElement;
const videoEl = document.getElementById('webcam-video') as HTMLVideoElement;

const counterTag = document.createElement('div');
counterTag.className = 'counter-tag';
document.getElementById('app')?.appendChild(counterTag);

let toastTimer: number | null = null;
function showToast(msg: string, ms = 2800): void {
  toastEl.textContent = msg;
  toastEl.classList.add('visible');
  if (toastTimer !== null) window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toastEl.classList.remove('visible'), ms);
}

const audio = new AudioEngine();
audio.setEnabled(config.audioEnabled);

const fsm = new GestureFsm();
const tracker = new HandTracker(videoEl, (status, detail) => {
  createPanel.setCameraStatus(status, detail);
  if (mode === 'perform') {
    hud.updateCameraHint(status === 'active');
  }
  if (status === 'denied' || status === 'unavailable' || status === 'error') {
    if (detail) showToast(detail, 3400);
  }
});

const scene = new GalleryScene(canvas, {
  onFocusChange: (index, total) => {
    counterTag.textContent = `Ảnh ${index + 1} / ${total}`;
  },
  onGrabStart: () => {
    if (mode !== 'open') audio.playSparkle();
  },
  onGrabRelease: () => {
    if (mode !== 'open') audio.playSnapChime();
  },
});

const hud = mountPerformHud(performEl);

const createPanel = mountCreatePanel(createEl, config, {
  onConfigChange: (next, focusIndex) => {
    config = next;
    audio.setEnabled(config.audioEnabled);
    void scene.applyConfig(config, focusIndex);
  },
  onSelectPhoto: (index) => {
    scene.focusCard(index, true);
    audio.playSparkle();
  },
  onStartPerform: () => {
    enterPerform();
  },
  onToggleCamera: () => {
    void toggleCamera();
  },
  onExportHtml: () => {
    void (async () => {
      try {
        await exportGiftHtml(config);
        showToast('Đã xuất hộp quà noel-orb-gift.html!');
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Không xuất được file .html.', 3600);
      }
    })();
  },
  onResetDemo: () => {
    config = {
      ...createDefaultGiftConfig(),
      style: config.style,
      palette: config.palette,
      quality: config.quality,
    };
    createPanel.syncConfig(config);
    void scene.applyConfig(config, 0);
    showToast('Đã nạp lại bộ ảnh mẫu.');
  },
  onError: (msg) => showToast(msg, 3200),
});

const openOverlay = mountOpenOverlay(openLayer, isGiftOnly, {
  onOpenGift: () => {
    void audio.unlock().then(() => audio.playSparkle());
    enterPerform();
  },
  onCustomize: () => {
    void audio.unlock();
    setMode('create');
  },
});

function setMode(next: AppMode): void {
  mode = next;
  if (next === 'open') {
    openOverlay.show();
    createPanel.hide();
    hud.exit();
    counterTag.classList.add('hidden');
  } else if (next === 'create') {
    openOverlay.hide();
    createPanel.show();
    hud.exit();
    audio.stopRevealLoop();
    counterTag.classList.remove('hidden');
    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => undefined);
    }
  } else {
    openOverlay.hide();
    createPanel.hide();
    counterTag.classList.add('hidden');
    hud.enter(config.message, tracker.getStatus() === 'active');
  }
}

async function toggleCamera(): Promise<boolean> {
  if (tracker.getStatus() === 'active' || tracker.getStatus() === 'loading') {
    tracker.stop();
    fsm.reset();
    return false;
  }
  return tracker.start();
}

/**
 * Enters Perform mode IMMEDIATELY without blocking on camera / MediaPipe downloads.
 */
function enterPerform(): void {
  void audio.unlock();
  if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
    void document.documentElement.requestFullscreen().catch(() => undefined);
  }
  fsm.reset();
  setMode('perform');
  scene.replayDrawAndBurst();

  if (tracker.getStatus() === 'off') {
    void tracker.start().then((ok) => {
      if (ok && mode === 'perform') {
        hud.updateCameraHint(true);
        showToast('Đã kết nối cử chỉ tay — giơ ngón trỏ hoặc chụm ngón!', 2600);
      }
    });
  }
}

function switchStyle(style: ArtStyle): void {
  config.style = style;
  createPanel.syncConfig(config);
  void scene.applyConfig(config);
  scene.replayDrawAndBurst();
  audio.playSparkle();
}

window.addEventListener('keydown', (e) => {
  if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
  if (e.key === 'Escape') {
    setMode(isGiftOnly ? 'open' : 'create');
  } else if (e.key === 'h' || e.key === 'H') {
    if (mode === 'perform') hud.toggleHint();
  } else if (e.key === 'ArrowLeft') {
    scene.stepGallery(-1);
    audio.playSparkle();
  } else if (e.key === 'ArrowRight') {
    scene.stepGallery(1);
    audio.playSparkle();
  } else if (e.key === ' ') {
    e.preventDefault();
    const dancing = scene.toggleStardustDance();
    audio.playExplodeBurst();
    if (dancing) {
      audio.startRevealLoop();
      showToast('✨ Bung 10.000 hạt sao! Rê tay/chuột để múa, giữ chuột tạo xoáy thiên hà', 3000);
    } else {
      audio.stopRevealLoop();
    }
  } else if (e.key === '1') {
    switchStyle('sketch');
  } else if (e.key === '2') {
    switchStyle('pixel');
  } else if (e.key === '3') {
    switchStyle('ascii');
  }
});

window.addEventListener('resize', () => scene.resize());

setMode('open');
void scene.applyConfig(config, 0);

let lastTime = performance.now();
function tick(now: number): void {
  const dt = Math.min((now - lastTime) / 1000, 0.05);
  lastTime = now;

  try {
    if (tracker.getStatus() === 'active') {
      const spec = QUALITY_PRESETS[config.quality];
      const frame = tracker.detect(now, spec.detectionFps);
      if (frame) latestHandFrame = frame;
      else if (now - (latestHandFrame?.timestampMs ?? 0) > 220) latestHandFrame = null;

      if (mode === 'create') {
        const preview = createPanel.getPreviewCanvas();
        if (preview) tracker.drawPreview(preview, latestHandFrame);
      }

      const ctrl = fsm.update(latestHandFrame, now);
      if (mode === 'perform') hud.setGesture(ctrl.label);
      if (ctrl.triggerRedraw) {
        audio.playExplodeBurst();
        if (!scene.isDancing()) audio.startRevealLoop();
        else audio.stopRevealLoop();
      }
      scene.applyHandControl(ctrl);
    }
  } catch {
    // Keep 3D render loop resilient even if a webcam frame throws
  }

  scene.render(dt);
  requestAnimationFrame(tick);
}

requestAnimationFrame(tick);
