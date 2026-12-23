export type QualityTier = 'low' | 'medium' | 'high';
export type PaletteId = 'champagne' | 'ice' | 'ruby' | 'nebula';
export type ArtStyle = 'original' | 'pixel' | 'ascii';
export type CropMode = 'fill' | 'fit';
export type AppMode = 'open' | 'create' | 'perform';

export type CameraStatus =
  | 'off'
  | 'loading'
  | 'active'
  | 'denied'
  | 'unavailable'
  | 'error';

export type BookPose = 'none' | 'open' | 'pinch' | 'fist' | 'heart';

export interface FingertipState {
  x: number;
  y: number;
  lit: boolean;
}

export interface GiftConfig {
  images: string[];
  style: ArtStyle;
  cropMode: CropMode;
  palette: PaletteId;
  message: string;
  strokeStrength: number;
  quality: QualityTier;
  audioEnabled: boolean;
  mirrorEnabled: boolean;
}

export interface PaletteSpec {
  id: PaletteId;
  label: string;
  bg: string;
  cover: string;
  primary: string;
  secondary: string;
  parchment: string;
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
  treeParticles: number;
  pixelRatioCap: number;
  useBloom: boolean;
  detectionFps: number;
}

export interface HandFrame {
  pose: BookPose;
  /** Number of extended fingers [0..5] for direct 1/2/3/4/5 mode switching */
  fingerCount: number;
  palmX: number;
  palmY: number;
  /** Continuous hand openness in [0 = tight fist .. 1 = wide open palm] */
  openness: number;
  snapDist: number;
  fingertips: FingertipState[];
  landmarks: Array<{ x: number; y: number; z: number }>;
  timestampMs: number;
}

export interface BookHandControl {
  active: boolean;
  pose: BookPose;
  /** Debounced extended finger count [0..5] */
  fingerCount: number;
  /** Mirrored NDC [-1..1] for palm */
  palmNdcX: number;
  palmNdcY: number;
  /** Continuous smoothed openness [0..1] for analog morphing */
  openness: number;
  /** Smoothed hand sweep velocity in NDC/frame */
  velX: number;
  velY: number;
  speed: number;
  /** 5 fingertip candle/force points in NDC [-1..1] */
  candles: Array<{ x: number; y: number; lit: boolean }>;
  /** All 21 mirrored landmarks in NDC [-1..1] for 3D glowing hand skeleton */
  landmarksNdc: Array<{ x: number; y: number; z: number }>;
  /** -1 = prev page, 0 = none, +1 = next page */
  flipDir: -1 | 0 | 1;
  zoomClose: boolean;
  candlesOut: boolean;
  /** Freeform show triggers */
  triggerExplode: boolean;
  triggerGatherTree: boolean;
  triggerSnapHearts: boolean;
  label: string;
}

export const MAX_PHOTOS = 5;

export const ART_STYLES: Record<ArtStyle, ArtStyleSpec> = {
  original: { id: 'original', label: 'Ảnh Gốc HD', code: 0 },
  pixel: { id: 'pixel', label: 'Pixel Art', code: 1 },
  ascii: { id: 'ascii', label: 'ASCII Màu', code: 2 },
};

export const PALETTES: Record<PaletteId, PaletteSpec> = {
  champagne: {
    id: 'champagne',
    label: 'Vàng Đêm',
    bg: '#070c19',
    cover: '#3d101b',
    primary: '#dcc17e',
    secondary: '#b88b3a',
    parchment: '#f4ecd8',
    snow: '#f8f2e4',
  },
  ice: {
    id: 'ice',
    label: 'Xanh Băng',
    bg: '#040a14',
    cover: '#122642',
    primary: '#a7e8ff',
    secondary: '#52a3db',
    parchment: '#edf4f9',
    snow: '#e2f6ff',
  },
  ruby: {
    id: 'ruby',
    label: 'Đỏ Nhung',
    bg: '#0d0407',
    cover: '#521223',
    primary: '#ffb0bc',
    secondary: '#d64564',
    parchment: '#f7ecee',
    snow: '#ffeff2',
  },
  nebula: {
    id: 'nebula',
    label: 'Tím Sao',
    bg: '#080515',
    cover: '#241545',
    primary: '#d4c0ff',
    secondary: '#6ad4ea',
    parchment: '#f1eef8',
    snow: '#f1ecff',
  },
};

export const QUALITY_PRESETS: Record<QualityTier, QualitySpec> = {
  low: { id: 'low', label: 'Nhẹ', snowCount: 180, treeParticles: 1400, pixelRatioCap: 1.0, useBloom: false, detectionFps: 12 },
  medium: { id: 'medium', label: 'Vừa', snowCount: 340, treeParticles: 2400, pixelRatioCap: 1.5, useBloom: true, detectionFps: 15 },
  high: { id: 'high', label: 'Cao', snowCount: 540, treeParticles: 3600, pixelRatioCap: 2.0, useBloom: true, detectionFps: 20 },
};

declare global {
  interface Window {
    __NOEL_GIFT_DATA__?: GiftConfig | null;
  }
}
