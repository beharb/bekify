/**
 * Minimal ID3 tag reader (no dependency). Reads title, artist, album and cover
 * art from MP3 files: ID3v2.2 / 2.3 / 2.4 at the start, ID3v1 at the end as fallback.
 */
import { imageToDataUrl } from './cover.js';

const decoders = {
  0: new TextDecoder('latin1'),
  1: new TextDecoder('utf-16'), // with BOM
  2: new TextDecoder('utf-16be'),
  3: new TextDecoder('utf-8'),
};

const syncsafe = (b, o) => (b[o] << 21) | (b[o + 1] << 14) | (b[o + 2] << 7) | b[o + 3];
const uint32 = (b, o) => ((b[o] << 24) >>> 0) + (b[o + 1] << 16) + (b[o + 2] << 8) + b[o + 3];

function clean(str) {
  return str.replace(/\0+$/g, '').split('\0')[0].trim();
}

function readText(bytes) {
  const enc = bytes[0];
  return clean((decoders[enc] || decoders[0]).decode(bytes.subarray(1)));
}

/** Finds the end of a null-terminated string (2-byte terminator for UTF-16). */
function findNull(bytes, start, enc) {
  const wide = enc === 1 || enc === 2;
  for (let i = start; i < bytes.length - (wide ? 1 : 0); i += wide ? 2 : 1) {
    if (bytes[i] === 0 && (!wide || bytes[i + 1] === 0)) return i;
  }
  return bytes.length;
}

function readPicture(bytes, v22) {
  const enc = bytes[0];
  let i = 1;
  let mime;
  if (v22) {
    const fmt = String.fromCharCode(...bytes.subarray(1, 4)).toLowerCase();
    mime = fmt === 'png' ? 'image/png' : 'image/jpeg';
    i = 4;
  } else {
    const end = findNull(bytes, 1, 0);
    mime = new TextDecoder('latin1').decode(bytes.subarray(1, end)) || 'image/jpeg';
    if (!mime.includes('/')) mime = `image/${mime.toLowerCase() === 'png' ? 'png' : 'jpeg'}`;
    i = end + 1;
  }
  const pictureType = bytes[i];
  i += 1;
  i = findNull(bytes, i, enc) + (enc === 1 || enc === 2 ? 2 : 1); // skip description
  return { mime, pictureType, data: bytes.slice(i) };
}

async function readV2(blob) {
  const head = new Uint8Array(await blob.slice(0, 10).arrayBuffer());
  if (head[0] !== 0x49 || head[1] !== 0x44 || head[2] !== 0x33) return null; // "ID3"
  const major = head[3];
  const flags = head[5];
  const size = syncsafe(head, 6);
  const b = new Uint8Array(await blob.slice(10, 10 + size).arrayBuffer());
  const v22 = major === 2;
  const tags = {};
  let pos = 0;

  if (flags & 0x40 && !v22) pos += major === 4 ? syncsafe(b, 0) : uint32(b, 0) + 4; // extended header

  const idLen = v22 ? 3 : 4;
  const headLen = v22 ? 6 : 10;
  while (pos + headLen <= b.length) {
    const id = String.fromCharCode(...b.subarray(pos, pos + idLen));
    if (!/^[A-Z0-9]{3,4}$/.test(id)) break; // reached padding
    const fsize = v22
      ? (b[pos + 3] << 16) | (b[pos + 4] << 8) | b[pos + 5]
      : major === 4 ? syncsafe(b, pos + 4) : uint32(b, pos + 4);
    const data = b.subarray(pos + headLen, pos + headLen + fsize);
    pos += headLen + fsize;
    if (!fsize) continue;

    if (id === 'TIT2' || id === 'TT2') tags.title = readText(data);
    else if (id === 'TPE1' || id === 'TP1') tags.artist = readText(data);
    else if (id === 'TALB' || id === 'TAL') tags.album = readText(data);
    else if ((id === 'APIC' || id === 'PIC') && (!tags.picture || tags.picture.pictureType !== 3)) {
      tags.picture = readPicture(data, v22); // prefer the front cover (type 3)
    }
  }
  return tags;
}

async function readV1(blob) {
  if (blob.size < 128) return null;
  const b = new Uint8Array(await blob.slice(blob.size - 128).arrayBuffer());
  if (b[0] !== 0x54 || b[1] !== 0x41 || b[2] !== 0x47) return null; // "TAG"
  const txt = (s, e) => clean(decoders[0].decode(b.subarray(s, e)));
  return { title: txt(3, 33), artist: txt(33, 63), album: txt(63, 93) };
}

async function coverToDataUrl(picture) {
  try {
    return await imageToDataUrl(new Blob([picture.data], { type: picture.mime }));
  } catch {
    return '';
  }
}

/** Returns { title, artist, album, artwork } — any field may be missing. Never throws. */
export async function readTags(blob) {
  try {
    const v2 = (await readV2(blob)) || {};
    const v1 = v2.title && v2.artist ? {} : (await readV1(blob)) || {};
    const out = {
      title: v2.title || v1.title || '',
      artist: v2.artist || v1.artist || '',
      album: v2.album || v1.album || '',
      artwork: v2.picture?.data?.length ? await coverToDataUrl(v2.picture) : '',
    };
    return out;
  } catch {
    return {};
  }
}
