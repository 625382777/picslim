import './styles.css';
import { App as CapApp } from '@capacitor/app';
import { Haptics, ImpactStyle } from '@capacitor/haptics';
import { StatusBar, Style } from '@capacitor/status-bar';
import { STRINGS } from './i18n.ts';
import { emptyExifMetadata, parseJpegExif } from './logic/exifCodec.ts';
import {
  bytesToDataUrl,
  compressToTargetKb,
  convertAndResizePhoto,
  dataUrlToBytes,
  formatBytes,
  generateSamplePhotos,
  loadImageElement,
  replaceExt,
  stripExifFromPhoto
} from './logic/imageCodec.ts';
import { createZipBytes } from './logic/zipCodec.ts';
import {
  DEFAULT_PRICE_DISPLAY,
  buyPro,
  checkProEntitlement,
  fetchProProduct,
  isNativeIos,
  listenEntitlementUpdates,
  restorePro
} from './services/iap.ts';
import {
  decodeNativeImageIfAvailable,
  exportDataUrlFile,
  exportImageOrSavePhotos
} from './services/nativeBridge.ts';
import {
  FREE_EXPORT_LIMIT,
  FREE_VAULT_LIMIT,
  MAX_BATCH_PHOTOS,
  loadState,
  saveState
} from './storage.ts';
import type {
  AppLang,
  AppState,
  OutputFormat,
  PhotoItem,
  ProcessedResult,
  ResizePresetId,
  TabId,
  VaultEntry
} from './types.ts';

let state: AppState;
let photos: PhotoItem[] = [];
let activePhotoId = '';
let compressResults: ProcessedResult[] = [];
let activeResult: ProcessedResult | null = null;
let convertResult: ProcessedResult | null = null;
let showOriginalToggle = false;
let isBusy = false;
let proPriceDisplay = DEFAULT_PRICE_DISPLAY;
let showPaywall = false;
let toastMsg = '';
let toastTimer: number | null = null;

function t() {
  return STRINGS[state.lang] || STRINGS.en;
}

function esc(s: string | number): string {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function showToast(msg: string): void {
  toastMsg = msg;
  const el = document.querySelector('#toast-box') as HTMLElement | null;
  if (el) {
    el.textContent = msg;
    el.hidden = false;
  }
  if (toastTimer) window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    toastMsg = '';
    const box = document.querySelector('#toast-box') as HTMLElement | null;
    if (box) box.hidden = true;
  }, 2400);
}

function haptic(): void {
  if (isNativeIos()) {
    void Haptics.impact({ style: ImpactStyle.Light }).catch(() => {});
  }
}

function persist(): void {
  void saveState(state);
}

function getActivePhoto(): PhotoItem | undefined {
  return photos.find((p) => p.id === activePhotoId) || photos[0];
}

function syncResizeInputsFromActive(): void {
  const p = getActivePhoto();
  if (!p) return;
  if (state.resizePreset === 'hd1920') {
    const ratio = p.height / Math.max(1, p.width);
    state.resizeWidth = 1920;
    state.resizeHeight = Math.max(32, Math.round(1920 * ratio));
  } else if (state.resizePreset === 'social1080') {
    const ratio = p.height / Math.max(1, p.width);
    state.resizeWidth = 1080;
    state.resizeHeight = Math.max(32, Math.round(1080 * ratio));
  } else if (state.resizePreset === 'web800') {
    state.resizeWidth = 800;
    state.resizeHeight = 600;
  } else if (state.resizePreset === 'passport600') {
    state.resizeWidth = 600;
    state.resizeHeight = 600;
  }
}

function openPaywall(reason?: string): void {
  showPaywall = true;
  renderApp();
  if (reason) showToast(reason);
}

function canExportMore(): boolean {
  if (state.isPro) return true;
  if (state.freeExportsUsed < FREE_EXPORT_LIMIT) return true;
  openPaywall(t().toastFreeLimitHint);
  return false;
}

function addToVault(entry: VaultEntry): void {
  if (!state.isPro && state.vault.length >= FREE_VAULT_LIMIT) {
    state.vault = [entry, ...state.vault.slice(0, FREE_VAULT_LIMIT - 1)];
  } else {
    state.vault = [entry, ...state.vault];
  }
}

async function runCompressActive(): Promise<void> {
  const p = getActivePhoto();
  if (!p) return;
  isBusy = true;
  renderApp();
  try {
    const res = await compressToTargetKb(p, state.targetKb, state.compressFormat);
    activeResult = res;
    compressResults = [res];
  } finally {
    isBusy = false;
    renderApp();
  }
}

async function runCompressBatch(): Promise<void> {
  if (!state.isPro) {
    openPaywall(t().toastBatchProHint);
    return;
  }
  if (photos.length === 0) return;
  isBusy = true;
  renderApp();
  try {
    const list: ProcessedResult[] = [];
    for (const p of photos.slice(0, MAX_BATCH_PHOTOS)) {
      list.push(await compressToTargetKb(p, state.targetKb, state.compressFormat));
    }
    compressResults = list;
    activeResult = list.find((r) => r.photoId === activePhotoId) || list[0] || null;
    showToast(t().toastBatchDone);
  } finally {
    isBusy = false;
    renderApp();
  }
}

async function exportCompressedActive(): Promise<void> {
  if (!activeResult) await runCompressActive();
  if (!activeResult || !canExportMore()) return;

  if (!state.isPro) state.freeExportsUsed += 1;
  addToVault({
    id: `v_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    outputName: activeResult.outputName,
    mimeType: activeResult.format === 'webp' ? 'image/webp' : 'image/jpeg',
    sizeBytes: activeResult.afterBytes,
    beforeBytes: activeResult.beforeBytes,
    width: activeResult.afterWidth,
    height: activeResult.afterHeight,
    formatLabel: `${activeResult.format.toUpperCase()} · ${activeResult.afterWidth}×${activeResult.afterHeight}`,
    exifClean: true,
    createdAt: new Date().toLocaleTimeString(),
    dataUrl: activeResult.dataUrl
  });
  persist();
  haptic();
  const savedToPhotos = await exportImageOrSavePhotos(activeResult.dataUrl, activeResult.outputName);
  showToast(savedToPhotos ? t().toastSavedPhotos : t().toastSavedVault);
  renderApp();
}

async function exportBatchZip(mode: 'compress' | 'convert'): Promise<void> {
  if (!state.isPro) {
    openPaywall(t().toastBatchProHint);
    return;
  }
  isBusy = true;
  renderApp();
  try {
    const items = photos.slice(0, MAX_BATCH_PHOTOS);
    const results: ProcessedResult[] = [];
    if (mode === 'compress') {
      if (compressResults.length === items.length) {
        results.push(...compressResults);
      } else {
        for (const p of items) {
          results.push(await compressToTargetKb(p, state.targetKb, state.compressFormat));
        }
        compressResults = results;
        activeResult = results[0] || null;
      }
    } else {
      for (const p of items) {
        const ratio = p.height / Math.max(1, p.width);
        const w = state.resizeWidth;
        const h = state.lockAspect ? Math.max(32, Math.round(w * ratio)) : state.resizeHeight;
        results.push(
          await convertAndResizePhoto(p, {
            format: state.convertFormat,
            width: w,
            height: h,
            quality: state.convertQuality
          })
        );
      }
    }

    const zipBytes = await createZipBytes(
      results.map((r, i) => ({
        name: `${String(i + 1).padStart(2, '0')}_${r.outputName}`,
        data: dataUrlToBytes(r.dataUrl)
      }))
    );
    const zipUrl = bytesToDataUrl(zipBytes, 'application/zip');
    const zipName = `PicSlim_Batch_${results.length}Photos.zip`;
    const totalBefore = results.reduce((acc, r) => acc + r.beforeBytes, 0);
    addToVault({
      id: `v_zip_${Date.now()}`,
      outputName: zipName,
      mimeType: 'application/zip',
      sizeBytes: zipBytes.length,
      beforeBytes: totalBefore,
      width: results[0]?.afterWidth || 0,
      height: results[0]?.afterHeight || 0,
      formatLabel: `ZIP · ${results.length} files`,
      exifClean: true,
      createdAt: new Date().toLocaleTimeString(),
      dataUrl: zipUrl
    });
    persist();
    haptic();
    await exportDataUrlFile(zipUrl, zipName);
    showToast(t().toastZipExported);
  } finally {
    isBusy = false;
    renderApp();
  }
}

async function runConvertActive(): Promise<void> {
  const p = getActivePhoto();
  if (!p || !canExportMore()) return;
  isBusy = true;
  renderApp();
  try {
    const res = await convertAndResizePhoto(p, {
      format: state.convertFormat,
      width: state.resizeWidth,
      height: state.resizeHeight,
      quality: state.convertQuality
    });
    convertResult = res;
    if (!state.isPro) state.freeExportsUsed += 1;
    addToVault({
      id: `v_conv_${Date.now()}`,
      outputName: res.outputName,
      mimeType:
        res.format === 'png'
          ? 'image/png'
          : res.format === 'webp'
            ? 'image/webp'
            : 'image/jpeg',
      sizeBytes: res.afterBytes,
      beforeBytes: res.beforeBytes,
      width: res.afterWidth,
      height: res.afterHeight,
      formatLabel: `${res.format.toUpperCase()} · ${res.afterWidth}×${res.afterHeight}`,
      exifClean: true,
      createdAt: new Date().toLocaleTimeString(),
      dataUrl: res.dataUrl
    });
    persist();
    haptic();
    const savedPhotos = await exportImageOrSavePhotos(res.dataUrl, res.outputName);
    showToast(savedPhotos ? t().toastSavedPhotos : t().toastConverted);
  } finally {
    isBusy = false;
    renderApp();
  }
}

async function runStripExifActive(): Promise<void> {
  const p = getActivePhoto();
  if (!p || !canExportMore()) return;
  isBusy = true;
  renderApp();
  try {
    const { result, verifiedExif } = await stripExifFromPhoto(p);
    p.dataUrl = result.dataUrl;
    p.originalBytes = result.afterBytes;
    p.exif = verifiedExif;
    p.name = replaceExt(p.name, 'jpg', '_Clean');
    if (!state.isPro) state.freeExportsUsed += 1;
    addToVault({
      id: `v_exif_${Date.now()}`,
      outputName: result.outputName,
      mimeType: 'image/jpeg',
      sizeBytes: result.afterBytes,
      beforeBytes: result.beforeBytes,
      width: result.afterWidth,
      height: result.afterHeight,
      formatLabel: `EXIF-Clean JPG · ${result.afterWidth}×${result.afterHeight}`,
      exifClean: true,
      createdAt: new Date().toLocaleTimeString(),
      dataUrl: result.dataUrl
    });
    persist();
    haptic();
    await exportImageOrSavePhotos(result.dataUrl, result.outputName);
    showToast(t().toastExifStripped);
  } finally {
    isBusy = false;
    renderApp();
  }
}

async function handlePickedFiles(files: FileList | null): Promise<void> {
  if (!files || files.length === 0) return;
  const incoming = Array.from(files).slice(0, MAX_BATCH_PHOTOS);
  isBusy = true;
  renderApp();
  try {
    const added: PhotoItem[] = [];
    for (let i = 0; i < incoming.length; i++) {
      const file = incoming[i];
      const buf = new Uint8Array(await file.arrayBuffer());
      const ext = (file.name.split('.').pop() || 'jpg').toUpperCase();
      const rawDataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Read error'));
        reader.readAsDataURL(file);
      });

      const nativeDecoded = await decodeNativeImageIfAvailable(rawDataUrl, 3200);
      if (nativeDecoded) {
        added.push({
          id: `u_${Date.now()}_${i}`,
          name: file.name,
          originalFormat: nativeDecoded.format || ext,
          originalBytes: buf.length,
          width: nativeDecoded.width,
          height: nativeDecoded.height,
          dataUrl: nativeDecoded.dataUrl,
          exif: {
            hasExif: nativeDecoded.hasExif,
            hasGps: nativeDecoded.hasGps,
            camera: nativeDecoded.camera,
            lens: nativeDecoded.lens,
            dateTime: nativeDecoded.dateTime,
            gpsSummary: nativeDecoded.gpsSummary,
            colorSpace: nativeDecoded.colorSpace || 'sRGB',
            exposure: '',
            tagCount: nativeDecoded.tagCount
          }
        });
      } else {
        const img = await loadImageElement(rawDataUrl);
        const exif =
          buf[0] === 0xff && buf[1] === 0xd8 ? parseJpegExif(buf) : emptyExifMetadata('sRGB');
        added.push({
          id: `u_${Date.now()}_${i}`,
          name: file.name,
          originalFormat: ext,
          originalBytes: buf.length,
          width: img.naturalWidth || img.width,
          height: img.naturalHeight || img.height,
          dataUrl: rawDataUrl,
          exif
        });
      }
    }

    if (added.length > 0) {
      photos = [...added, ...photos].slice(0, MAX_BATCH_PHOTOS);
      activePhotoId = added[0].id;
      syncResizeInputsFromActive();
      activeResult = null;
      compressResults = [];
      convertResult = null;
      await runCompressActive();
      showToast(t().toastPhotosAdded);
    }
  } catch {
    showToast('Unable to decode selected image.');
  } finally {
    isBusy = false;
    renderApp();
  }
}

function renderTopBar(): string {
  const s = t();
  const proClass = state.isPro ? 'pro-done' : 'pro-gold';
  const proText = state.isPro ? s.proUnlocked : s.proBadge;
  return `
    <header class="top-bar">
      <div class="brand-wrap">
        <h1>${esc(s.appName)}</h1>
        <p>${esc(s.tagline)}</p>
      </div>
      <div class="top-actions">
        <button id="btn-lang" class="pill-btn" type="button">${esc(s.langLabel)}</button>
        <button id="btn-pro" class="pill-btn ${proClass}" type="button">${esc(proText)}</button>
      </div>
    </header>
  `;
}

function renderPhotoQueueCard(): string {
  const s = t();
  const freeLeft = Math.max(0, FREE_EXPORT_LIMIT - state.freeExportsUsed);
  const statusText = state.isPro
    ? `${photos.length} ${s.photosLoaded} · ${s.proUnlocked}`
    : `${photos.length} ${s.photosLoaded} · ${s.freeRemaining}: ${freeLeft}/${FREE_EXPORT_LIMIT}`;

  return `
    <section class="card">
      <div class="card-title">
        <span>${esc(s.sampleTitle)}</span>
        <button id="btn-reset-samples" class="btn btn-outline btn-sm" type="button">${esc(s.reloadSamples)}</button>
      </div>
      <div class="status-strip" style="margin-bottom:10px;">
        <span>${esc(statusText)}</span>
      </div>
      <div class="queue-strip">
        ${photos
          .map(
            (p) => `
          <button class="photo-pill ${p.id === activePhotoId ? 'active' : ''}" data-photo-id="${esc(p.id)}" type="button">
            <img src="${esc(p.dataUrl)}" alt="${esc(p.name)}" />
            <div class="photo-pill-meta">
              <strong>${esc(p.name)}</strong>
              <span>${esc(formatBytes(p.originalBytes))} · ${p.width}×${p.height}</span>
            </div>
          </button>
        `
          )
          .join('')}
      </div>
      <input id="input-photo-files" type="file" accept="image/*,.heic,.heif,.webp" multiple hidden />
      <button id="btn-pick-photos" class="btn btn-outline" style="width:100%;" type="button">${esc(s.pickPhotos)}</button>
    </section>
  `;
}

function renderCompressTab(): string {
  const s = t();
  const active = getActivePhoto();
  const res = activeResult;
  const savedPct =
    res && res.beforeBytes > 0
      ? Math.max(0, Math.round(((res.beforeBytes - res.afterBytes) / res.beforeBytes) * 100))
      : 0;

  return `
    ${renderPhotoQueueCard()}
    <section class="card">
      <h2 class="card-title">${esc(s.targetKbTitle)}</h2>
      <div class="field" style="margin-bottom:10px;">
        <label>${esc(s.quickPresets)}</label>
        <div class="chip-row">
          <button class="chip-btn kb-chip ${state.targetKb === 100 ? 'active' : ''}" data-kb="100" type="button">
            &lt; 100 KB ${state.isPro ? '' : `<span class="badge-pro">${esc(s.proTag)}</span>`}
          </button>
          <button class="chip-btn kb-chip ${state.targetKb === 200 ? 'active' : ''}" data-kb="200" type="button">&lt; 200 KB</button>
          <button class="chip-btn kb-chip ${state.targetKb === 500 ? 'active' : ''}" data-kb="500" type="button">&lt; 500 KB</button>
          <button class="chip-btn kb-chip ${state.targetKb === 1024 ? 'active' : ''}" data-kb="1024" type="button">&lt; 1 MB</button>
        </div>
      </div>

      <div class="slider-box">
        <div class="slider-header">
          <span>${esc(s.customKbLabel)}</span>
          <strong id="lbl-target-kb">${state.targetKb} KB</strong>
        </div>
        <input id="range-target-kb" class="slider-input" type="range" min="20" max="5000" step="10" value="${state.targetKb}" />
      </div>

      <div class="field" style="margin-top:10px;">
        <label>${esc(s.outputFmtLabel)}</label>
        <div class="chip-row">
          <button class="chip-btn fmt-chip ${state.compressFormat === 'jpeg' ? 'active' : ''}" data-fmt="jpeg" type="button">JPG</button>
          <button class="chip-btn fmt-chip ${state.compressFormat === 'webp' ? 'active' : ''}" data-fmt="webp" type="button">WebP</button>
        </div>
      </div>

      <div class="btn-row" style="margin-top:12px;">
        <button id="btn-compress-one" class="btn btn-primary" style="flex:1;" type="button" ${isBusy ? 'disabled' : ''}>
          ${esc(s.compressOneBtn)}
        </button>
        <button id="btn-compress-batch" class="btn btn-navy" style="flex:1;" type="button" ${isBusy ? 'disabled' : ''}>
          ${esc(s.compressBatchBtn)} (${photos.length}) ${state.isPro ? '' : '✨'}
        </button>
      </div>
    </section>

    ${
      active && res
        ? `
      <section class="card">
        <div class="card-title">
          <span>${res.hitTargetKb ? `✓ ${esc(s.hitTargetBadge)}` : esc(res.outputName)}</span>
          <div class="chip-row">
            <button id="btn-cmp-split" class="chip-btn ${state.compareMode === 'split' ? 'active' : ''}" type="button">${esc(s.compareSplit)}</button>
            <button id="btn-cmp-toggle" class="chip-btn ${state.compareMode === 'toggle' ? 'active' : ''}" type="button">${esc(s.compareToggle)}</button>
          </div>
        </div>

        <div class="metrics-bar">
          <div class="metric-box">
            <span>${esc(s.beforeLabel)}</span>
            <strong>${esc(formatBytes(res.beforeBytes))}</strong>
          </div>
          <div class="metric-box accent">
            <span>${esc(s.afterLabel)}</span>
            <strong>${esc(formatBytes(res.afterBytes))}</strong>
          </div>
          <div class="metric-box accent">
            <span>${esc(s.savedLabel)}</span>
            <strong>-${savedPct}%</strong>
          </div>
        </div>

        ${
          state.compareMode === 'split'
            ? `
          <div class="compare-split-grid">
            <div class="compare-pane">
              <img src="${esc(active.dataUrl)}" alt="Original" />
              <div class="pane-tag">${esc(s.beforeLabel)} · ${active.width}×${active.height}</div>
            </div>
            <div class="compare-pane">
              <img src="${esc(res.dataUrl)}" alt="Compressed" />
              <div class="pane-tag">${esc(s.afterLabel)} · ${res.afterWidth}×${res.afterHeight} (Q${res.qualityUsed})</div>
            </div>
          </div>
        `
            : `
          <div id="btn-toggle-before-after" class="compare-single">
            <img src="${esc(showOriginalToggle ? active.dataUrl : res.dataUrl)}" alt="Comparison" />
            <div class="pane-tag">${esc(showOriginalToggle ? s.showingBefore : s.showingAfter)}</div>
          </div>
        `
        }

        <div class="btn-row" style="margin-top:12px;">
          <button id="btn-export-result" class="btn btn-emerald" style="flex:1;" type="button">${esc(s.exportSaveBtn)}</button>
          <button id="btn-export-zip" class="btn btn-outline" style="flex:1;" type="button">${esc(s.exportZipBtn)} ${state.isPro ? '' : '✨'}</button>
        </div>
      </section>
    `
        : ''
    }
  `;
}

function renderConvertTab(): string {
  const s = t();
  const active = getActivePhoto();
  const res = convertResult;

  return `
    ${renderPhotoQueueCard()}
    <section class="card">
      <h2 class="card-title">${esc(s.convertTitle)}</h2>
      <p class="hint-text" style="margin-bottom:10px;">${esc(s.convertSub)}</p>

      <div class="field" style="margin-bottom:10px;">
        <label>${esc(s.outputFmtLabel)}</label>
        <div class="chip-row">
          <button class="chip-btn conv-fmt-chip ${state.convertFormat === 'jpeg' ? 'active' : ''}" data-conv-fmt="jpeg" type="button">JPG</button>
          <button class="chip-btn conv-fmt-chip ${state.convertFormat === 'png' ? 'active' : ''}" data-conv-fmt="png" type="button">PNG</button>
          <button class="chip-btn conv-fmt-chip ${state.convertFormat === 'webp' ? 'active' : ''}" data-conv-fmt="webp" type="button">WebP</button>
        </div>
      </div>

      <div class="field" style="margin-bottom:10px;">
        <label>${esc(s.resizePresetsLabel)}</label>
        <div class="chip-row">
          <button class="chip-btn resize-preset-chip ${state.resizePreset === 'hd1920' ? 'active' : ''}" data-preset="hd1920" type="button">${esc(s.presetHd)}</button>
          <button class="chip-btn resize-preset-chip ${state.resizePreset === 'social1080' ? 'active' : ''}" data-preset="social1080" type="button">${esc(s.presetSocial)}</button>
          <button class="chip-btn resize-preset-chip ${state.resizePreset === 'web800' ? 'active' : ''}" data-preset="web800" type="button">${esc(s.presetWeb)}</button>
          <button class="chip-btn resize-preset-chip ${state.resizePreset === 'passport600' ? 'active' : ''}" data-preset="passport600" type="button">${esc(s.presetPassport)}</button>
        </div>
      </div>

      <div class="grid-2">
        <div class="field">
          <label>${esc(s.widthLabel)}</label>
          <input id="input-width" type="number" min="32" max="4096" value="${state.resizeWidth}" />
        </div>
        <div class="field">
          <label>${esc(s.heightLabel)}</label>
          <input id="input-height" type="number" min="32" max="4096" value="${state.resizeHeight}" />
        </div>
      </div>

      <label class="check-line">
        <input id="chk-lock-aspect" type="checkbox" ${state.lockAspect ? 'checked' : ''} />
        <span>${esc(s.lockAspectLabel)}</span>
      </label>

      ${
        state.convertFormat !== 'png'
          ? `
        <div class="slider-box">
          <div class="slider-header">
            <span>${esc(s.qualityLabel)}</span>
            <strong id="lbl-conv-quality">${state.convertQuality}%</strong>
          </div>
          <input id="range-conv-quality" class="slider-input" type="range" min="20" max="100" value="${state.convertQuality}" />
        </div>
      `
          : ''
      }

      <div class="btn-row" style="margin-top:12px;">
        <button id="btn-convert-apply" class="btn btn-primary" style="flex:1;" type="button" ${isBusy ? 'disabled' : ''}>
          ${esc(s.convertApplyBtn)}
        </button>
        <button id="btn-convert-batch-zip" class="btn btn-navy" style="flex:1;" type="button" ${isBusy ? 'disabled' : ''}>
          ${esc(s.convertBatchZipBtn)} ${state.isPro ? '' : '✨'}
        </button>
      </div>

      ${
        active && res
          ? `
        <div class="status-strip" style="margin-top:10px;">
          <span>✓ ${esc(res.outputName)} · ${res.afterWidth}×${res.afterHeight} · ${esc(formatBytes(res.afterBytes))}</span>
        </div>
      `
          : ''
      }
    </section>
  `;
}

function renderExifTab(): string {
  const s = t();
  const active = getActivePhoto();
  if (!active) return renderPhotoQueueCard();
  const ex = active.exif;

  return `
    ${renderPhotoQueueCard()}
    <section class="card">
      <h2 class="card-title">${esc(s.exifTitle)}</h2>

      ${
        ex.hasGps || ex.hasExif
          ? `<div class="gps-alert">⚠️ ${esc(s.exifGpsWarning)}</div>`
          : `<div class="exif-clean-banner">🛡️ ${esc(s.exifCleanBanner)}</div>`
      }

      <div class="exif-grid">
        <div class="exif-cell">
          <span>${esc(s.exifCamera)}</span>
          <strong>${esc(ex.camera || s.exifNone)}</strong>
        </div>
        <div class="exif-cell">
          <span>${esc(s.exifDate)}</span>
          <strong>${esc(ex.dateTime || s.exifNone)}</strong>
        </div>
        <div class="exif-cell">
          <span>${esc(s.exifGpsCoords)}</span>
          <strong style="color:${ex.hasGps ? '#dc2626' : '#059669'};">${esc(ex.gpsSummary || s.exifNone)}</strong>
        </div>
        <div class="exif-cell">
          <span>${esc(s.exifTagsCount)}</span>
          <strong>${ex.tagCount}</strong>
        </div>
        <div class="exif-cell">
          <span>${esc(s.exifDims)}</span>
          <strong>${active.width} × ${active.height} px</strong>
        </div>
        <div class="exif-cell">
          <span>${esc(s.exifColor)}</span>
          <strong>${esc(ex.colorSpace || 'sRGB')}</strong>
        </div>
        <div class="exif-cell">
          <span>${esc(s.exifExposure)}</span>
          <strong>${esc(ex.exposure || s.exifNone)}</strong>
        </div>
        <div class="exif-cell">
          <span>${esc(s.exifLens)}</span>
          <strong>${esc(ex.lens || s.exifNone)}</strong>
        </div>
      </div>

      <button id="btn-strip-exif" class="btn btn-emerald" style="width:100%;" type="button" ${isBusy ? 'disabled' : ''}>
        🛡️ ${esc(s.stripExifBtn)}
      </button>
      <p class="hint-text">${esc(s.stripResultNote)}</p>
    </section>
  `;
}

function renderVaultTab(): string {
  const s = t();
  return `
    <section class="card">
      <div class="card-title">
        <span>${esc(s.vaultTitle)} (${state.vault.length})</span>
      </div>
      ${!state.isPro ? `<p class="hint-text" style="margin-bottom:10px;">${esc(s.vaultLimitHint)}</p>` : ''}
      ${
        state.vault.length === 0
          ? `<p class="hint-text">${esc(s.vaultEmpty)}</p>`
          : state.vault
              .map((v) => {
                const isZip = v.mimeType === 'application/zip';
                const saved =
                  v.beforeBytes > v.sizeBytes && v.beforeBytes > 0
                    ? `-${Math.round(((v.beforeBytes - v.sizeBytes) / v.beforeBytes) * 100)}%`
                    : '';
                return `
                  <div class="vault-card" data-vault-id="${esc(v.id)}">
                    <div class="vault-row">
                      ${
                        isZip
                          ? `<div class="vault-thumb">📦</div>`
                          : `<img class="vault-thumb" src="${esc(v.dataUrl)}" alt="${esc(v.outputName)}" />`
                      }
                      <div style="flex:1;min-width:0;">
                        <strong style="display:block;font-size:13px;color:#0c4a6e;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${esc(v.outputName)}</strong>
                        <span style="font-size:11px;color:#64748b;">
                          ${esc(v.formatLabel)} · ${esc(formatBytes(v.sizeBytes))} ${saved ? `(${saved})` : ''} · ${esc(v.createdAt)}
                        </span>
                      </div>
                    </div>
                    <div class="btn-row">
                      ${
                        !isZip
                          ? `<button class="btn btn-outline btn-sm btn-vault-photos" data-vault-id="${esc(v.id)}" type="button">${esc(s.savePhotosBtn)}</button>`
                          : ''
                      }
                      <button class="btn btn-primary btn-sm btn-vault-share" data-vault-id="${esc(v.id)}" type="button">${esc(s.shareBtn)}</button>
                      <button class="btn-danger-sm btn-vault-del" data-vault-id="${esc(v.id)}" type="button">${esc(s.deleteBtn)}</button>
                    </div>
                  </div>
                `;
              })
              .join('')
      }
    </section>
  `;
}

function renderPaywallModal(): string {
  if (!showPaywall) return '';
  const s = t();
  return `
    <div id="paywall-backdrop" class="modal-backdrop">
      <div class="sheet-panel">
        <h2>✨ ${esc(s.paywallTitle)}</h2>
        <p class="sub">${esc(s.paywallSub)}</p>
        <ul class="feat-list">
          ${s.paywallFeatures.map((f) => `<li>${esc(f)}</li>`).join('')}
        </ul>
        <button id="btn-buy-pro" class="btn btn-primary" style="width:100%;margin-bottom:8px;" type="button">
          ${esc(s.buyProBtn)} · ${esc(proPriceDisplay)}
        </button>
        <div class="btn-row">
          <button id="btn-restore-pro" class="btn btn-outline" style="flex:1;" type="button">${esc(s.restoreProBtn)}</button>
          <button id="btn-close-paywall" class="btn btn-outline" style="flex:1;" type="button">${esc(s.laterBtn)}</button>
        </div>
      </div>
    </div>
  `;
}

function attachEvents(): void {
  document.querySelector('#btn-lang')?.addEventListener('click', () => {
    const order: AppLang[] = ['en', 'zh-Hans', 'zh-Hant'];
    state.lang = order[(order.indexOf(state.lang) + 1) % order.length];
    persist();
    renderApp();
  });

  document.querySelector('#btn-pro')?.addEventListener('click', () => {
    if (state.isPro) {
      showToast(t().toastProUnlocked);
      return;
    }
    openPaywall();
  });

  document.querySelectorAll<HTMLButtonElement>('[data-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const tab = btn.dataset.tab as TabId;
      state.activeTab = tab;
      persist();
      renderApp();
    });
  });

  document.querySelectorAll<HTMLButtonElement>('[data-photo-id]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const pid = btn.dataset.photoId || '';
      if (!pid || pid === activePhotoId) return;
      activePhotoId = pid;
      syncResizeInputsFromActive();
      convertResult = null;
      if (state.activeTab === 'compress') {
        void runCompressActive();
      } else {
        renderApp();
      }
    });
  });

  document.querySelector('#btn-pick-photos')?.addEventListener('click', () => {
    (document.querySelector('#input-photo-files') as HTMLInputElement | null)?.click();
  });

  document.querySelector('#input-photo-files')?.addEventListener('change', (ev) => {
    const input = ev.target as HTMLInputElement;
    void handlePickedFiles(input.files);
  });

  document.querySelector('#btn-reset-samples')?.addEventListener('click', () => {
    void (async () => {
      photos = await generateSamplePhotos();
      activePhotoId = photos[0]?.id || '';
      syncResizeInputsFromActive();
      convertResult = null;
      await runCompressActive();
    })();
  });

  // Target KB tab
  document.querySelectorAll<HTMLButtonElement>('[data-kb]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const kb = Number(btn.dataset.kb || '200');
      if (kb < 200 && !state.isPro) {
        openPaywall(t().toastCustomKbProHint);
        return;
      }
      state.targetKb = kb;
      persist();
      void runCompressActive();
    });
  });

  const kbSlider = document.querySelector('#range-target-kb') as HTMLInputElement | null;
  kbSlider?.addEventListener('input', () => {
    if (!state.isPro) {
      kbSlider.value = String(state.targetKb);
      openPaywall(t().toastCustomKbProHint);
      return;
    }
    state.targetKb = Number(kbSlider.value);
    const lbl = document.querySelector('#lbl-target-kb');
    if (lbl) lbl.textContent = `${state.targetKb} KB`;
  });
  kbSlider?.addEventListener('change', () => {
    if (!state.isPro) return;
    persist();
    void runCompressActive();
  });

  document.querySelectorAll<HTMLButtonElement>('[data-fmt]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.compressFormat = btn.dataset.fmt === 'webp' ? 'webp' : 'jpeg';
      persist();
      void runCompressActive();
    });
  });

  document.querySelector('#btn-compress-one')?.addEventListener('click', () => {
    void runCompressActive().then(() => showToast(t().toastCompressed));
  });
  document.querySelector('#btn-compress-batch')?.addEventListener('click', () => {
    void runCompressBatch();
  });

  document.querySelector('#btn-cmp-split')?.addEventListener('click', () => {
    state.compareMode = 'split';
    persist();
    renderApp();
  });
  document.querySelector('#btn-cmp-toggle')?.addEventListener('click', () => {
    state.compareMode = 'toggle';
    persist();
    renderApp();
  });
  document.querySelector('#btn-toggle-before-after')?.addEventListener('click', () => {
    showOriginalToggle = !showOriginalToggle;
    renderApp();
  });

  document.querySelector('#btn-export-result')?.addEventListener('click', () => {
    void exportCompressedActive();
  });
  document.querySelector('#btn-export-zip')?.addEventListener('click', () => {
    void exportBatchZip('compress');
  });

  // Convert & Resize tab
  document.querySelectorAll<HTMLButtonElement>('[data-conv-fmt]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const f = btn.dataset.convFmt as OutputFormat;
      state.convertFormat = f === 'png' || f === 'webp' ? f : 'jpeg';
      persist();
      renderApp();
    });
  });

  document.querySelectorAll<HTMLButtonElement>('[data-preset]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.resizePreset = (btn.dataset.preset as ResizePresetId) || 'hd1920';
      syncResizeInputsFromActive();
      persist();
      renderApp();
    });
  });

  const wInput = document.querySelector('#input-width') as HTMLInputElement | null;
  const hInput = document.querySelector('#input-height') as HTMLInputElement | null;
  wInput?.addEventListener('change', () => {
    const val = Math.max(32, Math.min(4096, Number(wInput.value) || 800));
    state.resizePreset = 'custom';
    state.resizeWidth = val;
    const p = getActivePhoto();
    if (state.lockAspect && p && p.width > 0) {
      state.resizeHeight = Math.max(32, Math.round((val * p.height) / p.width));
    }
    persist();
    renderApp();
  });
  hInput?.addEventListener('change', () => {
    const val = Math.max(32, Math.min(4096, Number(hInput.value) || 600));
    state.resizePreset = 'custom';
    state.resizeHeight = val;
    const p = getActivePhoto();
    if (state.lockAspect && p && p.height > 0) {
      state.resizeWidth = Math.max(32, Math.round((val * p.width) / p.height));
    }
    persist();
    renderApp();
  });

  document.querySelector('#chk-lock-aspect')?.addEventListener('change', (ev) => {
    state.lockAspect = Boolean((ev.target as HTMLInputElement).checked);
    persist();
  });

  const qSlider = document.querySelector('#range-conv-quality') as HTMLInputElement | null;
  qSlider?.addEventListener('input', () => {
    state.convertQuality = Number(qSlider.value);
    const lbl = document.querySelector('#lbl-conv-quality');
    if (lbl) lbl.textContent = `${state.convertQuality}%`;
  });
  qSlider?.addEventListener('change', () => persist());

  document.querySelector('#btn-convert-apply')?.addEventListener('click', () => {
    void runConvertActive();
  });
  document.querySelector('#btn-convert-batch-zip')?.addEventListener('click', () => {
    void exportBatchZip('convert');
  });

  // EXIF Privacy tab
  document.querySelector('#btn-strip-exif')?.addEventListener('click', () => {
    void runStripExifActive();
  });

  // Vault tab
  document.querySelectorAll<HTMLButtonElement>('.btn-vault-photos').forEach((btn) => {
    btn.addEventListener('click', () => {
      const v = state.vault.find((x) => x.id === btn.dataset.vaultId);
      if (!v) return;
      void exportImageOrSavePhotos(v.dataUrl, v.outputName).then((saved) =>
        showToast(saved ? t().toastSavedPhotos : t().toastSavedVault)
      );
    });
  });

  document.querySelectorAll<HTMLButtonElement>('.btn-vault-share').forEach((btn) => {
    btn.addEventListener('click', () => {
      const v = state.vault.find((x) => x.id === btn.dataset.vaultId);
      if (!v) return;
      void exportDataUrlFile(v.dataUrl, v.outputName);
    });
  });

  document.querySelectorAll<HTMLButtonElement>('.btn-vault-del').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.vault = state.vault.filter((x) => x.id !== btn.dataset.vaultId);
      persist();
      renderApp();
    });
  });

  // Paywall modal
  document.querySelector('#btn-close-paywall')?.addEventListener('click', () => {
    showPaywall = false;
    renderApp();
  });
  document.querySelector('#paywall-backdrop')?.addEventListener('click', (ev) => {
    if ((ev.target as HTMLElement)?.id === 'paywall-backdrop') {
      showPaywall = false;
      renderApp();
    }
  });
  document.querySelector('#btn-buy-pro')?.addEventListener('click', () => {
    void (async () => {
      const res = await buyPro();
      if (res.status === 'purchased') {
        state.isPro = true;
        showPaywall = false;
        persist();
        renderApp();
        showToast(t().toastProUnlocked);
      } else if (res.error) {
        showToast(res.error);
      }
    })();
  });
  document.querySelector('#btn-restore-pro')?.addEventListener('click', () => {
    void (async () => {
      const res = await restorePro();
      if (res.restored) {
        state.isPro = true;
        showPaywall = false;
        persist();
        renderApp();
        showToast(t().toastProUnlocked);
      } else {
        showToast(res.error || t().toastNoRestore);
      }
    })();
  });
}

function renderApp(): void {
  const root = document.querySelector('#app');
  if (!root) return;
  const s = t();

  let body = '';
  if (state.activeTab === 'compress') body = renderCompressTab();
  else if (state.activeTab === 'convert') body = renderConvertTab();
  else if (state.activeTab === 'exif') body = renderExifTab();
  else body = renderVaultTab();

  root.innerHTML = `
    <div class="app-shell">
      ${renderTopBar()}
      <main class="main-content">${body}</main>
      <nav class="tab-bar">
        <button id="tab-compress" class="tab-btn ${state.activeTab === 'compress' ? 'active' : ''}" data-tab="compress" type="button">
          <span class="tab-icon">🗜️</span><span>${esc(s.tabCompress)}</span>
        </button>
        <button id="tab-convert" class="tab-btn ${state.activeTab === 'convert' ? 'active' : ''}" data-tab="convert" type="button">
          <span class="tab-icon">🔄</span><span>${esc(s.tabConvert)}</span>
        </button>
        <button id="tab-exif" class="tab-btn ${state.activeTab === 'exif' ? 'active' : ''}" data-tab="exif" type="button">
          <span class="tab-icon">🛡️</span><span>${esc(s.tabExif)}</span>
        </button>
        <button id="tab-vault" class="tab-btn ${state.activeTab === 'vault' ? 'active' : ''}" data-tab="vault" type="button">
          <span class="tab-icon">🗂️</span><span>${esc(s.tabVault)}</span>
        </button>
      </nav>
      ${renderPaywallModal()}
      <div id="toast-box" class="toast" ${toastMsg ? '' : 'hidden'}>${esc(toastMsg)}</div>
    </div>
  `;

  attachEvents();
}

async function boot(): Promise<void> {
  state = await loadState();
  photos = await generateSamplePhotos();
  activePhotoId = photos[0]?.id || '';
  syncResizeInputsFromActive();
  const initialRes = photos[0]
    ? await compressToTargetKb(photos[0], state.targetKb, state.compressFormat)
    : null;
  activeResult = initialRes;
  if (initialRes) compressResults = [initialRes];

  if (import.meta.env.VITE_QA_BUILD === '1' && typeof window !== 'undefined') {
    const q = new URLSearchParams(window.location.search);
    const ql = q.get('lang');
    if (ql === 'en' || ql === 'zh-Hans' || ql === 'zh-Hant') state.lang = ql;
    if (q.get('pro') === '1') state.isPro = true;
    const shot = q.get('shot');
    if (shot === 'compress') {
      state.activeTab = 'compress';
      state.targetKb = 150;
      state.isPro = true;
      if (photos[0]) {
        activeResult = await compressToTargetKb(photos[0], 150, 'jpeg');
      }
    } else if (shot === 'batch') {
      state.activeTab = 'compress';
      state.isPro = true;
      state.targetKb = 100;
      if (photos[0]) {
        activeResult = await compressToTargetKb(photos[0], 100, 'jpeg');
      }
    } else if (shot === 'convert') {
      state.activeTab = 'convert';
      state.resizePreset = 'social1080';
      syncResizeInputsFromActive();
    } else if (shot === 'exif') {
      state.activeTab = 'exif';
    } else if (shot === 'pro') {
      state.isPro = false;
      state.activeTab = 'compress';
      showPaywall = true;
    }
  }

  if (isNativeIos()) {
    void StatusBar.setStyle({ style: Style.Light }).catch(() => {});
    const entitled = await checkProEntitlement();
    if (entitled) state.isPro = true;
    listenEntitlementUpdates((isPro) => {
      state.isPro = isPro;
      persist();
      renderApp();
    });
    void CapApp.addListener('appStateChange', ({ isActive }) => {
      if (isActive) {
        void checkProEntitlement().then((ok) => {
          if (ok && !state.isPro) {
            state.isPro = true;
            persist();
            renderApp();
          }
        });
      }
    }).catch(() => {});
  }

  const prod = await fetchProProduct();
  if (prod.displayPrice) proPriceDisplay = prod.displayPrice;

  renderApp();
}

void boot();
