import type { ExifMetadata } from '../types.ts';

export function emptyExifMetadata(colorSpace = 'sRGB'): ExifMetadata {
  return {
    hasExif: false,
    hasGps: false,
    camera: '',
    lens: '',
    dateTime: '',
    gpsSummary: '',
    colorSpace,
    exposure: '',
    tagCount: 0
  };
}

function readU16(bytes: Uint8Array, off: number, le: boolean): number {
  return le ? bytes[off] | (bytes[off + 1] << 8) : (bytes[off] << 8) | bytes[off + 1];
}

function readU32(bytes: Uint8Array, off: number, le: boolean): number {
  if (le) {
    return (
      (bytes[off] |
        (bytes[off + 1] << 8) |
        (bytes[off + 2] << 16) |
        (bytes[off + 3] << 24)) >>>
      0
    );
  }
  return (
    ((bytes[off] << 24) |
      (bytes[off + 1] << 16) |
      (bytes[off + 2] << 8) |
      bytes[off + 3]) >>>
    0
  );
}

function readAscii(bytes: Uint8Array, start: number, count: number): string {
  if (start < 0 || start + count > bytes.length) return '';
  let out = '';
  for (let i = 0; i < count; i++) {
    const ch = bytes[start + i];
    if (ch === 0) break;
    if (ch >= 32 && ch <= 126) out += String.fromCharCode(ch);
  }
  return out.trim();
}

function readRational(bytes: Uint8Array, off: number, le: boolean): number {
  if (off < 0 || off + 8 > bytes.length) return 0;
  const num = readU32(bytes, off, le);
  const den = readU32(bytes, off + 4, le);
  return den === 0 ? 0 : num / den;
}

function readIfdString(
  tiff: Uint8Array,
  type: number,
  count: number,
  valOff: number,
  entryOffset: number
): string {
  if (type !== 2 || count === 0) return '';
  const srcOff = count <= 4 ? entryOffset + 8 : valOff;
  return readAscii(tiff, srcOff, count);
}

export function parseJpegExif(bytes: Uint8Array): ExifMetadata {
  const meta = emptyExifMetadata('sRGB');
  if (bytes.length < 12 || bytes[0] !== 0xff || bytes[1] !== 0xd8) {
    return meta;
  }

  let pos = 2;
  while (pos + 4 <= bytes.length) {
    if (bytes[pos] !== 0xff) break;
    const marker = bytes[pos + 1];
    if (marker === 0xda || marker === 0xd9) break; // SOS / EOI
    if (marker === 0x00 || (marker >= 0xd0 && marker <= 0xd7)) {
      pos += 2;
      continue;
    }
    const segLen = (bytes[pos + 2] << 8) | bytes[pos + 3];
    if (segLen < 2 || pos + 2 + segLen > bytes.length) break;

    if (
      marker === 0xe1 &&
      segLen > 14 &&
      bytes[pos + 4] === 0x45 &&
      bytes[pos + 5] === 0x78 &&
      bytes[pos + 6] === 0x69 &&
      bytes[pos + 7] === 0x66 &&
      bytes[pos + 8] === 0x00 &&
      bytes[pos + 9] === 0x00
    ) {
      const tiff = bytes.subarray(pos + 10, pos + 2 + segLen);
      if (tiff.length < 8) break;
      const le = tiff[0] === 0x49 && tiff[1] === 0x49;
      const be = tiff[0] === 0x4d && tiff[1] === 0x4d;
      if (!le && !be) break;
      if (readU16(tiff, 2, le) !== 42) break;
      const ifd0Off = readU32(tiff, 4, le);

      let make = '';
      let model = '';
      let exifPtr = 0;
      let gpsPtr = 0;

      const parseIfd = (
        ifdOff: number,
        onEntry: (tag: number, type: number, count: number, valOff: number, entryOff: number) => void
      ) => {
        if (ifdOff <= 0 || ifdOff + 2 > tiff.length) return;
        const n = readU16(tiff, ifdOff, le);
        for (let i = 0; i < n; i++) {
          const eOff = ifdOff + 2 + i * 12;
          if (eOff + 12 > tiff.length) break;
          meta.tagCount += 1;
          const tag = readU16(tiff, eOff, le);
          const type = readU16(tiff, eOff + 2, le);
          const count = readU32(tiff, eOff + 4, le);
          const valOff = readU32(tiff, eOff + 8, le);
          onEntry(tag, type, count, valOff, eOff);
        }
      };

      parseIfd(ifd0Off, (tag, type, count, valOff, eOff) => {
        if (tag === 0x010f) make = readIfdString(tiff, type, count, valOff, eOff);
        else if (tag === 0x0110) model = readIfdString(tiff, type, count, valOff, eOff);
        else if (tag === 0x0132 && !meta.dateTime) {
          meta.dateTime = readIfdString(tiff, type, count, valOff, eOff);
        } else if (tag === 0x8769) exifPtr = valOff;
        else if (tag === 0x8825) gpsPtr = valOff;
      });

      meta.camera = [make, model].filter(Boolean).join(' ').trim();

      if (exifPtr > 0) {
        let fNum = 0;
        let expTime = 0;
        let iso = 0;
        parseIfd(exifPtr, (tag, type, count, valOff, eOff) => {
          if (tag === 0x9003) {
            const dt = readIfdString(tiff, type, count, valOff, eOff);
            if (dt) meta.dateTime = dt;
          } else if (tag === 0xa434) {
            meta.lens = readIfdString(tiff, type, count, valOff, eOff);
          } else if (tag === 0x829a && type === 5) {
            expTime = readRational(tiff, valOff, le);
          } else if (tag === 0x829d && type === 5) {
            fNum = readRational(tiff, valOff, le);
          } else if (tag === 0x8827 && type === 3) {
            iso = readU16(tiff, eOff + 8, le);
          }
        });
        const expParts: string[] = [];
        if (fNum > 0) expParts.push(`f/${fNum.toFixed(1)}`);
        if (expTime > 0) {
          expParts.push(expTime < 1 ? `1/${Math.round(1 / expTime)}s` : `${expTime.toFixed(1)}s`);
        }
        if (iso > 0) expParts.push(`ISO ${iso}`);
        meta.exposure = expParts.join(' · ');
      }

      if (gpsPtr > 0) {
        let latRef = 'N';
        let lonRef = 'E';
        let latDeg = NaN;
        let lonDeg = NaN;
        parseIfd(gpsPtr, (tag, type, count, valOff, eOff) => {
          if (tag === 0x0001) {
            const s = readIfdString(tiff, type, count, valOff, eOff);
            if (s) latRef = s[0];
          } else if (tag === 0x0003) {
            const s = readIfdString(tiff, type, count, valOff, eOff);
            if (s) lonRef = s[0];
          } else if (tag === 0x0002 && type === 5 && count >= 3) {
            const d = readRational(tiff, valOff, le);
            const m = readRational(tiff, valOff + 8, le);
            const s = readRational(tiff, valOff + 16, le);
            latDeg = d + m / 60 + s / 3600;
          } else if (tag === 0x0004 && type === 5 && count >= 3) {
            const d = readRational(tiff, valOff, le);
            const m = readRational(tiff, valOff + 8, le);
            const s = readRational(tiff, valOff + 16, le);
            lonDeg = d + m / 60 + s / 3600;
          }
        });
        meta.hasGps = true;
        if (Number.isFinite(latDeg) && Number.isFinite(lonDeg)) {
          meta.gpsSummary = `${latDeg.toFixed(4)}° ${latRef}, ${lonDeg.toFixed(4)}° ${lonRef}`;
        } else {
          meta.gpsSummary = 'GPS Coordinates Embedded';
        }
      }

      meta.hasExif = meta.tagCount > 0 || Boolean(meta.camera) || Boolean(meta.dateTime) || meta.hasGps;
      break;
    }

    pos += 2 + segLen;
  }

  return meta;
}

export interface SyntheticExifInput {
  make: string;
  model: string;
  lens: string;
  dateTime: string;
  lat: number;
  latRef: 'N' | 'S';
  lon: number;
  lonRef: 'E' | 'W';
  iso: number;
}

export function injectSyntheticExif(jpegBytes: Uint8Array, info: SyntheticExifInput): Uint8Array {
  if (jpegBytes.length < 4 || jpegBytes[0] !== 0xff || jpegBytes[1] !== 0xd8) {
    return jpegBytes;
  }

  const te = new TextEncoder();
  const dataChunks: Uint8Array[] = [];
  let dataCursor = 0;

  const pushBytes = (arr: Uint8Array): number => {
    const start = dataCursor;
    dataChunks.push(arr);
    dataCursor += arr.length;
    return start;
  };

  const pushAscii = (str: string): { offset: number; count: number } => {
    const raw = te.encode(str + '\0');
    const offset = pushBytes(raw);
    return { offset, count: raw.length };
  };

  const pushDms = (degAbs: number): number => {
    const d = Math.floor(degAbs);
    const remMin = (degAbs - d) * 60;
    const m = Math.floor(remMin);
    const sScaled = Math.round((remMin - m) * 60 * 100);
    const buf = new Uint8Array(24);
    const dv = new DataView(buf.buffer);
    dv.setUint32(0, d, true);
    dv.setUint32(4, 1, true);
    dv.setUint32(8, m, true);
    dv.setUint32(12, 1, true);
    dv.setUint32(16, sScaled, true);
    dv.setUint32(20, 100, true);
    return pushBytes(buf);
  };

  const pushRational = (num: number, den: number): number => {
    const buf = new Uint8Array(8);
    const dv = new DataView(buf.buffer);
    dv.setUint32(0, num, true);
    dv.setUint32(4, den, true);
    return pushBytes(buf);
  };

  // TIFF layout:
  // 0..7: Header (II, 42, 8)
  // IFD0: 4 entries => 2 + 4*12 + 4 = 54 bytes (at 8..61)
  // ExifIFD: 5 entries => 2 + 5*12 + 4 = 66 bytes (at 62..127)
  // GPSIFD: 4 entries => 2 + 4*12 + 4 = 54 bytes (at 128..181)
  const IFD0_OFF = 8;
  const EXIF_OFF = 62;
  const GPS_OFF = 128;
  const DATA_BASE = 182;

  const makeStr = pushAscii(info.make);
  const modelStr = pushAscii(info.model);
  const dtStr = pushAscii(info.dateTime);
  const lensStr = pushAscii(info.lens);
  const expRat = pushRational(1, 250);
  const fRat = pushRational(18, 10);
  const latDms = pushDms(Math.abs(info.lat));
  const lonDms = pushDms(Math.abs(info.lon));

  const tiff = new Uint8Array(DATA_BASE + dataCursor);
  const tv = new DataView(tiff.buffer);
  // Header
  tiff[0] = 0x49;
  tiff[1] = 0x49;
  tv.setUint16(2, 42, true);
  tv.setUint32(4, IFD0_OFF, true);

  const writeEntry = (
    base: number,
    idx: number,
    tag: number,
    type: number,
    count: number,
    val: number
  ) => {
    const o = base + 2 + idx * 12;
    tv.setUint16(o, tag, true);
    tv.setUint16(o + 2, type, true);
    tv.setUint32(o + 4, count, true);
    tv.setUint32(o + 8, val, true);
  };

  // IFD0
  tv.setUint16(IFD0_OFF, 4, true);
  writeEntry(IFD0_OFF, 0, 0x010f, 2, makeStr.count, DATA_BASE + makeStr.offset);
  writeEntry(IFD0_OFF, 1, 0x0110, 2, modelStr.count, DATA_BASE + modelStr.offset);
  writeEntry(IFD0_OFF, 2, 0x8769, 4, 1, EXIF_OFF);
  writeEntry(IFD0_OFF, 3, 0x8825, 4, 1, GPS_OFF);
  tv.setUint32(IFD0_OFF + 2 + 4 * 12, 0, true);

  // ExifIFD
  tv.setUint16(EXIF_OFF, 5, true);
  writeEntry(EXIF_OFF, 0, 0x829a, 5, 1, DATA_BASE + expRat);
  writeEntry(EXIF_OFF, 1, 0x829d, 5, 1, DATA_BASE + fRat);
  writeEntry(EXIF_OFF, 2, 0x8827, 3, 1, info.iso);
  writeEntry(EXIF_OFF, 3, 0x9003, 2, dtStr.count, DATA_BASE + dtStr.offset);
  writeEntry(EXIF_OFF, 4, 0xa434, 2, lensStr.count, DATA_BASE + lensStr.offset);
  tv.setUint32(EXIF_OFF + 2 + 5 * 12, 0, true);

  let writePos = DATA_BASE;
  for (const ch of dataChunks) {
    tiff.set(ch, writePos);
    writePos += ch.length;
  }

  // GPSIFD
  tv.setUint16(GPS_OFF, 4, true);
  const latCode = info.latRef.charCodeAt(0);
  const lonCode = info.lonRef.charCodeAt(0);
  writeEntry(GPS_OFF, 0, 0x0001, 2, 2, latCode);
  writeEntry(GPS_OFF, 1, 0x0002, 5, 3, DATA_BASE + latDms);
  writeEntry(GPS_OFF, 2, 0x0003, 2, 2, lonCode);
  writeEntry(GPS_OFF, 3, 0x0004, 5, 3, DATA_BASE + lonDms);
  tv.setUint32(GPS_OFF + 2 + 4 * 12, 0, true);

  const app1PayloadLen = 6 + tiff.length;
  const app1SegLen = 2 + app1PayloadLen;
  const out = new Uint8Array(2 + 2 + app1SegLen + (jpegBytes.length - 2));
  out[0] = 0xff;
  out[1] = 0xd8;
  out[2] = 0xff;
  out[3] = 0xe1;
  out[4] = (app1SegLen >> 8) & 0xff;
  out[5] = app1SegLen & 0xff;
  out[6] = 0x45; // E
  out[7] = 0x78; // x
  out[8] = 0x69; // i
  out[9] = 0x66; // f
  out[10] = 0x00;
  out[11] = 0x00;
  out.set(tiff, 12);
  out.set(jpegBytes.subarray(2), 12 + tiff.length);
  return out;
}
