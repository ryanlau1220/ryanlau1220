/**
 * Browser uploads are re-encoded to remove camera metadata. The Worker independently
 * checks the container and dimensions before storing a photo or sending it for extraction.
 */

export type PhotoFormat = "jpeg" | "webp";

const ascii = (bytes: Uint8Array, start: number, end: number) =>
  String.fromCharCode(...bytes.subarray(start, end));

export function detectPhotoFormat(bytes: Uint8Array): PhotoFormat | null {
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "jpeg";
  if (ascii(bytes, 0, 4) === "RIFF" && ascii(bytes, 8, 12) === "WEBP") return "webp";
  return null;
}

type ImageInfo = {
  format: PhotoFormat;
  width: number;
  height: number;
  hasMetadata: boolean;
};

function inspectJpeg(bytes: Uint8Array, view: DataView): ImageInfo | null {
  const info: ImageInfo = { format: "jpeg", width: 0, height: 0, hasMetadata: false };
  let offset = 2;
  while (offset < bytes.length && bytes[offset] === 0xff) {
    while (bytes[offset] === 0xff) offset++;
    const marker = bytes[offset++];
    if (marker === 0xda) return info.width > 0 && info.height > 0 ? info : null;
    if (marker === 0xd9 || offset + 2 > bytes.length) return null;
    const length = view.getUint16(offset);
    if (length < 2 || offset + length > bytes.length) return null;
    if (marker === 0xe1 || marker === 0xed || marker === 0xfe) info.hasMetadata = true;
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
      if (length < 8) return null;
      info.height = view.getUint16(offset + 3);
      info.width = view.getUint16(offset + 5);
    }
    offset += length;
  }
  return null;
}

function inspectWebp(bytes: Uint8Array, view: DataView): ImageInfo | null {
  if (view.getUint32(4, true) !== bytes.length - 8) return null;
  const info: ImageInfo = { format: "webp", width: 0, height: 0, hasMetadata: false };
  const uint24 = (offset: number) =>
    bytes[offset] + (bytes[offset + 1] << 8) + (bytes[offset + 2] << 16);
  let offset = 12;
  let frame: { width: number; height: number } | undefined;
  while (offset + 8 <= bytes.length) {
    const type = ascii(bytes, offset, offset + 4);
    const length = view.getUint32(offset + 4, true);
    const start = offset + 8;
    offset = start + length + (length % 2);
    if (offset > bytes.length) return null;
    if (type === "EXIF" || type === "XMP ") info.hasMetadata = true;
    if (type === "VP8X" && length >= 10) {
      if (bytes[start] & 0x02) return null; // Animated frames are outside the upload budget.
      info.hasMetadata ||= Boolean(bytes[start] & 0x0c);
      info.width = uint24(start + 4) + 1;
      info.height = uint24(start + 7) + 1;
    } else if (
      type === "VP8 " &&
      length >= 10 &&
      bytes[start + 3] === 0x9d &&
      bytes[start + 4] === 0x01 &&
      bytes[start + 5] === 0x2a
    ) {
      if (frame) return null;
      frame = {
        width: view.getUint16(start + 6, true) & 0x3fff,
        height: view.getUint16(start + 8, true) & 0x3fff,
      };
    } else if (type === "VP8L" && length >= 5 && bytes[start] === 0x2f) {
      if (frame) return null;
      const data = view.getUint32(start + 1, true);
      frame = { width: (data & 0x3fff) + 1, height: ((data >>> 14) & 0x3fff) + 1 };
    }
  }
  if (offset !== bytes.length || !frame?.width || !frame.height) return null;
  if (info.width && (info.width !== frame.width || info.height !== frame.height)) return null;
  return { ...info, ...frame };
}

export function inspectPhoto(bytes: Uint8Array): ImageInfo | null {
  const format = detectPhotoFormat(bytes);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (format === "jpeg") return inspectJpeg(bytes, view);
  if (format === "webp") return inspectWebp(bytes, view);
  return null;
}
