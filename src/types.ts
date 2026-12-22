export type QualityTier = 'low' | 'medium' | 'high';
export type PaletteId = 'champagne' | 'ice' | 'ruby' | 'nebula';
export type ArtStyle = 'sketch' | 'pixel' | 'ascii';
export type CropMode = 'fill' | 'fit';
export type AppMode = 'open' | 'create' | 'perform';

export type CameraStatus =
  | 'off'
  | 'loading'
  | 'active'
  | 'denied'
  | 'unavailable'
  | 'error';

export type ArtistPose = 'none' | 'open' | 'pinch' | 'fist';

export interface GiftConfig {
  images: string[];
  style: ArtStyle;
  cropMode: CropMode;
  palette: PaletteId;
  message: string;
  strokeStrength: number;
  quality: QualityTier;
  audioEnabled: boolean;
}

export interface PaletteSpec {
  id: PaletteId;
  label: string;
  bg: string;
  primary: string;
  secondary: string;
  paper: string;
  polaroid: string;
  snow: string;
}

export interface ArtStyleSpec {
  id: ArtStyle;
  label: string;
  code: number;
}

export interface QualitySpec {
  id: QualityTier;
  label: string;
  snowCount: number;
  bokehCount: number;
  pixelRatioCap: number;
  detectionFps: number;
}

export interface HandFrame {
  pose: ArtistPose;
  cursorX: number;
  cursorY: number;
  palmX: number;
  palmY: number;
  landmarks: Array<{ x: number; y: number; z: number }>;
  timestampMs: number;
}

export interface ArtistControl {
  pose: ArtistPose;
  active: boolean;
  ndcX: number;
  ndcY: number;
  velX: number;
  velY: number;
  grabbing: boolean;
  scrollDelta: number;
  triggerRedraw: boolean;
  label: string;
}

export const MAX_PHOTOS = 5;

export const ART_STYLES: Record<ArtStyle, ArtStyleSpec> = {
  sketch: { id: 'sketch', label: 'Tranh Vẽ', code: 0 },
  pixel: { id: 'pixel', label: 'Pixel Art', code: 1 },
  ascii: { id: 'ascii', label: 'ASCII Màu', code: 2 },
};

export const PALETTES: Record<PaletteId, PaletteSpec> = {
  champagne: {
    id: 'champagne',
    label: 'Vàng Noel',
    bg: '#060812',
    primary: '#f8dfa4',
    secondary: '#d99648',
    paper: '#1b1820',
    polaroid: '#f5efe2',
    snow: '#f8f1e1',
  },
  ice: {
    id: 'ice',
    label: 'Xanh Băng',
    bg: '#040b16',
    primary: '#a7e8ff',
    secondary: '#4b9cd3',
    paper: '#111b29',
    polaroid: '#ebf4fa',
    snow: '#e2f6ff',
  },
  ruby: {
    id: 'ruby',
    label: 'Đỏ Nhung',
    bg: '#0e0509',
    primary: '#ffa3b2',
    secondary: '#d14362',
    paper: '#211218',
    polaroid: '#f9eff0',
    snow: '#ffeff2',
  },
  nebula: {
    id: 'nebula',
    label: 'Tím Đêm',
    bg: '#080616',
    primary: '#d0bdff',
    secondary: '#62d4e8',
    paper: '#171228',
    polaroid: '#f1eef9',
    snow: '#f1ecff',
  },
};

export const QUALITY_PRESETS: Record<QualityTier, QualitySpec> = {
  low: { id: 'low', label: 'Nhẹ', snowCount: 220, bokehCount: 24, pixelRatioCap: 1.0, detectionFps: 12 },
  medium: { id: 'medium', label: 'Vừa', snowCount: 420, bokehCount: 38, pixelRatioCap: 1.5, detectionFps: 15 },
  high: { id: 'high', label: 'Cao', snowCount: 680, bokehCount: 52, pixelRatioCap: 2.0, detectionFps: 20 },
};

declare global {
  interface Window {
    __NOEL_GIFT_DATA__?: GiftConfig | null;
  }
}
