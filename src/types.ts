export type QualityTier = 'low' | 'medium' | 'high';
export type PaletteId = 'champagne' | 'ice' | 'ruby' | 'nebula';
export type ArtStyle = 'sketch' | 'painterly' | 'pixel';
export type AppMode = 'open' | 'create' | 'perform';

export type CameraStatus =
  | 'off'
  | 'loading'
  | 'active'
  | 'denied'
  | 'unavailable'
  | 'error';

export type ArtistPose = 'none' | 'point' | 'pinch' | 'open' | 'fist';

export interface GiftConfig {
  images: string[];
  style: ArtStyle;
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
  pixelRatioCap: number;
  detectionFps: number;
}

export interface HandFrame {
  pose: ArtistPose;
  /** Mirrored normalized coordinates [0..1] for fingertip / pinch midpoint */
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
  /** NDC [-1..1] */
  ndcX: number;
  ndcY: number;
  grabbing: boolean;
  painting: boolean;
  scrollDelta: number;
  triggerRedraw: boolean;
  label: string;
}

export const MAX_PHOTOS = 5;

export const ART_STYLES: Record<ArtStyle, ArtStyleSpec> = {
  sketch: { id: 'sketch', label: 'Tranh Vẽ', code: 0 },
  painterly: { id: 'painterly', label: 'Sơn Dầu', code: 1 },
  pixel: { id: 'pixel', label: 'Pixel Art', code: 2 },
};

export const PALETTES: Record<PaletteId, PaletteSpec> = {
  champagne: {
    id: 'champagne',
    label: 'Vàng Noel',
    bg: '#06070f',
    primary: '#f8dfa4',
    secondary: '#d99e4c',
    paper: '#17151f',
    snow: '#f6eedc',
  },
  ice: {
    id: 'ice',
    label: 'Xanh Băng',
    bg: '#040a14',
    primary: '#a7e8ff',
    secondary: '#4b9cd3',
    paper: '#101a28',
    snow: '#dcf4ff',
  },
  ruby: {
    id: 'ruby',
    label: 'Đỏ Nhung',
    bg: '#0e0408',
    primary: '#ff9ead',
    secondary: '#d44563',
    paper: '#1f1016',
    snow: '#ffeef2',
  },
  nebula: {
    id: 'nebula',
    label: 'Tím Đêm',
    bg: '#080514',
    primary: '#ccb8ff',
    secondary: '#62d4e8',
    paper: '#161126',
    snow: '#efeaff',
  },
};

export const QUALITY_PRESETS: Record<QualityTier, QualitySpec> = {
  low: { id: 'low', label: 'Nhẹ', snowCount: 240, pixelRatioCap: 1.0, detectionFps: 12 },
  medium: { id: 'medium', label: 'Vừa', snowCount: 480, pixelRatioCap: 1.5, detectionFps: 15 },
  high: { id: 'high', label: 'Cao', snowCount: 780, pixelRatioCap: 2.0, detectionFps: 20 },
};

declare global {
  interface Window {
    __NOEL_GIFT_DATA__?: GiftConfig | null;
  }
}
