import { createDefaultGiftConfig } from './config/defaultGift';
import { AudioEngine } from './core/audioEngine';
import { exportGiftHtml } from './core/giftExporter';
import { BookScene } from './scene/bookScene';
import './style.css';
import { QUALITY_PRESETS, type AppMode, type ArtStyle, type GiftConfig, type HandFrame } from './types';
import { mountCreatePanel } from './ui/createPanel';
import { mountGuideModal } from './ui/guideModal';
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
let fpsSampleStart = 0;
let fpsFrames = 0;
let fpsChecked = false;

const canvas = document.getElementById('scene-canvas') as HTMLCanvasElement;
const openLayer = document.getElementById('open-layer') as HTMLElement;
const createEl = document.getElementById('create-panel') as HTMLElement;
const performEl = document.getElementById('perform-hud') as HTMLElement;
const toastEl = document.getElementById('toast') as HTMLElement;
const videoEl = document.getElementById('webcam-video') as HTMLVideoElement;

const pageTag = document.createElement('div');
pageTag.className = 'counter-tag';
document.getElementById('app')?.appendChild(pageTag);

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
  if (mode === 'perform') hud.updateCameraHint(status === 'active');
  if (status === 'denied' || status === 'unavailable' || status === 'error') {
    if (detail) showToast(detail, 3400);
  }
});

const scene = new BookScene(canvas, {
  onSpreadChange: (_spread, _total, label) => {
    pageTag.textContent = label;
  },
  onFlipSound: () => {
    if (mode !== 'open') audio.playPageFlip();
  },
  onFinaleChange: (active) => {
    hud.setFinaleMessageVisible(active);
    if (active && mode !== 'open') {
      audio.playExplodeBurst();
      audio.startRevealLoop();
    } else {
      audio.stopRevealLoop();
    }
  },
  onMagicEffect: (kind) => {
    if (kind === 'explode') {
      audio.playExplodeBurst();
      audio.startRevealLoop('wish');
      hud.setFinaleMessageVisible(false);
    } else if (kind === 'photo') {
      audio.playSnapChime();
      hud.setFinaleMessageVisible(false);
    } else if (kind === 'heart') {
      audio.playSnapChime();
      audio.playSparkle();
      audio.startRevealLoop('silent');
      hud.setFinaleMessageVisible(true);
    } else if (kind === 'tree') {
      audio.playSparkle();
      audio.startRevealLoop('silent');
      hud.setFinaleMessageVisible(false);
    } else {
      audio.startRevealLoop('wish');
      hud.setFinaleMessageVisible(false);
    }
  },
});

const guide = mountGuideModal(document.getElementById('app') as HTMLElement);

const hud = mountPerformHud(
  performEl,
  () => {
    config.mirrorEnabled = !config.mirrorEnabled;
    hud.setPipVisible(config.mirrorEnabled && tracker.getStatus() === 'active');
  },
  () => guide.open(),
);

const createPanel = mountCreatePanel(createEl, config, {
  onConfigChange: (next, focusIndex) => {
    config = next;
    audio.setEnabled(config.audioEnabled);
    void scene.applyConfig(config, focusIndex);
  },
  onSelectPhoto: (index) => {
    scene.setShowStage('book', true);
    scene.goToSpread(index + 1, true);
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
  onOpenGuide: () => guide.open(),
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
    scene.setShowStage('book', true);
    scene.goToSpread(1, false);
  },
  onOpenGuide: () => guide.open(),
});

function setMode(next: AppMode): void {
  mode = next;
  scene.setCreateOffset(next === 'create');
  if (next === 'open') {
    openOverlay.show();
    createPanel.hide();
    hud.exit();
    audio.stopRevealLoop();
    pageTag.classList.add('hidden');
  } else if (next === 'create') {
    openOverlay.hide();
    createPanel.show();
    hud.exit();
    audio.stopRevealLoop();
    pageTag.classList.remove('hidden');
    scene.setShowStage('book', true);
    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => undefined);
    }
  } else {
    openOverlay.hide();
    createPanel.hide();
    pageTag.classList.remove('hidden');
    hud.enter(config.message, tracker.getStatus() === 'active', config.mirrorEnabled);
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

function enterPerform(): void {
  void audio.unlock();
  if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
    void document.documentElement.requestFullscreen().catch(() => undefined);
  }
  fsm.reset();
  fpsSampleStart = performance.now() + 600;
  fpsFrames = 0;
  fpsChecked = config.quality === 'low';
  setMode('perform');
  // Start Perform straight on the lush 7-tier 3D Christmas Tree + 7 Luxury Gift Boxes + Silent Night music box!
  scene.setShowStage('tree', true);
  audio.startRevealLoop('silent');

  if (tracker.getStatus() === 'off') {
    void tracker.start().then((ok) => {
      if (ok && mode === 'perform') {
        hud.updateCameraHint(true);
        hud.setPipVisible(config.mirrorEnabled);
        showToast('✨ Đã bật camera cử chỉ tay — bấm C để ẩn/hiện ô góc!', 2800);
      }
    });
  }
}

function switchStyle(style: ArtStyle): void {
  config.style = style;
  createPanel.syncConfig(config);
  void scene.applyConfig(config);
  audio.playSparkle();
}

window.addEventListener('keydown', (e) => {
  if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
  if (e.key === 'Escape') {
    if (guide.isOpen()) {
      guide.close();
      return;
    }
    setMode(isGiftOnly ? 'open' : 'create');
  } else if (e.key === 'h' || e.key === 'H') {
    guide.toggle();
  } else if (e.key === 'ArrowLeft') {
    if (scene.getShowStage() === 'book') scene.stepSpread(-1);
    else scene.nudgeOrbit(-0.55);
  } else if (e.key === 'ArrowRight') {
    if (scene.getShowStage() === 'book') scene.stepSpread(1);
    else scene.nudgeOrbit(0.55);
  } else if (e.key === ' ') {
    e.preventDefault();
    scene.cycleMagicStage();
  } else if (e.key === 'p' || e.key === 'P') {
    scene.togglePhotoStage();
  } else if (e.key === 'b' || e.key === 'B') {
    scene.toggleBookMode();
  } else if (e.key === 'c' || e.key === 'C') {
    config.mirrorEnabled = !config.mirrorEnabled;
    hud.setPipVisible(config.mirrorEnabled && tracker.getStatus() === 'active');
  } else if (e.key === 'f' || e.key === 'F') {
    scene.toggleHeartStage();
  } else if (e.key === 'm' || e.key === 'M') {
    config.audioEnabled = !config.audioEnabled;
    audio.setEnabled(config.audioEnabled);
    createPanel.syncConfig(config);
    showToast(config.audioEnabled ? '🎵 Đã bật hộp nhạc Noel' : '🔇 Đã tắt âm thanh', 1800);
  } else if (e.key === '1') {
    switchStyle('original');
  } else if (e.key === '2') {
    switchStyle('pixel');
  } else if (e.key === '3') {
    switchStyle('ascii');
  }
});

window.addEventListener('resize', () => scene.resize());

setMode('open');
void scene.applyConfig(config);

let lastTime = performance.now();
function tick(now: number): void {
  const dt = Math.min((now - lastTime) / 1000, 0.05);
  lastTime = now;

  let handActive = false;
  try {
    if (tracker.getStatus() === 'active') {
      const spec = QUALITY_PRESETS[config.quality];
      const frame = tracker.detect(now, spec.detectionFps);
      if (frame) latestHandFrame = frame;
      else if (now - (latestHandFrame?.timestampMs ?? 0) > 240) latestHandFrame = null;

      if (mode === 'create') {
        const preview = createPanel.getPreviewCanvas();
        if (preview) tracker.drawPreview(preview, latestHandFrame);
      } else if (mode === 'perform' && config.mirrorEnabled) {
        const pip = hud.getPipCanvas();
        if (pip) tracker.drawPreview(pip, latestHandFrame);
      }

      const ctrl = fsm.update(latestHandFrame, now);
      handActive = ctrl.active;
      if (mode === 'perform') {
        hud.setGesture(ctrl.label);
        if (ctrl.speed > 0.045) audio.playVelocityShimmer(ctrl.speed, now);
      }
      scene.applyHandControl(ctrl);
    }
  } catch {
    // Keep 3D render loop resilient
  }

  // 3-second real FPS auto-downgrade guard for weak office laptops
  if (mode === 'perform' && !fpsChecked && now >= fpsSampleStart) {
    fpsFrames++;
    const elapsedSec = (now - fpsSampleStart) / 1000;
    if (elapsedSec >= 3.0) {
      fpsChecked = true;
      const avgFps = fpsFrames / elapsedSec;
      if (avgFps < 24 && config.quality !== 'low') {
        config = { ...config, quality: 'low' };
        createPanel.syncConfig(config);
        void scene.applyConfig(config);
        showToast('⚡ Đã tự chuyển mức Nhẹ để máy chạy mượt ổn định', 2800);
      }
    }
  }

  scene.render(dt, handActive);
  requestAnimationFrame(tick);
}

requestAnimationFrame(tick);
