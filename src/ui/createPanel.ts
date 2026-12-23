import { readAndCompressImageFile } from '../core/imagePreprocess';
import {
  ART_STYLES,
  MAX_PHOTOS,
  PALETTES,
  QUALITY_PRESETS,
  type ArtStyle,
  type CameraStatus,
  type CropMode,
  type GiftConfig,
  type PaletteId,
  type QualityTier,
} from '../types';

export interface CreatePanelCallbacks {
  onConfigChange: (config: GiftConfig, focusIndex?: number) => void;
  onSelectPhoto: (index: number) => void;
  onStartPerform: () => void;
  onToggleCamera: () => void;
  onExportHtml: () => void;
  onResetDemo: () => void;
  onOpenGuide: () => void;
  onError: (msg: string) => void;
}

export interface CreatePanelHandle {
  show: () => void;
  hide: () => void;
  syncConfig: (config: GiftConfig) => void;
  setCameraStatus: (status: CameraStatus, detail?: string) => void;
  getPreviewCanvas: () => HTMLCanvasElement | null;
}

export function mountCreatePanel(
  container: HTMLElement,
  initial: GiftConfig,
  callbacks: CreatePanelCallbacks,
): CreatePanelHandle {
  let config: GiftConfig = { ...initial, images: [...initial.images] };
  let sliderTimer: number | null = null;

  const styleButtons = (Object.keys(ART_STYLES) as ArtStyle[])
    .map(
      (id) =>
        `<button type="button" class="chip ${config.style === id ? 'active' : ''}" data-style="${id}">${ART_STYLES[id].label}</button>`,
    )
    .join('');

  const paletteButtons = (Object.keys(PALETTES) as PaletteId[])
    .map((id) => {
      const p = PALETTES[id];
      return `<button type="button" class="chip ${config.palette === id ? 'active' : ''}" data-palette="${id}">
        <span class="dot" style="background:${p.primary}"></span>${p.label.split(' ').slice(-1)[0]}
      </button>`;
    })
    .join('');

  const qualityButtons = (Object.keys(QUALITY_PRESETS) as QualityTier[])
    .map(
      (id) =>
        `<button type="button" class="chip ${config.quality === id ? 'active' : ''}" data-quality="${id}">${QUALITY_PRESETS[id].label}</button>`,
    )
    .join('');

  container.innerHTML = `
    <div class="panel-scroll">
      <div class="panel-header">
        <div class="panel-title">Noel Orb</div>
        <div style="display:flex;align-items:center;gap:6px;">
          <span class="panel-badge" id="photo-count-badge">${config.images.length}/${MAX_PHOTOS} ảnh</span>
          <button type="button" class="mini-add-btn" id="btn-panel-guide" title="Hướng dẫn sử dụng">?</button>
        </div>
      </div>

      <div class="section">
        <div class="section-label">
          <span>Bộ ảnh PNG/JPG/WebP (tối đa ${MAX_PHOTOS} tấm)</span>
          <label class="mini-add-btn" for="input-add-photos">+ Thêm ảnh</label>
          <input id="input-add-photos" type="file" accept="image/*,.png,.jpg,.jpeg,.webp,.gif,.bmp,.avif,.svg" multiple hidden />
        </div>
        <div class="chip-row">
          <button type="button" class="chip ${config.cropMode === 'fill' ? 'active' : ''}" data-crop="fill">Đầy khung (Fill)</button>
          <button type="button" class="chip ${config.cropMode === 'fit' ? 'active' : ''}" data-crop="fit">Nguyên ảnh (Fit)</button>
        </div>
        <div class="photo-strip" id="photo-strip"></div>
      </div>

      <div class="section">
        <div class="section-label"><span>Phong cách nghệ thuật</span></div>
        <div class="chip-row three">${styleButtons}</div>
        <div class="slider-row">
          <div class="section-label"><span>Độ đậm nét / Mật độ</span><span id="val-stroke">${config.strokeStrength.toFixed(2)}</span></div>
          <input id="slider-stroke" type="range" min="0.4" max="1.6" step="0.05" value="${config.strokeStrength}" />
        </div>
      </div>

      <div class="section">
        <div class="section-label"><span>Bảng màu</span></div>
        <div class="chip-row">${paletteButtons}</div>
      </div>

      <div class="section">
        <div class="section-label"><span>Lời nhắn ẩn (tùy chọn)</span></div>
        <input id="input-message" class="text-input" type="text" maxlength="90" placeholder="Để trống nếu muốn tự nói..." value="${config.message.replace(/"/g, '&quot;')}" />
      </div>

      <div class="section">
        <div class="section-label"><span>Hiệu năng & Âm thanh</span></div>
        <div class="chip-row three">${qualityButtons}</div>
        <label class="toggle-row">
          <span>Âm thanh chuông gió</span>
          <input id="toggle-audio" type="checkbox" ${config.audioEnabled ? 'checked' : ''} />
        </label>
        <label class="toggle-row">
          <span>Hiện ô camera nhỏ ở góc (phím C)</span>
          <input id="toggle-mirror" type="checkbox" ${config.mirrorEnabled ? 'checked' : ''} />
        </label>
      </div>

      <div class="section">
        <div class="section-label"><span>Camera cử chỉ tay</span></div>
        <div class="cam-preview-wrap">
          <canvas id="cam-preview" width="280" height="92" hidden></canvas>
          <div id="cam-status" class="cam-status">Tắt · Kéo chuột trực tiếp lên ảnh để kéo dây đàn hồi</div>
        </div>
        <button type="button" class="btn" id="btn-toggle-cam">Bật thử camera</button>
      </div>
    </div>

    <div class="panel-footer">
      <button type="button" class="btn btn-primary" id="btn-perform">Bắt đầu biểu diễn</button>
      <div class="btn-row">
        <button type="button" class="btn" id="btn-export">Xuất .html</button>
        <button type="button" class="btn" id="btn-reset">Ảnh mẫu</button>
      </div>
    </div>
  `;

  const emit = (focusIndex?: number) => {
    callbacks.onConfigChange({ ...config, images: [...config.images] }, focusIndex);
  };

  const renderPhotoStrip = () => {
    const strip = container.querySelector('#photo-strip') as HTMLElement;
    const badge = container.querySelector('#photo-count-badge');
    if (badge) badge.textContent = `${config.images.length}/${MAX_PHOTOS} ảnh`;

    strip.innerHTML = config.images
      .map(
        (src, i) => `
      <div class="photo-thumb" data-idx="${i}">
        <img src="${src}" alt="Ảnh ${i + 1}" />
        <label class="thumb-replace" title="Đổi ảnh ${i + 1}">
          Đổi
          <input type="file" accept="image/*" data-replace="${i}" hidden />
        </label>
        ${config.images.length > 1 ? `<button type="button" class="thumb-del" data-del="${i}" title="Xóa ảnh">×</button>` : ''}
      </div>`,
      )
      .join('');

    strip.querySelectorAll<HTMLElement>('.photo-thumb').forEach((el) => {
      el.addEventListener('click', (e) => {
        if ((e.target as HTMLElement).closest('button, label, input')) return;
        callbacks.onSelectPhoto(Number(el.dataset.idx));
      });
    });

    strip.querySelectorAll<HTMLInputElement>('[data-replace]').forEach((input) => {
      input.addEventListener('change', async () => {
        const file = input.files?.[0];
        if (!file) return;
        const idx = Number(input.dataset.replace);
        try {
          config.images[idx] = await readAndCompressImageFile(file, config.cropMode);
          renderPhotoStrip();

  container.querySelector('#btn-panel-guide')?.addEventListener('click', callbacks.onOpenGuide);
          emit(idx);
        } catch (err) {
          callbacks.onError(err instanceof Error ? err.message : 'Không tải được ảnh.');
        }
        input.value = '';
      });
    });

    strip.querySelectorAll<HTMLButtonElement>('[data-del]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.del);
        if (config.images.length <= 1) return;
        config.images.splice(idx, 1);
        renderPhotoStrip();

  container.querySelector('#btn-panel-guide')?.addEventListener('click', callbacks.onOpenGuide);
        emit(Math.max(0, idx - 1));
      });
    });
  };

  renderPhotoStrip();

  container.querySelector('#btn-panel-guide')?.addEventListener('click', callbacks.onOpenGuide);

  container.querySelector('#input-add-photos')?.addEventListener('change', async (e) => {
    const input = e.target as HTMLInputElement;
    const files = Array.from(input.files ?? []);
    if (files.length === 0) return;

    const slotsLeft = MAX_PHOTOS - config.images.length;
    if (slotsLeft <= 0) {
      callbacks.onError(`Đã đủ ${MAX_PHOTOS} ảnh — bấm "Đổi" hoặc xóa bớt 1 ảnh.`);
      input.value = '';
      return;
    }

    let lastAdded = config.images.length - 1;
    for (const file of files.slice(0, slotsLeft)) {
      try {
        const dataUrl = await readAndCompressImageFile(file, config.cropMode);
        config.images.push(dataUrl);
        lastAdded = config.images.length - 1;
      } catch (err) {
        callbacks.onError(err instanceof Error ? err.message : 'Không tải được ảnh.');
      }
    }
    renderPhotoStrip();

  container.querySelector('#btn-panel-guide')?.addEventListener('click', callbacks.onOpenGuide);
    emit(lastAdded);
    input.value = '';
  });

  container.querySelectorAll<HTMLButtonElement>('[data-crop]').forEach((btn) => {
    btn.addEventListener('click', () => {
      config.cropMode = btn.dataset.crop as CropMode;
      container.querySelectorAll('[data-crop]').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
    });
  });

  container.querySelectorAll<HTMLButtonElement>('[data-style]').forEach((btn) => {
    btn.addEventListener('click', () => {
      config.style = btn.dataset.style as ArtStyle;
      container.querySelectorAll('[data-style]').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      emit();
    });
  });

  container.querySelectorAll<HTMLButtonElement>('[data-palette]').forEach((btn) => {
    btn.addEventListener('click', () => {
      config.palette = btn.dataset.palette as PaletteId;
      container.querySelectorAll('[data-palette]').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      emit();
    });
  });

  container.querySelectorAll<HTMLButtonElement>('[data-quality]').forEach((btn) => {
    btn.addEventListener('click', () => {
      config.quality = btn.dataset.quality as QualityTier;
      container.querySelectorAll('[data-quality]').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      emit();
    });
  });

  container.querySelector('#slider-stroke')?.addEventListener('input', (e) => {
    config.strokeStrength = Number((e.target as HTMLInputElement).value);
    const label = container.querySelector('#val-stroke');
    if (label) label.textContent = config.strokeStrength.toFixed(2);
    if (sliderTimer !== null) window.clearTimeout(sliderTimer);
    sliderTimer = window.setTimeout(() => emit(), 70);
  });

  container.querySelector('#input-message')?.addEventListener('input', (e) => {
    config.message = (e.target as HTMLInputElement).value.trimStart();
    emit();
  });

  container.querySelector('#toggle-audio')?.addEventListener('change', (e) => {
    config.audioEnabled = (e.target as HTMLInputElement).checked;
    emit();
  });

  container.querySelector('#toggle-mirror')?.addEventListener('change', (e) => {
    config.mirrorEnabled = (e.target as HTMLInputElement).checked;
    emit();
  });

  container.querySelector('#btn-toggle-cam')?.addEventListener('click', callbacks.onToggleCamera);
  container.querySelector('#btn-perform')?.addEventListener('click', callbacks.onStartPerform);
  container.querySelector('#btn-export')?.addEventListener('click', callbacks.onExportHtml);
  container.querySelector('#btn-reset')?.addEventListener('click', callbacks.onResetDemo);

  return {
    show: () => container.classList.remove('hidden'),
    hide: () => container.classList.add('hidden'),
    syncConfig: (next) => {
      config = { ...next, images: [...next.images] };
      renderPhotoStrip();

  container.querySelector('#btn-panel-guide')?.addEventListener('click', callbacks.onOpenGuide);
      container.querySelectorAll<HTMLButtonElement>('[data-style]').forEach((b) => {
        b.classList.toggle('active', b.dataset.style === config.style);
      });
      container.querySelectorAll<HTMLButtonElement>('[data-quality]').forEach((b) => {
        b.classList.toggle('active', b.dataset.quality === config.quality);
      });
    },
    setCameraStatus: (status, detail) => {
      const text = container.querySelector('#cam-status') as HTMLElement | null;
      const canvas = container.querySelector('#cam-preview') as HTMLCanvasElement | null;
      const btn = container.querySelector('#btn-toggle-cam');
      if (canvas) canvas.hidden = status !== 'active';
      if (text) {
        text.hidden = status === 'active';
        text.textContent = detail || (status === 'active' ? '' : 'Camera đang tắt');
      }
      if (btn) btn.textContent = status === 'active' || status === 'loading' ? 'Tắt camera' : 'Bật thử camera';
    },
    getPreviewCanvas: () => container.querySelector('#cam-preview'),
  };
}
