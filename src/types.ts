export type AppLang = 'en' | 'zh-Hans' | 'zh-Hant';
export type TabId = 'compress' | 'convert' | 'exif' | 'vault';
export type OutputFormat = 'jpeg' | 'webp' | 'png';
export type ResizePresetId = 'custom' | 'hd1920' | 'social1080' | 'web800' | 'passport600';

export interface ExifMetadata {
  hasExif: boolean;
  hasGps: boolean;
  camera: string;
  lens: string;
  dateTime: string;
  gpsSummary: string;
  colorSpace: string;
  exposure: string;
  tagCount: number;
}

export interface PhotoItem {
  id: string;
  name: string;
  originalFormat: string;
  originalBytes: number;
  width: number;
  height: number;
  dataUrl: string;
  rawBase64?: string;
  exif: ExifMetadata;
  isSample?: boolean;
}

export interface ProcessedResult {
  photoId: string;
  sourceName: string;
  outputName: string;
  format: OutputFormat;
  beforeBytes: number;
  afterBytes: number;
  beforeWidth: number;
  beforeHeight: number;
  afterWidth: number;
  afterHeight: number;
  qualityUsed: number;
  scaleUsed: number;
  dataUrl: string;
  hitTargetKb?: boolean;
  exifStripped: boolean;
}

export interface VaultEntry {
  id: string;
  outputName: string;
  mimeType: string;
  sizeBytes: number;
  beforeBytes: number;
  width: number;
  height: number;
  formatLabel: string;
  exifClean: boolean;
  createdAt: string;
  dataUrl: string;
}

export interface AppState {
  lang: AppLang;
  isPro: boolean;
  freeExportsUsed: number;
  activeTab: TabId;
  targetKb: number;
  compressFormat: 'jpeg' | 'webp';
  compareMode: 'split' | 'toggle';
  convertFormat: OutputFormat;
  resizeWidth: number;
  resizeHeight: number;
  lockAspect: boolean;
  convertQuality: number;
  resizePreset: ResizePresetId;
  vault: VaultEntry[];
}
