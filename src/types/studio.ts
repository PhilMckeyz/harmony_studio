export type TimeSignature = '4/4' | '3/4' | '6/8' | '2/4';
export type CountInBars = 0 | 1 | 2;
export type TrackColorKey =
  | 'soprano'
  | 'alto'
  | 'tenor'
  | 'bass'
  | 'harmony'
  | 'baritone'
  | 'lead';

export interface Track {
  id: string;
  name: string;
  colorKey: TrackColorKey;
  volume: number; // 0 to 100
  muted: boolean;
  solo: boolean;
  hasAudio: boolean;
  duration: number; // seconds
  waveformPeaks: number[]; // normalized 0..1
  audioVersion: number;
}

export interface Project {
  id: string;
  title: string;
  bpm: number;
  timeSignature: TimeSignature;
  metronomeEnabled: boolean;
  countInBars: CountInBars;
  tracks: Track[];
  createdAt: number;
  updatedAt: number;
}

export interface StudioSettings {
  theme: 'light' | 'dark';
  echoCancellation: boolean;
  noiseSuppression: boolean;
  recordingSyncOffsetMs: number; // manual fine-tune in ms (-100 to +150) on top of auto-detected hardware latency
}

export interface TrackColorStyle {
  dotClass: string;
  textClass: string;
  containerClass: string;
  borderClass: string;
  accentClass: string;
  badgeTextClass: string;
  hex: string;
}

export const TRACK_COLOR_MAP: Record<TrackColorKey, TrackColorStyle> = {
  soprano: {
    dotClass: 'bg-track-soprano',
    textClass: 'text-track-soprano',
    containerClass: 'bg-track-soprano-container/50 dark:bg-track-soprano/15',
    borderClass: 'border-track-soprano/25 dark:border-track-soprano/40',
    accentClass: 'accent-track-soprano',
    badgeTextClass: 'bg-track-soprano-container text-track-soprano dark:bg-track-soprano/25 dark:text-purple-200',
    hex: '#7C3AED',
  },
  alto: {
    dotClass: 'bg-track-alto',
    textClass: 'text-track-alto',
    containerClass: 'bg-track-alto-container/50 dark:bg-track-alto/15',
    borderClass: 'border-track-alto/25 dark:border-track-alto/40',
    accentClass: 'accent-track-alto',
    badgeTextClass: 'bg-track-alto-container text-light-primary dark:bg-track-alto/25 dark:text-blue-200',
    hex: '#2563EB',
  },
  tenor: {
    dotClass: 'bg-track-tenor',
    textClass: 'text-track-tenor',
    containerClass: 'bg-track-tenor-container/50 dark:bg-track-tenor/15',
    borderClass: 'border-track-tenor/25 dark:border-track-tenor/40',
    accentClass: 'accent-track-tenor',
    badgeTextClass: 'bg-track-tenor-container text-track-tenor dark:bg-track-tenor/25 dark:text-teal-200',
    hex: '#0D9488',
  },
  bass: {
    dotClass: 'bg-track-bass',
    textClass: 'text-track-bass',
    containerClass: 'bg-track-bass-container/50 dark:bg-track-bass/15',
    borderClass: 'border-track-bass/25 dark:border-track-bass/40',
    accentClass: 'accent-track-bass',
    badgeTextClass: 'bg-track-bass-container text-track-bass dark:bg-track-bass/25 dark:text-orange-200',
    hex: '#EA580C',
  },
  harmony: {
    dotClass: 'bg-track-harmony',
    textClass: 'text-track-harmony',
    containerClass: 'bg-track-harmony-container/50 dark:bg-track-harmony/15',
    borderClass: 'border-track-harmony/25 dark:border-track-harmony/40',
    accentClass: 'accent-track-harmony',
    badgeTextClass: 'bg-track-harmony-container text-track-harmony dark:bg-track-harmony/25 dark:text-indigo-200',
    hex: '#4F46E5',
  },
  baritone: {
    dotClass: 'bg-light-tertiary dark:bg-dark-tertiary',
    textClass: 'text-light-tertiary dark:text-dark-tertiary',
    containerClass: 'bg-light-tertiary-container/50 dark:bg-dark-tertiary-container/30',
    borderClass: 'border-light-tertiary/25 dark:border-dark-tertiary/40',
    accentClass: 'accent-light-tertiary',
    badgeTextClass: 'bg-light-tertiary-container text-light-on-tertiary-container dark:bg-dark-tertiary-container dark:text-dark-on-tertiary-container',
    hex: '#943700',
  },
  lead: {
    dotClass: 'bg-light-primary dark:bg-dark-primary',
    textClass: 'text-light-primary dark:text-dark-primary',
    containerClass: 'bg-light-secondary-container/50 dark:bg-dark-secondary-container/30',
    borderClass: 'border-light-primary/25 dark:border-dark-primary/40',
    accentClass: 'accent-light-primary',
    badgeTextClass: 'bg-light-secondary-container text-light-on-secondary-container dark:bg-dark-secondary-container dark:text-dark-on-secondary-container',
    hex: '#004AC6',
  },
};

export interface TrackPreset {
  id: string;
  label: string;
  defaultName: string;
  colorKey: TrackColorKey;
  isCustom?: boolean;
}

export const TRACK_PRESETS: TrackPreset[] = [
  { id: 'bass', label: 'Bass', defaultName: 'BASS', colorKey: 'bass' },
  { id: 'baritone', label: 'Baritone', defaultName: 'BARITONE', colorKey: 'baritone' },
  { id: 'lead', label: 'Lead Vocal', defaultName: 'LEAD VOCAL', colorKey: 'lead' },
  { id: 'harmony-1', label: 'Harmony 1', defaultName: 'HARMONY 1', colorKey: 'harmony' },
  { id: 'harmony-2', label: 'Harmony 2', defaultName: 'HARMONY 2', colorKey: 'tenor' },
  { id: 'custom', label: 'Custom Track', defaultName: 'CUSTOM PART', colorKey: 'soprano', isCustom: true },
];
