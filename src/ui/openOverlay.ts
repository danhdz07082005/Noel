export interface OpenOverlayCallbacks {
  onOpenGift: () => void;
  onCustomize: () => void;
}

export function mountOpenOverlay(
  container: HTMLElement,
  isGiftOnly: boolean,
  callbacks: OpenOverlayCallbacks,
): { show: () => void; hide: () => void } {
  container.innerHTML = `
    <button type="button" class="open-orb-btn" id="open-orb-btn">Chạm để mở</button>
    <p class="open-sub">${isGiftOnly ? 'Bật âm thanh · toàn màn hình · sẵn sàng cảm nhận' : 'Chọn ảnh riêng & điều khiển bằng bàn tay'}</p>
    ${isGiftOnly ? '' : '<button type="button" class="open-secondary-btn" id="open-custom-btn">Tùy chỉnh ảnh & màu sắc</button>'}
  `;

  container.querySelector('#open-orb-btn')?.addEventListener('click', callbacks.onOpenGift);
  container.querySelector('#open-custom-btn')?.addEventListener('click', callbacks.onCustomize);

  return {
    show: () => container.classList.remove('hidden'),
    hide: () => container.classList.add('hidden'),
  };
}
