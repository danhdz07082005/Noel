export interface PerformHudHandle {
  enter: (message: string, hasCamera: boolean) => void;
  updateCameraHint: (hasCamera: boolean) => void;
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
      ? '✋ Lướt tranh · 🤏 Kéo dây / Xoáy hạt · ✊→✋ Bung múa 10.000 hạt sao · 1/2/3 đổi kiểu · Esc thoát'
      : 'Kéo tranh bằng dây · Space: Bung múa 10.000 hạt sao (giữ chuột tạo xoáy) · ← → lướt · 1/2/3 đổi kiểu · Esc thoát';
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
      msgEl.classList.toggle('visible', Boolean(message));
      setHintText(hasCamera);
      hintEl.classList.add('visible');
      hintShown = true;
      scheduleHideHint(16000);
    },
    updateCameraHint: (hasCamera) => {
      setHintText(hasCamera);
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
