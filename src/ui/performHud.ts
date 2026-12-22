export interface PerformHudHandle {
  enter: (message: string, hasCamera: boolean) => void;
  updateCameraHint: (hasCamera: boolean) => void;
  setFinaleMessageVisible: (visible: boolean) => void;
  exit: () => void;
  setGesture: (label: string) => void;
  toggleHint: () => void;
}

export function mountPerformHud(container: HTMLElement): PerformHudHandle {
  container.innerHTML = `
    <div class="gesture-pill" id="gesture-pill"></div>
    <div class="perform-message" id="perform-message"></div>
    <div class="perform-hint" id="perform-hint"></div>
  `;

  const pill = container.querySelector('#gesture-pill') as HTMLElement;
  const msgEl = container.querySelector('#perform-message') as HTMLElement;
  const hintEl = container.querySelector('#perform-hint') as HTMLElement;
  let hintTimer: number | null = null;
  let hintShown = false;

  const setHintText = (hasCamera: boolean) => {
    hintEl.textContent = hasCamera
      ? '🕯️ 5 ngón = 5 nến · Vuốt lật trang · ✊→🖐️ Nổ bùm · Xòe/khép nắn Cây Thông · ✨ Búng tay bắn tim · Esc thoát'
      : 'Rê chuột soi nến · Space: Nổ bùm sách → Cây Thông → Sách · F: Búng tay bắn tim · ← → lật trang · 1/2/3 đổi kiểu · Esc thoát';
  };

  const scheduleHideHint = (ms: number) => {
    if (hintTimer !== null) window.clearTimeout(hintTimer);
    hintTimer = window.setTimeout(() => {
      hintEl.classList.remove('visible');
      hintShown = false;
    }, ms);
  };

  return {
    enter: (message, hasCamera) => {
      msgEl.textContent = message;
      msgEl.classList.remove('visible');
      setHintText(hasCamera);
      hintEl.classList.add('visible');
      hintShown = true;
      scheduleHideHint(16000);
    },
    updateCameraHint: (hasCamera) => {
      setHintText(hasCamera);
    },
    setFinaleMessageVisible: (visible) => {
      if (!msgEl.textContent) return;
      msgEl.classList.toggle('visible', visible);
    },
    exit: () => {
      pill.classList.remove('visible');
      msgEl.classList.remove('visible');
      hintEl.classList.remove('visible');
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
