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

      <div class="guide-section-title">Điều khiển bằng bàn tay (Webcam)</div>
      <div class="guide-grid">
        <div class="guide-item">
          <span class="guide-icon">✊</span>
          <div>
            <strong>Nắm chặt bàn tay</strong>
            <p>Thu về <b>Cây Thông Noel 3D</b> &amp; 7 hộp quà.</p>
          </div>
        </div>
        <div class="guide-item">
          <span class="guide-icon">🖐️</span>
          <div>
            <strong>Xòe bàn tay</strong>
            <p>Bung <b>Biển Sao Vàng</b> &amp; vòng ảnh kỷ niệm.</p>
          </div>
        </div>
        <div class="guide-item">
          <span class="guide-icon">👋</span>
          <div>
            <strong>Đang xòe tay → Nghiêng cổ tay / vẫy trái–phải</strong>
            <p>Chuyển mượt sang <b>ảnh tiếp theo / ảnh trước</b> (1 lần vẫy = 1 ảnh).</p>
          </div>
        </div>
        <div class="guide-item">
          <span class="guide-icon">🤏</span>
          <div>
            <strong>Chụm ngón cái &amp; ngón trỏ (OK)</strong>
            <p><b>Ghim &amp; Phóng to</b> bức ảnh đang ở chính giữa. Xòe tay ra để thả về vòng ảnh.</p>
          </div>
        </div>
        <div class="guide-item full">
          <span class="guide-icon">❤️</span>
          <div>
            <strong>Ghép 2 bàn tay hình trái tim</strong>
            <p>Biến toàn bộ hạt &amp; quả châu thành <b>Trái Tim Pha Lê 3D</b> phát sáng kèm hộp nhạc.</p>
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
