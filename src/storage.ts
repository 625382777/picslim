import { Preferences } from '@capacitor/preferences';
import type { AppState, VaultEntry } from './types.ts';

const STORAGE_KEY = 'picslim_state_v1';
export const FREE_EXPORT_LIMIT = 3;
export const FREE_VAULT_LIMIT = 3;
export const MAX_BATCH_PHOTOS = 30;

export function createInitialState(): AppState {
  return {
    lang: 'en',
    isPro: false,
    freeExportsUsed: 0,
    activeTab: 'compress',
    targetKb: 200,
    compressFormat: 'jpeg',
    compareMode: 'split',
    convertFormat: 'jpeg',
    resizeWidth: 1920,
    resizeHeight: 1440,
    lockAspect: true,
    convertQuality: 88,
    resizePreset: 'hd1920',
    vault: []
  };
}

export async function loadState(): Promise<AppState> {
  try {
    const { value } = await Preferences.get({ key: STORAGE_KEY });
    if (!value) return createInitialState();
    const p = JSON.parse(value) as Partial<AppState>;
    const def = createInitialState();
    return {
      lang: p.lang === 'zh-Hans' || p.lang === 'zh-Hant' ? p.lang : 'en',
      isPro: Boolean(p.isPro),
      freeExportsUsed: Number.isFinite(p.freeExportsUsed) ? Number(p.freeExportsUsed) : 0,
      activeTab:
        p.activeTab === 'convert' || p.activeTab === 'exif' || p.activeTab === 'vault'
          ? p.activeTab
          : 'compress',
      targetKb: Number.isFinite(p.targetKb) && Number(p.targetKb) >= 20 ? Number(p.targetKb) : def.targetKb,
      compressFormat: p.compressFormat === 'webp' ? 'webp' : 'jpeg',
      compareMode: p.compareMode === 'toggle' ? 'toggle' : 'split',
      convertFormat:
        p.convertFormat === 'png' || p.convertFormat === 'webp' ? p.convertFormat : 'jpeg',
      resizeWidth:
        Number.isFinite(p.resizeWidth) && Number(p.resizeWidth) >= 32
          ? Number(p.resizeWidth)
          : def.resizeWidth,
      resizeHeight:
        Number.isFinite(p.resizeHeight) && Number(p.resizeHeight) >= 32
          ? Number(p.resizeHeight)
          : def.resizeHeight,
      lockAspect: p.lockAspect !== false,
      convertQuality:
        Number.isFinite(p.convertQuality) && Number(p.convertQuality) >= 10
          ? Number(p.convertQuality)
          : def.convertQuality,
      resizePreset: p.resizePreset || def.resizePreset,
      vault: Array.isArray(p.vault) ? (p.vault as VaultEntry[]) : []
    };
  } catch {
    return createInitialState();
  }
}

export async function saveState(state: AppState): Promise<void> {
  try {
    await Preferences.set({ key: STORAGE_KEY, value: JSON.stringify(state) });
  } catch {
    // Ignore transient quota errors on oversized vault items
  }
}
