import { describe, expect, it } from "vitest";
import { detectPhotoFormat, inspectPhoto } from "../../src/lib/image-safety";

function jpeg(...segments: number[][]) {
  return new Uint8Array([0xff, 0xd8, ...segments.flat(), 0xff, 0xda, 0x00, 0x02, 0xff, 0xd9]);
}

function segment(marker: number, payload: number[]) {
  const length = payload.length + 2;
  return [0xff, marker, length >> 8, length & 0xff, ...payload];
}

function webp(...chunks: [string, number[]][]) {
  const body = chunks.flatMap(([id, data]) => [
    ...Array.from(id, (character) => character.charCodeAt(0)),
    data.length & 0xff,
    (data.length >> 8) & 0xff,
    0,
    0,
    ...data,
    ...(data.length % 2 ? [0] : []),
  ]);
  const riffLength = body.length + 4;
  return new Uint8Array([
    ...Array.from("RIFF", (c) => c.charCodeAt(0)),
    riffLength & 0xff,
    riffLength >> 8,
    0,
    0,
    ...Array.from("WEBP", (c) => c.charCodeAt(0)),
    ...body,
  ]);
}

describe("uploaded photo safety", () => {
  it("recognizes JPEG and WebP only", () => {
    expect(detectPhotoFormat(jpeg())).toBe("jpeg");
    expect(detectPhotoFormat(webp(["VP8 ", [1, 2]]))).toBe("webp");
    expect(detectPhotoFormat(new Uint8Array([0x89, 0x50, 0x4e, 0x47]))).toBeNull();
  });

  it("flags JPEGs that still carry EXIF/XMP (where GPS lives)", () => {
    const frame = segment(0xc0, [8, 0, 10, 0, 20, 1, 1, 0x11, 0]);
    const clean = jpeg(segment(0xe0, [0x4a, 0x46, 0x49, 0x46, 0]), frame);
    const withExif = jpeg(
      segment(0xe0, [0x4a, 0x46]),
      segment(0xe1, [0x45, 0x78, 0x69, 0x66, 0, 0]),
      frame,
    );
    expect(inspectPhoto(clean)).toEqual({
      format: "jpeg",
      width: 20,
      height: 10,
      hasMetadata: false,
    });
    expect(inspectPhoto(withExif)?.hasMetadata).toBe(true);
  });

  it("flags WebPs with EXIF or XMP chunks", () => {
    const frame: [string, number[]] = ["VP8L", [0x2f, 0, 0, 0, 0]];
    expect(inspectPhoto(webp(frame))).toEqual({
      format: "webp",
      width: 1,
      height: 1,
      hasMetadata: false,
    });
    expect(inspectPhoto(webp(frame, ["EXIF", [1, 2]]))?.hasMetadata).toBe(true);
    expect(inspectPhoto(webp(frame, ["XMP ", [1]]))?.hasMetadata).toBe(true);
    expect(inspectPhoto(webp(frame).slice(0, -1))).toBeNull();
  });
});
