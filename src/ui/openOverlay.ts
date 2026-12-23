export interface OpenOverlayCallbacks {
  onOpenGift: () => void;
  onCustomize: () => void;
  onOpenGuide: () => void;
}

export function mountOpenOverlay(
  container: HTMLElement,
  isGiftOnly: boolean,
  callbacks: OpenOverlayCallbacks,
): { show: () => void; hide: () => void } {
  container.innerHTML = `
    <button type="button" class="open-orb-btn" id="open-orb-btn">Chạm để mở</button>
    <p class="open-sub">${isGiftOnly ? 'Bật âm thanh · toàn màn hình · sẵn sàng cảm nhận' : 'Chọn ảnh riêng & điều khiển bằng bàn tay'}</p>
    <div class="open-actions">
      ${isGiftOnly ? '' : '<button type="button" class="open-secondary-btn" id="open-custom-btn">Tùy chỉnh ảnh & màu sắc</button>'}
      <button type="button" class="open-secondary-btn" id="open-guide-btn">📖 Hướng dẫn sử dụng</button>
    </div>
  `;

  container.querySelector('#open-orb-btn')?.addEventListener('click', callbacks.onOpenGift);
  container.querySelector('#open-custom-btn')?.addEventListener('click', callbacks.onCustomize);
  container.querySelector('#open-guide-btn')?.addEventListener('click', callbacks.onOpenGuide);

  return {
    show: () => container.classList.remove('hidden'),
    hide: () => container.classList.add('hidden'),
  };
}
