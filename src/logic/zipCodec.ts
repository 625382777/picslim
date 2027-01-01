export interface ZipInputEntry {
  name: string;
  data: Uint8Array;
}

const CRC_TABLE = (() => {
  const tbl = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    tbl[i] = c >>> 0;
  }
  return tbl;
})();

export function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

async function runStreamCodec(
  data: Uint8Array,
  mode: 'compress' | 'decompress',
  format: 'deflate-raw' | 'deflate'
): Promise<Uint8Array> {
  const StreamCtor = mode === 'compress' ? CompressionStream : DecompressionStream;
  const stream = new StreamCtor(format);
  const writer = stream.writable.getWriter();
  const safeCopy = new Uint8Array(data.length);
  safeCopy.set(data);
  const writePromise = writer.write(safeCopy).then(() => writer.close());
  const reader = stream.readable.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    if (value) {
      chunks.push(value);
      total += value.length;
    }
  }
  await writePromise;
  const out = new Uint8Array(total);
  let pos = 0;
  for (const ch of chunks) {
    out.set(ch, pos);
    pos += ch.length;
  }
  return out;
}

export async function deflateRawBytes(data: Uint8Array): Promise<Uint8Array> {
  return runStreamCodec(data, 'compress', 'deflate-raw');
}

function writeU16(view: DataView, offset: number, val: number): void {
  view.setUint16(offset, val & 0xffff, true);
}

function writeU32(view: DataView, offset: number, val: number): void {
  view.setUint32(offset, val >>> 0, true);
}

export async function createZipBytes(entries: ZipInputEntry[]): Promise<Uint8Array> {
  const te = new TextEncoder();
  const localRecords: Uint8Array[] = [];
  const centralRecords: Uint8Array[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBytes = te.encode(entry.name);
    const raw = entry.data;
    const rawCrc = crc32(raw);

    let method = 0;
    let payload = raw;
    if (raw.length > 0) {
      try {
        const deflated = await deflateRawBytes(raw);
        if (deflated.length < raw.length) {
          method = 8;
          payload = deflated;
        }
      } catch {
        method = 0;
        payload = raw;
      }
    }

    const local = new Uint8Array(30 + nameBytes.length + payload.length);
    const lv = new DataView(local.buffer);
    writeU32(lv, 0, 0x04034b50);
    writeU16(lv, 4, 20);
    writeU16(lv, 6, 0x0800);
    writeU16(lv, 8, method);
    writeU16(lv, 10, 0);
    writeU16(lv, 12, 0x5421);
    writeU32(lv, 14, rawCrc);
    writeU32(lv, 18, payload.length);
    writeU32(lv, 22, raw.length);
    writeU16(lv, 26, nameBytes.length);
    writeU16(lv, 28, 0);
    local.set(nameBytes, 30);
    local.set(payload, 30 + nameBytes.length);

    const central = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(central.buffer);
    writeU32(cv, 0, 0x02014b50);
    writeU16(cv, 4, 20);
    writeU16(cv, 6, 20);
    writeU16(cv, 8, 0x0800);
    writeU16(cv, 10, method);
    writeU16(cv, 12, 0);
    writeU16(cv, 14, 0x5421);
    writeU32(cv, 16, rawCrc);
    writeU32(cv, 20, payload.length);
    writeU32(cv, 24, raw.length);
    writeU16(cv, 28, nameBytes.length);
    writeU16(cv, 30, 0);
    writeU16(cv, 32, 0);
    writeU16(cv, 34, 0);
    writeU16(cv, 36, 0);
    writeU32(cv, 38, 0);
    writeU32(cv, 42, offset);
    central.set(nameBytes, 46);

    localRecords.push(local);
    centralRecords.push(central);
    offset += local.length;
  }

  let cdSize = 0;
  for (const c of centralRecords) cdSize += c.length;

  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  writeU32(ev, 0, 0x06054b50);
  writeU16(ev, 4, 0);
  writeU16(ev, 6, 0);
  writeU16(ev, 8, entries.length);
  writeU16(ev, 10, entries.length);
  writeU32(ev, 12, cdSize);
  writeU32(ev, 16, offset);
  writeU16(ev, 20, 0);

  const out = new Uint8Array(offset + cdSize + eocd.length);
  let pos = 0;
  for (const l of localRecords) {
    out.set(l, pos);
    pos += l.length;
  }
  for (const c of centralRecords) {
    out.set(c, pos);
    pos += c.length;
  }
  out.set(eocd, pos);
  return out;
}
