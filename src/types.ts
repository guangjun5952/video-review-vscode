export interface PinPoint {
  x: number; // 0 - 100 (%)
  y: number; // 0 - 100 (%)
  label: string; // e.g. "画面中下方"
}

export interface NormalizedPoint {
  x: number; // 0 - 1
  y: number; // 0 - 1
}

export interface AnnotationStroke {
  type: 'freehand' | 'rect' | 'ellipse' | 'arrow';
  color: string;
  size: number; // relative stroke size (e.g. 3..8 at 720p reference)
  points: NormalizedPoint[];
}

export interface ReviewComment {
  id: string;
  scope?: 'timestamp' | 'global'; // default 'timestamp'
  time: number; // seconds (0 for global)
  endTime?: number | null; // optional range end in seconds
  text: string;
  tag?: string;
  pin?: PinPoint | null;
  annotations?: AnnotationStroke[];
  annotatedImagePath?: string | null;
  thumbnail?: string | null;
  resolved: boolean;
  createdAt: number;
  updatedAt?: number;
}

export interface ReviewSessionData {
  version: 1;
  videoPath: string;
  fps: number;
  generalNote: string; // legacy field, auto-migrated to global comment if present
  comments: ReviewComment[];
  updatedAt: number;
}

export interface ExtensionConfig {
  defaultFps: number;
  defaultLayout: 'side' | 'bottom';
  autoPauseOnType: boolean;
  includeFrameNumber: boolean;
  includeAbsolutePath: boolean;
  includeAnnotatedImage: boolean;
  audioCompatMode: 'auto' | 'always' | 'off';
  ffmpegPath: string;
}
