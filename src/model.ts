export interface SilentRange {
  startMs: number;
  endMs: number;
}

export interface Clip {
  id: string;
  name: string;
  url: string;
  file: File;
  durationMs: number;
  startMs: number;
  endMs: number;
  speed: number;
  thumbnailUrl?: string;
  videoWidth: number;
  videoHeight: number;
  silentRanges?: SilentRange[];
}

export function clipOutMs(clip: Clip): number {
  return Math.max(0, Math.round((clip.endMs - clip.startMs) / clip.speed));
}

export enum Look {
  NONE = 'NONE',
  BW = 'BW',
  SEPIA = 'SEPIA',
  WARM = 'WARM',
  COOL = 'COOL',
  TEAL = 'TEAL',
  VINTAGE = 'VINTAGE',
  INVERT = 'INVERT',
  RAINBOW = 'RAINBOW',
  PULSE = 'PULSE',
  GLITCH = 'GLITCH',
}

export const LOOK_OPTIONS: { value: Look; label: string }[] = [
  { value: Look.NONE, label: 'Original' },
  { value: Look.BW, label: 'Noir' },
  { value: Look.SEPIA, label: 'Sepia' },
  { value: Look.WARM, label: 'Golden' },
  { value: Look.COOL, label: 'Arctic' },
  { value: Look.TEAL, label: 'Teal & Orange' },
  { value: Look.VINTAGE, label: 'Vintage' },
  { value: Look.INVERT, label: 'Negative' },
  { value: Look.RAINBOW, label: 'Rainbow Cycle ✨' },
  { value: Look.PULSE, label: 'Beat Flash ✨' },
  { value: Look.GLITCH, label: 'RGB Glitch ✨' },
];

export enum Motion {
  NONE = 'NONE',
  BREATHE = 'BREATHE',
  PUNCH = 'PUNCH',
  SHAKE = 'SHAKE',
  DRIFT = 'DRIFT',
  DOLLY = 'DOLLY',
  MIRROR = 'MIRROR',
}

export const MOTION_OPTIONS: { value: Motion; label: string }[] = [
  { value: Motion.NONE, label: 'None' },
  { value: Motion.BREATHE, label: 'Breathe' },
  { value: Motion.PUNCH, label: 'Beat Punch ✨' },
  { value: Motion.SHAKE, label: 'Camera Shake ✨' },
  { value: Motion.DRIFT, label: 'Drift Pan' },
  { value: Motion.DOLLY, label: 'Dolly Zoom-In' },
  { value: Motion.MIRROR, label: 'Mirror' },
];

export enum Aspect {
  ORIGINAL = 'ORIGINAL',
  PORTRAIT = 'PORTRAIT',
  SQUARE = 'SQUARE',
  FOUR_FIVE = 'FOUR_FIVE',
  LANDSCAPE = 'LANDSCAPE',
}

export const ASPECT_OPTIONS: { value: Aspect; label: string; ratio: number | null }[] = [
  { value: Aspect.ORIGINAL, label: 'Original', ratio: null },
  { value: Aspect.PORTRAIT, label: '9:16 Reels', ratio: 9 / 16 },
  { value: Aspect.SQUARE, label: '1:1', ratio: 1 },
  { value: Aspect.FOUR_FIVE, label: '4:5', ratio: 4 / 5 },
  { value: Aspect.LANDSCAPE, label: '16:9', ratio: 16 / 9 },
];

export function aspectRatioOf(aspect: Aspect): number | null {
  return ASPECT_OPTIONS.find((a) => a.value === aspect)?.ratio ?? null;
}

export interface Project {
  clips: Clip[];
  look: Look;
  motion: Motion;
  brightness: number;
  contrast: number;
  saturation: number;
  temperature: number;
  fade: boolean;
  rotation: number;
  aspect: Aspect;
  fill: boolean;
  height: number;
  text: string;
  textX: number;
  textY: number;
  textScale: number;
  textColor: string;
  textBg: boolean;
  emoji: string;
  emojiX: number;
  emojiY: number;
  emojiScale: number;
  volume: number;
  silenceCut: boolean;
  musicUrl: string | null;
  musicName: string | null;
  musicFile: File | null;
  musicVolume: number;
}

export function createInitialProject(): Project {
  return {
    clips: [],
    look: Look.NONE,
    motion: Motion.NONE,
    brightness: 0,
    contrast: 0,
    saturation: 0,
    temperature: 0,
    fade: false,
    rotation: 0,
    aspect: Aspect.ORIGINAL,
    fill: true,
    height: 0,
    text: '',
    textX: 0,
    textY: -0.7,
    textScale: 1.5,
    textColor: '#FFFFFF',
    textBg: false,
    emoji: '',
    emojiX: 0.7,
    emojiY: 0.7,
    emojiScale: 0.6,
    volume: 1,
    silenceCut: false,
    musicUrl: null,
    musicName: null,
    musicFile: null,
    musicVolume: 0.6,
  };
}

export function fmt(ms: number): string {
  const safe = Math.max(0, Math.floor(ms));
  const mins = Math.floor(safe / 60000);
  const secs = Math.floor(safe / 1000) % 60;
  const tenths = Math.floor(safe / 100) % 10;
  return `${mins}:${secs.toString().padStart(2, '0')}.${tenths}`;
}

export const TEXT_COLORS: { label: string; value: string }[] = [
  { label: 'White', value: '#FFFFFF' },
  { label: 'Yellow', value: '#FFD60A' },
  { label: 'Red', value: '#FF453A' },
  { label: 'Cyan', value: '#3DDCFF' },
  { label: 'Black', value: '#000000' },
];

export const EMOJI_OPTIONS = ['', '🔥', '😂', '❤️', '⭐', '💯', '🎉', '👑', '⚡', '🚀'];
export const SPEED_OPTIONS = [0.25, 0.5, 1, 1.5, 2, 3, 4];
export const RESOLUTION_OPTIONS = [0, 480, 720, 1080];
