export type QualityTier = 'low' | 'medium' | 'high';
export type PaletteId = 'champagne' | 'ice' | 'ruby' | 'nebula';
export type AppMode = 'open' | 'create' | 'perform';

export type FsmState =
  | 'idle'
  | 'orbit'
  | 'snapped'
  | 'charge'
  | 'explode'
  | 'zoom'
  | 'reveal';

export type CameraStatus =
  | 'off'
  | 'loading'
  | 'active'
  | 'denied'
  | 'unavailable'
  | 'error';

export type HandGesture = 'none' | 'open' | 'fist' | 'pinch' | 'spread';

export interface GiftConfig {
  image1DataUrl: string;
  image2DataUrl: string;
  palette: PaletteId;
  message: string;
  contrast: number;
  vignette: number;
  quality: QualityTier;
  twoHandEnabled: boolean;
  audioEnabled: boolean;
  snapEnterDeg: number;
  snapExitDeg: number;
}

export interface PaletteSpec {
  id: PaletteId;
  label: string;
  bg: string;
  primary: string;
  secondary: string;
  accent: string;
  thread: string;
  snow: string;
}

export interface QualitySpec {
  id: QualityTier;
  label: string;
  particles: number;
  shellRings: number;
  shellPointsPerRing: number;
  snowCount: number;
  pixelRatioCap: number;
  allowTwoHands: boolean;
  detectionFps: number;
}

export interface HandFrame {
  handCount: number;
  gesture: HandGesture;
  palmX: number;
  palmY: number;
  pinchDist: number;
  twoHandDist: number;
  landmarks: Array<{ x: number; y: number; z: number }>;
  confidence: number;
  timestampMs: number;
}

export interface GestureOutput {
  state: FsmState;
  deltaYaw: number;
  deltaPitch: number;
  targetZoom: number;
  explodeFactor: number;
  chargeFactor: number;
  revealActive: boolean;
  handWorldX: number;
  handWorldY: number;
  handActive: boolean;
  gestureLabel: string;
}

export const PALETTES: Record<PaletteId, PaletteSpec> = {
  champagne: {
    id: 'champagne',
    label: 'Vàng Champagne',
    bg: '#05060d',
    primary: '#f8dfa4',
    secondary: '#d99e4c',
    accent: '#fff5d6',
    thread: '#e8c47a',
    snow: '#f4ecd8',
  },
  ice: {
    id: 'ice',
    label: 'Xanh Băng',
    bg: '#040a14',
    primary: '#a7e8ff',
    secondary: '#4b9cd3',
    accent: '#eef9ff',
    thread: '#76c7e8',
    snow: '#dcf4ff',
  },
  ruby: {
    id: 'ruby',
    label: 'Đỏ Nhung',
    bg: '#0d0407',
    primary: '#ff96a8',
    secondary: '#c83e5b',
    accent: '#ffe3d8',
    thread: '#e66c80',
    snow: '#ffeef0',
  },
  nebula: {
    id: 'nebula',
    label: 'Tím Ngân Hà',
    bg: '#070412',
    primary: '#c9b3ff',
    secondary: '#5fd4e8',
    accent: '#ffcef2',
    thread: '#9c86f5',
    snow: '#ece6ff',
  },
};

export const QUALITY_PRESETS: Record<QualityTier, QualitySpec> = {
  low: {
    id: 'low',
    label: 'Thấp',
    particles: 2200,
    shellRings: 6,
    shellPointsPerRing: 40,
    snowCount: 280,
    pixelRatioCap: 1.0,
    allowTwoHands: false,
    detectionFps: 10,
  },
  medium: {
    id: 'medium',
    label: 'Vừa',
    particles: 4800,
    shellRings: 10,
    shellPointsPerRing: 56,
    snowCount: 600,
    pixelRatioCap: 1.5,
    allowTwoHands: true,
    detectionFps: 14,
  },
  high: {
    id: 'high',
    label: 'Cao',
    particles: 8000,
    shellRings: 14,
    shellPointsPerRing: 72,
    snowCount: 1000,
    pixelRatioCap: 2.0,
    allowTwoHands: true,
    detectionFps: 18,
  },
};

declare global {
  interface Window {
    __NOEL_GIFT_DATA__?: GiftConfig | null;
  }
}
