export interface GuideModalHandle {
  open: () => void;
  close: () => void;
  toggle: () => void;
  isOpen: () => boolean;
}

export function mountGuideModal(root: HTMLElement): GuideModalHandle {
  const backdrop = document.createElement('div');
  backdrop.className = 'guide-backdrop hidden';
  backdrop.innerHTML = `
    <div class="guide-card" role="dialog" aria-modal="true" aria-label="Hướng dẫn sử dụng">
      <div class="guide-head">
        <h2>Hướng dẫn điều khiển Noel Orb</h2>
        <button type="button" class="guide-close" id="guide-close" aria-label="Đóng">×</button>
      </div>

      <div class="guide-section-title">Điều khiển bằng số ngón tay (Webcam)</div>
      <div class="guide-grid">
        <div class="guide-item">
          <span class="guide-icon">☝️</span>
          <div>
            <strong>Giơ 1 ngón tay</strong>
            <p>Bung <b>Biển Sao &amp; Vòng Ảnh</b>. Vẫy/nghiêng nhẹ trái–phải để đổi sang ảnh khác.</p>
          </div>
        </div>
        <div class="guide-item">
          <span class="guide-icon">✌️</span>
          <div>
            <strong>Giơ 2 ngón tay</strong>
            <p><b>Ghim &amp; Phóng to</b> bức ảnh đang chọn sắc nét cận cảnh.</p>
          </div>
        </div>
        <div class="guide-item">
          <span class="guide-icon">❤️</span>
          <div>
            <strong>Giơ 3 ngón tay</strong>
            <p>Biến hình thành <b>Trái Tim Pha Lê 3D</b> phát sáng kèm hộp nhạc.</p>
          </div>
        </div>
        <div class="guide-item">
          <span class="guide-icon">📖</span>
          <div>
            <strong>Giơ 4 ngón tay</strong>
            <p>Mở <b>Sách Ký Ức 3D</b>. Vẫy nhẹ trái–phải để lật trang sách.</p>
          </div>
        </div>
        <div class="guide-item full">
          <span class="guide-icon">✋</span>
          <div>
            <strong>Giơ 5 ngón tay (xòe cả bàn tay) hoặc nắm tay ✊</strong>
            <p>Thu gọn về lại <b>Cây Thông Noel 3D &amp; 7 Hộp Quà</b> ban đầu.</p>
          </div>
        </div>
      </div>

      <div class="guide-section-title">Phím tắt nhanh (khi không dùng camera)</div>
      <div class="guide-keys">
        <span><kbd>Space</kbd> Chuyển vòng cảnh</span>
        <span><kbd>←</kbd> <kbd>→</kbd> Đổi ảnh / lật trang</span>
        <span><kbd>P</kbd> Ghim &amp; phóng to ảnh</span>
        <span><kbd>F</kbd> Trái Tim 3D</span>
        <span><kbd>B</kbd> Chế độ Sách 3D</span>
        <span><kbd>M</kbd> Bật/tắt hộp nhạc</span>
        <span><kbd>C</kbd> Ẩn/hiện ô camera góc</span>
        <span><kbd>H</kbd> Mở/đóng hướng dẫn</span>
        <span><kbd>Esc</kbd> Về màn tùy chỉnh ảnh</span>
      </div>
    </div>
  `;
  root.appendChild(backdrop);

  const close = () => backdrop.classList.add('hidden');
  const open = () => backdrop.classList.remove('hidden');
  const isOpen = () => !backdrop.classList.contains('hidden');

  backdrop.querySelector('#guide-close')?.addEventListener('click', close);
  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop) close();
  });

  return {
    open,
    close,
    toggle: () => (isOpen() ? close() : open()),
    isOpen,
  };
}
