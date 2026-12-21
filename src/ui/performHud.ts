export interface PerformHudHandle {
  enter: (message: string, hasCamera: boolean) => void;
  exit: () => void;
  setGesture: (label: string) => void;
  setRevealVisible: (visible: boolean) => void;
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
      hintEl.textContent = hasCamera
        ? 'Xòe tay: xoay · Chụm ngón: zoom · Nắm rồi xòe: bung tuyết · H gợi ý · Esc thoát'
        : 'Kéo chuột / mũi tên: xoay · Space: bung tuyết · R: về giữa · H gợi ý · Esc thoát';
      hintEl.classList.add('visible');
      hintShown = true;
      scheduleHideHint(18000);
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
    setRevealVisible: (visible) => {
      if (!msgEl.textContent) return;
      msgEl.classList.toggle('visible', visible);
    },
    toggleHint: () => {
      hintShown = !hintShown;
      hintEl.classList.toggle('visible', hintShown);
      if (hintShown) scheduleHideHint(15000);
    },
  };
}
