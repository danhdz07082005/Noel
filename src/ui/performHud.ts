export interface PerformHudHandle {
  enter: (message: string, hasCamera: boolean, showPip: boolean) => void;
  updateCameraHint: (hasCamera: boolean) => void;
  setFinaleMessageVisible: (visible: boolean) => void;
  setPipVisible: (visible: boolean) => void;
  getPipCanvas: () => HTMLCanvasElement | null;
  exit: () => void;
  setGesture: (label: string) => void;
  toggleHint: () => void;
}

export function mountPerformHud(
  container: HTMLElement,
  onTogglePip: () => void,
  onOpenGuide: () => void,
): PerformHudHandle {
  container.innerHTML = `
    <div class="gesture-pill" id="gesture-pill"></div>
    <div class="perform-message" id="perform-message"></div>
    <button type="button" class="pip-reopen hidden" id="pip-reopen" title="Hiện ô camera cử chỉ tay (phím C)">📷</button>
    <div class="pip-box hidden" id="pip-box">
      <canvas id="pip-canvas" width="184" height="116"></canvas>
      <button type="button" class="pip-close" id="pip-close" title="Ẩn camera (phím C)">×</button>
    </div>
    <button type="button" class="hud-help-btn hidden" id="hud-help-btn" title="Hướng dẫn sử dụng (phím H)">?</button>
    <div class="perform-hint" id="perform-hint"></div>
  `;

  const pill = container.querySelector('#gesture-pill') as HTMLElement;
  const msgEl = container.querySelector('#perform-message') as HTMLElement;
  const hintEl = container.querySelector('#perform-hint') as HTMLElement;
  const pipBox = container.querySelector('#pip-box') as HTMLElement;
  const pipReopen = container.querySelector('#pip-reopen') as HTMLElement;
  const helpBtn = container.querySelector('#hud-help-btn') as HTMLElement;
  const pipCanvas = container.querySelector('#pip-canvas') as HTMLCanvasElement;
  let hintTimer: number | null = null;
  let hintShown = false;
  let camAvailable = false;

  container.querySelector('#pip-close')?.addEventListener('click', onTogglePip);
  pipReopen.addEventListener('click', onTogglePip);
  helpBtn.addEventListener('click', onOpenGuide);

  const setHintText = (hasCamera: boolean) => {
    hintEl.textContent = hasCamera
      ? '✊ Cây Thông · 🖐️ Bung Ảnh (nghiêng tay đổi ảnh) · 🤏 Phóng to · ❤️ 2 tay Trái Tim · B Sách · C Ô cam · Esc'
      : 'Space: Cây Thông ↔ Biển Sao ↔ Ảnh ↔ Trái Tim · ← → đổi ảnh · P: Phóng ảnh · F: Trái Tim · B: Sách · C: Ô cam · Esc';
  };

  const scheduleHideHint = (ms: number) => {
    if (hintTimer !== null) window.clearTimeout(hintTimer);
    hintTimer = window.setTimeout(() => {
      hintEl.classList.remove('visible');
      hintShown = false;
    }, ms);
  };

  return {
    enter: (message, hasCamera, showPip) => {
      camAvailable = hasCamera;
      msgEl.textContent = message;
      msgEl.classList.remove('visible');
      setHintText(hasCamera);
      hintEl.classList.add('visible');
      hintShown = true;
      pipBox.classList.toggle('hidden', !hasCamera || !showPip);
      pipReopen.classList.toggle('hidden', !hasCamera || showPip);
      helpBtn.classList.remove('hidden');
      scheduleHideHint(16000);
    },
    updateCameraHint: (hasCamera) => {
      camAvailable = hasCamera;
      setHintText(hasCamera);
      if (!hasCamera) {
        pipBox.classList.add('hidden');
        pipReopen.classList.add('hidden');
      }
    },
    setFinaleMessageVisible: (visible) => {
      if (!msgEl.textContent) return;
      msgEl.classList.toggle('visible', visible);
    },
    setPipVisible: (visible) => {
      pipBox.classList.toggle('hidden', !visible);
      pipReopen.classList.toggle('hidden', !camAvailable || visible);
    },
    getPipCanvas: () => pipCanvas,
    exit: () => {
      pill.classList.remove('visible');
      msgEl.classList.remove('visible');
      hintEl.classList.remove('visible');
      pipBox.classList.add('hidden');
      pipReopen.classList.add('hidden');
      helpBtn.classList.add('hidden');
      if (hintTimer !== null) window.clearTimeout(hintTimer);
    },
    setGesture: (label) => {
      if (!label) {
        pill.classList.remove('visible');
        return;
      }
      pill.textContent = label;
      pill.classList.add('visible');
    },
    toggleHint: () => {
      hintShown = !hintShown;
      hintEl.classList.toggle('visible', hintShown);
      if (hintShown) scheduleHideHint(14000);
    },
  };
}
