import { createDefaultGiftConfig } from './config/defaultGift';
import { AudioEngine } from './core/audioEngine';
import { exportGiftHtml } from './core/giftExporter';
import { OrbScene } from './scene/orbScene';
import './style.css';
import type { AppMode, GiftConfig, HandFrame } from './types';
import { QUALITY_PRESETS } from './types';
import { mountCreatePanel } from './ui/createPanel';
import { mountOpenOverlay } from './ui/openOverlay';
import { mountPerformHud } from './ui/performHud';
import { GestureFsm } from './vision/gestureFsm';
import { HandTracker } from './vision/handTracker';

const injectedGift = window.__NOEL_GIFT_DATA__ ?? null;
const isGiftOnly = Boolean(injectedGift);
let config: GiftConfig = injectedGift ? { ...createDefaultGiftConfig(), ...injectedGift } : createDefaultGiftConfig();
let mode: AppMode = 'open';
let latestHandFrame: HandFrame | null = null;
let prevFsmState = 'idle';

const canvas = document.getElementById('scene-canvas') as HTMLCanvasElement;
const openLayer = document.getElementById('open-layer') as HTMLElement;
const createEl = document.getElementById('create-panel') as HTMLElement;
const performEl = document.getElementById('perform-hud') as HTMLElement;
const toastEl = document.getElementById('toast') as HTMLElement;
const videoEl = document.getElementById('webcam-video') as HTMLVideoElement;

const angleTag = document.createElement('div');
angleTag.className = 'angle-tag';
document.getElementById('app')?.appendChild(angleTag);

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
  if (status === 'denied' || status === 'unavailable' || status === 'error') {
    if (detail) showToast(detail, 3600);
  }
});

const scene = new OrbScene(canvas, {
  onSnap: () => {
    if (mode !== 'open') audio.playSnapChime();
  },
  onAutoDowngrade: () => {
    if (config.quality === 'low') return;
    config.quality = 'low';
    createPanel.syncConfig(config);
    void scene.applyConfig(config);
    showToast('Đã tự chuyển sang chế độ mượt (Thấp).');
  },
  onAngleChange: (deg, snapped) => {
    angleTag.textContent = `${deg}°${snapped ? ' · Đã khóa nét' : ''}`;
  },
});

const hud = mountPerformHud(performEl);

const createPanel = mountCreatePanel(createEl, config, {
  onConfigChange: (next) => {
    config = next;
    audio.setEnabled(config.audioEnabled);
    void scene.applyConfig(config);
  },
  onStartPerform: () => {
    void enterPerform();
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
        showToast(err instanceof Error ? err.message : 'Không xuất được file .html.', 3800);
      }
    })();
  },
  onResetDemo: () => {
    config = { ...createDefaultGiftConfig(), palette: config.palette, quality: config.quality };
    createPanel.syncConfig(config);
    void scene.applyConfig(config);
    showToast('Đã nạp lại cặp ảnh mẫu.');
  },
  onError: (msg) => showToast(msg, 3400),
});

const openOverlay = mountOpenOverlay(openLayer, isGiftOnly, {
  onOpenGift: () => {
    void (async () => {
      await audio.unlock();
      audio.playSparkle();
      await enterPerform();
    })();
  },
  onCustomize: () => {
    void (async () => {
      await audio.unlock();
      setMode('create');
    })();
  },
});

function setMode(next: AppMode): void {
  mode = next;
  if (next === 'open') {
    openOverlay.show();
    createPanel.hide();
    hud.exit();
    angleTag.classList.add('hidden');
  } else if (next === 'create') {
    openOverlay.hide();
    createPanel.show();
    hud.exit();
    audio.stopRevealLoop();
    angleTag.classList.remove('hidden');
    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => undefined);
    }
  } else {
    openOverlay.hide();
    createPanel.hide();
    angleTag.classList.add('hidden');
    hud.enter(config.message, tracker.getStatus() === 'active');
  }
}

async function toggleCamera(): Promise<boolean> {
  if (tracker.getStatus() === 'active' || tracker.getStatus() === 'loading') {
    tracker.stop();
    fsm.reset();
    return false;
  }
  const allowTwo = config.twoHandEnabled && QUALITY_PRESETS[config.quality].allowTwoHands;
  return tracker.start(allowTwo);
}

async function enterPerform(): Promise<void> {
  await audio.unlock();
  if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
    void document.documentElement.requestFullscreen().catch(() => undefined);
  }
  if (tracker.getStatus() === 'off') {
    const allowTwo = config.twoHandEnabled && QUALITY_PRESETS[config.quality].allowTwoHands;
    await tracker.start(allowTwo);
  }
  fsm.reset();
  setMode('perform');
}

// Keyboard fallback & shortcuts (always available)
window.addEventListener('keydown', (e) => {
  if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
  if (e.key === 'Escape') {
    setMode(isGiftOnly ? 'open' : 'create');
  } else if (e.key === 'h' || e.key === 'H') {
    if (mode === 'perform') hud.toggleHint();
  } else if (e.key === 'ArrowLeft') {
    scene.nudgeOrbit(0.24);
  } else if (e.key === 'ArrowRight') {
    scene.nudgeOrbit(-0.24);
  } else if (e.key === ' ') {
    e.preventDefault();
    scene.triggerBurstDemo();
    audio.playExplodeBurst();
  } else if (e.key === 'r' || e.key === 'R') {
    scene.resetView();
    audio.playSparkle();
  }
});

window.addEventListener('resize', () => scene.resize());

// Start in Open mode so user gesture unlocks Web Audio cleanly
setMode('open');
void scene.applyConfig(config);

let lastTime = performance.now();
function tick(now: number): void {
  const dt = Math.min((now - lastTime) / 1000, 0.05);
  lastTime = now;

  const spec = QUALITY_PRESETS[config.quality];
  const allowTwo = config.twoHandEnabled && spec.allowTwoHands;

  if (tracker.getStatus() === 'active') {
    const frame = tracker.detect(now, spec.detectionFps, allowTwo);
    if (frame) latestHandFrame = frame;
    else if (now - (latestHandFrame?.timestampMs ?? 0) > 220) latestHandFrame = null;

    if (mode === 'create') {
      const preview = createPanel.getPreviewCanvas();
      if (preview) tracker.drawPreview(preview, latestHandFrame);
    }

    const out = fsm.update(latestHandFrame, now);
    if (mode === 'perform') {
      hud.setGesture(out.gestureLabel);
      hud.setRevealVisible(out.revealActive || out.state === 'snapped');
      if (out.state === 'explode' && prevFsmState !== 'explode') audio.playExplodeBurst();
      if (out.state === 'reveal' && prevFsmState !== 'reveal') audio.startRevealLoop();
      if (out.state !== 'reveal' && prevFsmState === 'reveal') audio.stopRevealLoop();
      prevFsmState = out.state;
    }

    scene.applyExternalControl(
      out.deltaYaw,
      out.deltaPitch,
      out.targetZoom,
      out.explodeFactor,
      out.chargeFactor,
      out.revealActive,
      out.handWorldX,
      out.handWorldY,
      out.handActive,
    );
  }

  scene.render(dt, now);
  requestAnimationFrame(tick);
}

requestAnimationFrame(tick);
