import { registerPlugin } from '@capacitor/core';
import { isNativeIos } from './iap.ts';

export interface NativeDecodedImage {
  dataUrl: string;
  width: number;
  height: number;
  originalWidth: number;
  originalHeight: number;
  format: string;
  colorSpace: string;
  hasExif: boolean;
  hasGps: boolean;
  camera: string;
  lens: string;
  dateTime: string;
  gpsSummary: string;
  tagCount: number;
}

interface PicSlimNativePlugin {
  inspectAndDecodeImage(options: {
    imageBase64: string;
    maxDimension?: number;
  }): Promise<NativeDecodedImage>;
  shareFile(options: { fileBase64: string; fileName: string }): Promise<{
    shared: boolean;
    error?: string;
  }>;
  saveImageToPhotos(options: { imageBase64: string }): Promise<{
    saved: boolean;
    error?: string;
  }>;
}

const PicSlim = registerPlugin<PicSlimNativePlugin>('PicSlim');

export async function decodeNativeImageIfAvailable(
  dataUrlOrBase64: string,
  maxDimension = 3200
): Promise<NativeDecodedImage | null> {
  if (!isNativeIos()) return null;
  try {
    return await PicSlim.inspectAndDecodeImage({ imageBase64: dataUrlOrBase64, maxDimension });
  } catch {
    return null;
  }
}

export async function exportDataUrlFile(dataUrl: string, fileName: string): Promise<void> {
  if (isNativeIos()) {
    try {
      const res = await PicSlim.shareFile({ fileBase64: dataUrl, fileName });
      if (res.shared) return;
    } catch {
      // Fall through to browser download
    }
  }
  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

export async function exportImageOrSavePhotos(dataUrl: string, fileName: string): Promise<boolean> {
  if (isNativeIos()) {
    try {
      const saved = await PicSlim.saveImageToPhotos({ imageBase64: dataUrl });
      if (saved.saved) return true;
    } catch {
      // Fall through to Share Sheet / download
    }
  }
  await exportDataUrlFile(dataUrl, fileName);
  return false;
}
