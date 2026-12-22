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
): PerformHudHandle {
  container.innerHTML = `
    <div class="gesture-pill" id="gesture-pill"></div>
    <div class="perform-message" id="perform-message"></div>
    <div class="pip-box hidden" id="pip-box">
      <canvas id="pip-canvas" width="184" height="116"></canvas>
      <button type="button" class="pip-close" id="pip-close" title="Ẩn/hiện camera (phím C)">×</button>
    </div>
    <div class="perform-hint" id="perform-hint"></div>
  `;

  const pill = container.querySelector('#gesture-pill') as HTMLElement;
  const msgEl = container.querySelector('#perform-message') as HTMLElement;
  const hintEl = container.querySelector('#perform-hint') as HTMLElement;
  const pipBox = container.querySelector('#pip-box') as HTMLElement;
  const pipCanvas = container.querySelector('#pip-canvas') as HTMLCanvasElement;
  let hintTimer: number | null = null;
  let hintShown = false;

  container.querySelector('#pip-close')?.addEventListener('click', onTogglePip);

  const setHintText = (hasCamera: boolean) => {
    hintEl.textContent = hasCamera
      ? '✊ Cây Thông · 🖐️ Bung Biển Sao & Ảnh · 🤏 Phóng to ảnh · ❤️ Ghép 2 tay Trái Tim · B Sách · C Ô cam · Esc thoát'
      : 'Space: Cây Thông ↔ Biển Sao ↔ Ảnh ↔ Trái Tim · P: Phóng ảnh · F: Trái Tim · ← → xoay · B: Sách · C: Ô cam · Esc thoát';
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
      msgEl.textContent = message;
      msgEl.classList.remove('visible');
      setHintText(hasCamera);
      hintEl.classList.add('visible');
      hintShown = true;
      pipBox.classList.toggle('hidden', !hasCamera || !showPip);
      scheduleHideHint(16000);
    },
    updateCameraHint: (hasCamera) => {
      setHintText(hasCamera);
    },
    setFinaleMessageVisible: (visible) => {
      if (!msgEl.textContent) return;
      msgEl.classList.toggle('visible', visible);
    },
    setPipVisible: (visible) => {
      pipBox.classList.toggle('hidden', !visible);
    },
    getPipCanvas: () => pipCanvas,
    exit: () => {
      pill.classList.remove('visible');
      msgEl.classList.remove('visible');
      hintEl.classList.remove('visible');
      pipBox.classList.add('hidden');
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
