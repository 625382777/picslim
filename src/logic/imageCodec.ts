import type { ExifMetadata, OutputFormat, PhotoItem, ProcessedResult } from '../types.ts';
import { emptyExifMetadata, injectSyntheticExif, parseJpegExif } from './exifCodec.ts';

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function dataUrlToBytes(dataUrl: string): Uint8Array {
  const comma = dataUrl.indexOf(',');
  const b64 = comma >= 0 ? dataUrl.slice(comma + 1) : dataUrl;
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}

export function bytesToDataUrl(bytes: Uint8Array, mime: string): string {
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return `data:${mime};base64,${btoa(bin)}`;
}

export function mimeForFormat(fmt: OutputFormat): string {
  if (fmt === 'png') return 'image/png';
  if (fmt === 'webp') return 'image/webp';
  return 'image/jpeg';
}

export function extForFormat(fmt: OutputFormat): string {
  if (fmt === 'png') return 'png';
  if (fmt === 'webp') return 'webp';
  return 'jpg';
}

export function replaceExt(name: string, newExt: string, suffix = ''): string {
  const base = name.replace(/\.[^/.]+$/, '');
  return `${base}${suffix}.${newExt}`;
}

export function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Failed to decode image'));
    img.src = src;
  });
}

function encodeCanvasSync(
  source: HTMLImageElement | HTMLCanvasElement,
  width: number,
  height: number,
  mime: string,
  quality: number
): { dataUrl: string; bytes: number; actualMime: string } {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D canvas context unavailable');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  if (mime === 'image/jpeg') {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  let dataUrl = canvas.toDataURL(mime, quality);
  let actualMime = mime;
  if (mime === 'image/webp' && !dataUrl.startsWith('data:image/webp')) {
    actualMime = 'image/jpeg';
    dataUrl = canvas.toDataURL('image/jpeg', quality);
  }
  const bytes = dataUrlToBytes(dataUrl).length;
  return { dataUrl, bytes, actualMime };
}

export async function compressToTargetKb(
  photo: PhotoItem,
  targetKb: number,
  format: 'jpeg' | 'webp'
): Promise<ProcessedResult> {
  const img = await loadImageElement(photo.dataUrl);
  const targetBytes = Math.max(8 * 1024, Math.round(targetKb * 1024));
  const mime = mimeForFormat(format);

  let bestUrl = '';
  let bestBytes = Number.MAX_SAFE_INTEGER;
  let bestQ = 0.85;
  let bestScale = 1.0;
  let actualFormat: OutputFormat = format;

  // Phase 1: Binary search quality at full 1.0x resolution
  let lo = 0.24;
  let hi = 0.94;
  for (let i = 0; i < 7; i++) {
    const mid = (lo + hi) / 2;
    const enc = encodeCanvasSync(img, photo.width, photo.height, mime, mid);
    if (enc.actualMime === 'image/jpeg') actualFormat = 'jpeg';
    if (enc.bytes <= targetBytes) {
      bestUrl = enc.dataUrl;
      bestBytes = enc.bytes;
      bestQ = mid;
      bestScale = 1.0;
      lo = mid + 0.015;
    } else {
      hi = mid - 0.015;
    }
  }

  // Phase 2: If full-res at q=0.24 still exceeds target, binary search smart scale + quality
  if (!bestUrl) {
    let sLo = 0.22;
    let sHi = 0.95;
    let foundScale = 0;
    for (let i = 0; i < 6; i++) {
      const sMid = (sLo + sHi) / 2;
      const w = Math.max(64, Math.round(photo.width * sMid));
      const h = Math.max(64, Math.round(photo.height * sMid));
      const enc = encodeCanvasSync(img, w, h, mime, 0.74);
      if (enc.bytes <= targetBytes) {
        foundScale = sMid;
        bestUrl = enc.dataUrl;
        bestBytes = enc.bytes;
        bestQ = 0.74;
        bestScale = sMid;
        sLo = sMid + 0.02;
      } else {
        sHi = sMid - 0.02;
      }
    }

    if (foundScale > 0) {
      const w = Math.max(64, Math.round(photo.width * foundScale));
      const h = Math.max(64, Math.round(photo.height * foundScale));
      let qLo = 0.65;
      let qHi = 0.92;
      for (let i = 0; i < 4; i++) {
        const qMid = (qLo + qHi) / 2;
        const enc = encodeCanvasSync(img, w, h, mime, qMid);
        if (enc.bytes <= targetBytes) {
          bestUrl = enc.dataUrl;
          bestBytes = enc.bytes;
          bestQ = qMid;
          qLo = qMid + 0.02;
        } else {
          qHi = qMid - 0.02;
        }
      }
    } else {
      // Extreme small target fallback
      const w = Math.max(64, Math.round(photo.width * 0.22));
      const h = Math.max(64, Math.round(photo.height * 0.22));
      const enc = encodeCanvasSync(img, w, h, mime, 0.22);
      bestUrl = enc.dataUrl;
      bestBytes = enc.bytes;
      bestQ = 0.22;
      bestScale = 0.22;
    }
  }

  const outW = Math.max(64, Math.round(photo.width * bestScale));
  const outH = Math.max(64, Math.round(photo.height * bestScale));
  return {
    photoId: photo.id,
    sourceName: photo.name,
    outputName: replaceExt(photo.name, extForFormat(actualFormat), `_${Math.round(targetKb)}KB`),
    format: actualFormat,
    beforeBytes: photo.originalBytes,
    afterBytes: bestBytes,
    beforeWidth: photo.width,
    beforeHeight: photo.height,
    afterWidth: outW,
    afterHeight: outH,
    qualityUsed: Math.round(bestQ * 100),
    scaleUsed: Math.round(bestScale * 100),
    dataUrl: bestUrl,
    hitTargetKb: bestBytes <= targetBytes,
    exifStripped: true
  };
}

export async function convertAndResizePhoto(
  photo: PhotoItem,
  options: { format: OutputFormat; width: number; height: number; quality: number }
): Promise<ProcessedResult> {
  const img = await loadImageElement(photo.dataUrl);
  const w = Math.max(32, Math.min(4096, Math.round(options.width)));
  const h = Math.max(32, Math.min(4096, Math.round(options.height)));
  const q = Math.max(0.1, Math.min(1.0, options.quality / 100));
  const enc = encodeCanvasSync(img, w, h, mimeForFormat(options.format), q);
  const outFmt: OutputFormat = enc.actualMime === 'image/png' ? 'png' : enc.actualMime === 'image/webp' ? 'webp' : 'jpeg';
  return {
    photoId: photo.id,
    sourceName: photo.name,
    outputName: replaceExt(photo.name, extForFormat(outFmt), `_${w}x${h}`),
    format: outFmt,
    beforeBytes: photo.originalBytes,
    afterBytes: enc.bytes,
    beforeWidth: photo.width,
    beforeHeight: photo.height,
    afterWidth: w,
    afterHeight: h,
    qualityUsed: options.quality,
    scaleUsed: Math.round((w / Math.max(1, photo.width)) * 100),
    dataUrl: enc.dataUrl,
    exifStripped: true
  };
}

export async function stripExifFromPhoto(photo: PhotoItem): Promise<{ result: ProcessedResult; verifiedExif: ExifMetadata }> {
  const img = await loadImageElement(photo.dataUrl);
  const enc = encodeCanvasSync(img, photo.width, photo.height, 'image/jpeg', 0.94);
  const cleanBytes = dataUrlToBytes(enc.dataUrl);
  const verifiedExif = parseJpegExif(cleanBytes);
  return {
    result: {
      photoId: photo.id,
      sourceName: photo.name,
      outputName: replaceExt(photo.name, 'jpg', '_Clean'),
      format: 'jpeg',
      beforeBytes: photo.originalBytes,
      afterBytes: cleanBytes.length,
      beforeWidth: photo.width,
      beforeHeight: photo.height,
      afterWidth: photo.width,
      afterHeight: photo.height,
      qualityUsed: 94,
      scaleUsed: 100,
      dataUrl: enc.dataUrl,
      exifStripped: !verifiedExif.hasExif && !verifiedExif.hasGps
    },
    verifiedExif
  };
}

function drawSampleScene(sceneIndex: number, w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  if (!ctx) return c;

  if (sceneIndex === 0) {
    // Golden Gate Sunset Bay Bridge
    const sky = ctx.createLinearGradient(0, 0, 0, h * 0.62);
    sky.addColorStop(0, '#0c4a6e');
    sky.addColorStop(0.45, '#0284c7');
    sky.addColorStop(0.82, '#fb923c');
    sky.addColorStop(1, '#fde047');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h);

    // Sun glow
    const sun = ctx.createRadialGradient(w * 0.68, h * 0.44, 14, w * 0.68, h * 0.44, w * 0.28);
    sun.addColorStop(0, 'rgba(255,251,235,0.98)');
    sun.addColorStop(0.3, 'rgba(253,224,71,0.55)');
    sun.addColorStop(1, 'rgba(251,146,60,0)');
    ctx.fillStyle = sun;
    ctx.fillRect(0, 0, w, h);

    // Distant coastal hills
    ctx.fillStyle = '#1e293b';
    ctx.beginPath();
    ctx.moveTo(0, h * 0.56);
    ctx.quadraticCurveTo(w * 0.22, h * 0.44, w * 0.48, h * 0.56);
    ctx.lineTo(w, h * 0.58);
    ctx.lineTo(w, h * 0.64);
    ctx.lineTo(0, h * 0.64);
    ctx.closePath();
    ctx.fill();

    // Ocean water
    const sea = ctx.createLinearGradient(0, h * 0.6, 0, h);
    sea.addColorStop(0, '#0f172a');
    sea.addColorStop(0.5, '#0369a1');
    sea.addColorStop(1, '#082f49');
    ctx.fillStyle = sea;
    ctx.fillRect(0, h * 0.6, w, h * 0.4);

    // Shimmering water highlights
    for (let y = Math.floor(h * 0.62); y < h; y += 16) {
      const alpha = 0.08 + ((y % 48) / 48) * 0.14;
      ctx.fillStyle = `rgba(253, 224, 71, ${alpha})`;
      const span = 180 + ((y * 7) % 240);
      ctx.fillRect(w * 0.68 - span * 0.5, y, span, 4);
    }

    // Bridge towers & suspension cables
    ctx.fillStyle = '#c2410c';
    ctx.fillRect(w * 0.28, h * 0.26, 28, h * 0.36);
    ctx.fillRect(w * 0.72, h * 0.32, 22, h * 0.3);
    ctx.fillRect(0, h * 0.52, w, 16);
    ctx.strokeStyle = '#ea580c';
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(0, h * 0.48);
    ctx.quadraticCurveTo(w * 0.15, h * 0.52, w * 0.294, h * 0.26);
    ctx.quadraticCurveTo(w * 0.5, h * 0.53, w * 0.731, h * 0.32);
    ctx.quadraticCurveTo(w * 0.87, h * 0.52, w, h * 0.5);
    ctx.stroke();
  } else if (sceneIndex === 1) {
    // Kyoto Bamboo Morning
    const bg = ctx.createLinearGradient(0, 0, w, h);
    bg.addColorStop(0, '#064e3b');
    bg.addColorStop(0.5, '#047857');
    bg.addColorStop(1, '#14532d');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Sunbeams
    const beam = ctx.createRadialGradient(w * 0.3, h * 0.15, 20, w * 0.3, h * 0.15, w * 0.75);
    beam.addColorStop(0, 'rgba(236,253,245,0.45)');
    beam.addColorStop(1, 'rgba(16,185,129,0)');
    ctx.fillStyle = beam;
    ctx.fillRect(0, 0, w, h);

    for (let i = 0; i < 24; i++) {
      const x = (i / 23) * w + ((i % 3) - 1) * 18;
      const bw = 20 + (i % 5) * 9;
      const grad = ctx.createLinearGradient(x, 0, x + bw, 0);
      grad.addColorStop(0, '#065f46');
      grad.addColorStop(0.45, '#34d399');
      grad.addColorStop(1, '#022c22');
      ctx.fillStyle = grad;
      ctx.fillRect(x, 0, bw, h);
      ctx.fillStyle = 'rgba(2, 44, 34, 0.55)';
      for (let y = (i * 53) % 160; y < h; y += 160) {
        ctx.fillRect(x - 2, y, bw + 4, 6);
      }
    }
  } else {
    // Studio Product Watch Macro
    const bg = ctx.createRadialGradient(w * 0.5, h * 0.48, 80, w * 0.5, h * 0.5, w * 0.72);
    bg.addColorStop(0, '#1e3a8a');
    bg.addColorStop(0.55, '#0f172a');
    bg.addColorStop(1, '#020617');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    const cx = w * 0.5;
    const cy = h * 0.5;
    const r = Math.min(w, h) * 0.3;

    // Strap
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(cx - r * 0.42, 0, r * 0.84, h);

    // Bezel
    const bezel = ctx.createLinearGradient(cx - r, cy - r, cx + r, cy + r);
    bezel.addColorStop(0, '#e2e8f0');
    bezel.addColorStop(0.5, '#64748b');
    bezel.addColorStop(1, '#cbd5e1');
    ctx.fillStyle = bezel;
    ctx.beginPath();
    ctx.arc(cx, cy, r * 1.08, 0, Math.PI * 2);
    ctx.fill();

    // Dial
    const dial = ctx.createRadialGradient(cx - 30, cy - 30, 10, cx, cy, r * 0.94);
    dial.addColorStop(0, '#0284c7');
    dial.addColorStop(1, '#0c4a6e');
    ctx.fillStyle = dial;
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.94, 0, Math.PI * 2);
    ctx.fill();

    // Hour markers & hands
    ctx.strokeStyle = '#f8fafc';
    for (let m = 0; m < 12; m++) {
      const ang = (m / 12) * Math.PI * 2;
      ctx.lineWidth = m % 3 === 0 ? 8 : 4;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(ang) * r * 0.72, cy + Math.sin(ang) * r * 0.72);
      ctx.lineTo(cx + Math.cos(ang) * r * 0.86, cy + Math.sin(ang) * r * 0.86);
      ctx.stroke();
    }
    ctx.lineCap = 'round';
    ctx.lineWidth = 12;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx - r * 0.42, cy - r * 0.25);
    ctx.stroke();
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + r * 0.56, cy - r * 0.42);
    ctx.stroke();
  }

  // Add subtle high-frequency photographic texture so JPEG binary search has realistic byte range
  const step = 12;
  for (let y = 0; y < h; y += step) {
    for (let x = 0; x < w; x += step) {
      const v = ((x * 37 + y * 17 + sceneIndex * 53) % 29) - 14;
      ctx.fillStyle = v > 0 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.035)';
      ctx.fillRect(x, y, 6, 6);
    }
  }
  return c;
}

export async function generateSamplePhotos(): Promise<PhotoItem[]> {
  const specs = [
    {
      id: 'sample_1',
      name: 'Golden_Gate_Sunset.jpg',
      w: 1800,
      h: 1350,
      exif: {
        make: 'Apple',
        model: 'iPhone 16 Pro',
        lens: 'Main Camera 24mm f/1.78',
        dateTime: '2026:12:24 17:18:42',
        lat: 37.8199,
        latRef: 'N' as const,
        lon: 122.4783,
        lonRef: 'W' as const,
        iso: 100
      }
    },
    {
      id: 'sample_2',
      name: 'Kyoto_Bamboo_Morning.jpg',
      w: 1600,
      h: 1200,
      exif: {
        make: 'Fujifilm',
        model: 'X-T5',
        lens: 'XF 23mm F1.4 R LM WR',
        dateTime: '2026:12:20 08:45:11',
        lat: 35.0168,
        latRef: 'N' as const,
        lon: 135.6713,
        lonRef: 'E' as const,
        iso: 200
      }
    },
    {
      id: 'sample_3',
      name: 'Studio_Product_Watch.jpg',
      w: 1600,
      h: 1200,
      exif: {
        make: 'Sony',
        model: 'ILCE-7M4',
        lens: 'FE 90mm F2.8 Macro G',
        dateTime: '2026:12:18 14:05:33',
        lat: 34.0522,
        latRef: 'N' as const,
        lon: 118.2437,
        lonRef: 'W' as const,
        iso: 125
      }
    }
  ];

  const items: PhotoItem[] = [];
  for (let i = 0; i < specs.length; i++) {
    const sp = specs[i];
    const canvas = drawSampleScene(i, sp.w, sp.h);
    const rawUrl = canvas.toDataURL('image/jpeg', 0.94);
    const rawBytes = dataUrlToBytes(rawUrl);
    const withExif = injectSyntheticExif(rawBytes, sp.exif);
    const finalUrl = bytesToDataUrl(withExif, 'image/jpeg');
    const parsed = parseJpegExif(withExif);
    items.push({
      id: sp.id,
      name: sp.name,
      originalFormat: 'JPG',
      originalBytes: withExif.length,
      width: sp.w,
      height: sp.h,
      dataUrl: finalUrl,
      exif: parsed.hasExif ? parsed : emptyExifMetadata(),
      isSample: true
    });
  }
  return items;
}
