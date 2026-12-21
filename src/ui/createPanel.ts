import { readAndCompressImageFile } from '../core/imagePreprocess';
import {
  PALETTES,
  QUALITY_PRESETS,
  type CameraStatus,
  type GiftConfig,
  type PaletteId,
  type QualityTier,
} from '../types';

export interface CreatePanelCallbacks {
  onConfigChange: (config: GiftConfig) => void;
  onStartPerform: () => void;
  onToggleCamera: () => void;
  onExportHtml: () => void;
  onResetDemo: () => void;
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
  let config: GiftConfig = { ...initial };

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
    <div class="panel-header">
      <div class="panel-title">Noel Orb</div>
      <span class="panel-badge">Xưởng tạo quà</span>
    </div>

    <div class="section">
      <div class="section-label"><span>2 ảnh lồng góc (0° & 90°)</span></div>
      <div class="photo-grid">
        <label class="photo-slot">
          <img id="thumb-1" src="${config.image1DataUrl}" alt="Ảnh 1 góc 0 độ" />
          <span>Góc 0° · Ảnh 1</span>
          <input id="input-img-1" type="file" accept="image/*" />
        </label>
        <label class="photo-slot">
          <img id="thumb-2" src="${config.image2DataUrl}" alt="Ảnh 2 góc 90 độ" />
          <span>Góc 90° · Ảnh 2</span>
          <input id="input-img-2" type="file" accept="image/*" />
        </label>
      </div>
    </div>

    <div class="section">
      <div class="section-label"><span>Bảng màu</span></div>
      <div class="chip-row">${paletteButtons}</div>
    </div>

    <div class="section">
      <div class="slider-row">
        <div class="section-label"><span>Độ nổi nét</span><span id="val-contrast">${config.contrast.toFixed(2)}</span></div>
        <input id="slider-contrast" type="range" min="0.7" max="2.1" step="0.05" value="${config.contrast}" />
      </div>
      <div class="slider-row">
        <div class="section-label"><span>Làm mờ viền tròn</span><span id="val-vignette">${Math.round(config.vignette * 100)}%</span></div>
        <input id="slider-vignette" type="range" min="0.08" max="0.75" step="0.02" value="${config.vignette}" />
      </div>
    </div>

    <div class="section">
      <div class="section-label"><span>Lời nhắn ẩn (tùy chọn)</span></div>
      <input id="input-message" class="text-input" type="text" maxlength="90" placeholder="Để trống nếu muốn tự nói..." value="${config.message.replace(/"/g, '&quot;')}" />
    </div>

    <div class="section">
      <div class="section-label"><span>Chất lượng đồ họa</span></div>
      <div class="chip-row three">${qualityButtons}</div>
      <label class="toggle-row">
        <span>Âm thanh chuông gió</span>
        <input id="toggle-audio" type="checkbox" ${config.audioEnabled ? 'checked' : ''} />
      </label>
      <label class="toggle-row">
        <span>Cử chỉ 2 tay (tùy chọn)</span>
        <input id="toggle-twohand" type="checkbox" ${config.twoHandEnabled ? 'checked' : ''} />
      </label>
    </div>

    <div class="section">
      <div class="section-label"><span>Camera cử chỉ (tùy chọn)</span></div>
      <div class="cam-preview-wrap">
        <canvas id="cam-preview" width="280" height="104" hidden></canvas>
        <div id="cam-status" class="cam-status">Camera đang tắt · kéo chuột để xoay thử</div>
      </div>
      <button type="button" class="btn" id="btn-toggle-cam">Bật thử camera</button>
    </div>

    <div class="action-stack">
      <button type="button" class="btn btn-primary" id="btn-perform">Bắt đầu biểu diễn</button>
      <div class="btn-row">
        <button type="button" class="btn" id="btn-export">Xuất .html</button>
        <button type="button" class="btn" id="btn-reset">Ảnh mẫu</button>
      </div>
    </div>
  `;

  const emit = () => callbacks.onConfigChange({ ...config });

  const bindFile = (id: string, key: 'image1DataUrl' | 'image2DataUrl', thumbId: string) => {
    container.querySelector(`#${id}`)?.addEventListener('change', async (e) => {
      const input = e.target as HTMLInputElement;
      const file = input.files?.[0];
      if (!file) return;
      try {
        const dataUrl = await readAndCompressImageFile(file);
        config[key] = dataUrl;
        const img = container.querySelector(`#${thumbId}`) as HTMLImageElement | null;
        if (img) img.src = dataUrl;
        emit();
      } catch (err) {
        callbacks.onError(err instanceof Error ? err.message : 'Không tải được ảnh.');
      }
      input.value = '';
    });
  };
  bindFile('input-img-1', 'image1DataUrl', 'thumb-1');
  bindFile('input-img-2', 'image2DataUrl', 'thumb-2');

  container.querySelectorAll<HTMLButtonElement>('[data-palette]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const p = btn.dataset.palette as PaletteId;
      config.palette = p;
      container.querySelectorAll('[data-palette]').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      emit();
    });
  });

  container.querySelectorAll<HTMLButtonElement>('[data-quality]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const q = btn.dataset.quality as QualityTier;
      config.quality = q;
      container.querySelectorAll('[data-quality]').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      emit();
    });
  });

  container.querySelector('#slider-contrast')?.addEventListener('input', (e) => {
    config.contrast = Number((e.target as HTMLInputElement).value);
    const label = container.querySelector('#val-contrast');
    if (label) label.textContent = config.contrast.toFixed(2);
    emit();
  });

  container.querySelector('#slider-vignette')?.addEventListener('input', (e) => {
    config.vignette = Number((e.target as HTMLInputElement).value);
    const label = container.querySelector('#val-vignette');
    if (label) label.textContent = `${Math.round(config.vignette * 100)}%`;
    emit();
  });

  container.querySelector('#input-message')?.addEventListener('input', (e) => {
    config.message = (e.target as HTMLInputElement).value.trimStart();
    emit();
  });

  container.querySelector('#toggle-audio')?.addEventListener('change', (e) => {
    config.audioEnabled = (e.target as HTMLInputElement).checked;
    emit();
  });

  container.querySelector('#toggle-twohand')?.addEventListener('change', (e) => {
    config.twoHandEnabled = (e.target as HTMLInputElement).checked;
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
      config = { ...next };
      const t1 = container.querySelector('#thumb-1') as HTMLImageElement | null;
      const t2 = container.querySelector('#thumb-2') as HTMLImageElement | null;
      if (t1) t1.src = config.image1DataUrl;
      if (t2) t2.src = config.image2DataUrl;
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
