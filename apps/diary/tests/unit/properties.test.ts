import * as fc from "fast-check";
import { describe, expect, it, vi } from "vitest";
import { detectPhotoFormat, inspectPhoto } from "../../src/lib/image-safety";
import { parsePublicationInput } from "../../src/server/publication";

vi.mock("cloudflare:workers", () => ({ env: {}, waitUntil: () => undefined }));

// Replay a failure with the seed and path printed by fast-check:
//   FC_SEED=<seed> FC_PATH=<path> pnpm --filter diary-app exec vitest run --config tests/vitest.config.ts properties -t "<test name>"
const base = {
  numRuns: Number(process.env.FC_RUNS) || 1000,
  seed: process.env.FC_SEED ? Number(process.env.FC_SEED) : undefined,
  path: process.env.FC_PATH,
};

const ascii = (text: string) => Array.from(text, (character) => character.charCodeAt(0));
const jpeg = (width: number, height: number, extra: number[][] = []) => {
  const frame = [
    0xff,
    0xc0,
    0,
    11,
    8,
    height >> 8,
    height & 0xff,
    width >> 8,
    width & 0xff,
    1,
    1,
    0x11,
    0,
  ];
  return new Uint8Array([0xff, 0xd8, ...extra.flat(), ...frame, 0xff, 0xda, 0, 2, 0xff, 0xd9]);
};
const webpLossless = (width: number, height: number) => {
  const bits = (width - 1) | ((height - 1) << 14);
  const data = [0x2f, bits & 0xff, (bits >> 8) & 0xff, (bits >> 16) & 0xff, (bits >>> 24) & 0xff];
  const body = [...ascii("VP8L"), data.length, 0, 0, 0, ...data, 0];
  const size = body.length + 4;
  return new Uint8Array([
    ...ascii("RIFF"),
    size & 0xff,
    size >> 8,
    0,
    0,
    ...ascii("WEBP"),
    ...body,
  ]);
};

describe("uploaded photo validation properties", () => {
  it("never throws, and only accepts JPEG or WebP containers with positive sizes", () => {
    fc.assert(
      fc.property(fc.uint8Array({ maxLength: 200 }), (bytes) => {
        const info = inspectPhoto(bytes);
        if (!info) return;
        expect(["jpeg", "webp"]).toContain(info.format);
        expect(detectPhotoFormat(bytes)).toBe(info.format);
        expect(Number.isInteger(info.width) && info.width > 0).toBe(true);
        expect(Number.isInteger(info.height) && info.height > 0).toBe(true);
      }),
      base,
    );
  });
  it("rejects every other container, whatever follows the signature", () => {
    const signatures = [
      [0x89, 0x50, 0x4e, 0x47],
      [0x47, 0x49, 0x46, 0x38],
      [0x42, 0x4d],
      [0x49, 0x49, 0x2a, 0x00],
      ascii("RIFF\0\0\0\0AVI "),
    ];
    fc.assert(
      fc.property(
        fc.constantFrom(...signatures),
        fc.uint8Array({ maxLength: 100 }),
        (head, tail) => {
          const bytes = new Uint8Array([...head, ...tail]);
          expect(inspectPhoto(bytes)).toBeNull();
        },
      ),
      base,
    );
  });
  it("reports the exact encoded dimensions, so the edge limit can always be enforced", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 65535 }),
        fc.integer({ min: 1, max: 65535 }),
        (w, h) => {
          expect(inspectPhoto(jpeg(w, h))).toMatchObject({ format: "jpeg", width: w, height: h });
        },
      ),
      base,
    );
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 16384 }),
        fc.integer({ min: 1, max: 16384 }),
        (w, h) => {
          expect(inspectPhoto(webpLossless(w, h))).toMatchObject({
            format: "webp",
            width: w,
            height: h,
          });
        },
      ),
      base,
    );
  });
  it("never throws on truncated or corrupted valid images", () => {
    fc.assert(
      fc.property(
        fc.constantFrom(jpeg(40, 30, [[0xff, 0xe1, 0, 4, 1, 2]]), webpLossless(40, 30)),
        fc.nat(40),
        fc.array(fc.tuple(fc.nat(40), fc.nat(255)), { maxLength: 4 }),
        (valid, cut, edits) => {
          const bytes = valid.slice(0, Math.max(0, valid.length - cut));
          for (const [index, value] of edits) if (index < bytes.length) bytes[index] = value;
          const info = inspectPhoto(bytes);
          if (info) expect(info.width * info.height).toBeGreaterThan(0);
        },
      ),
      base,
    );
  });
});

describe("publication input properties", () => {
  const destinations = fc.record({
    diary: fc.boolean(),
    portfolio: fc.boolean(),
    agent: fc.boolean(),
  });
  it("accepts exactly the inputs that name a version and at least one destination", () => {
    fc.assert(
      fc.property(
        fc.record({ id: fc.string(), draftVersion: fc.integer() }, { requiredKeys: [] }),
        destinations,
        (partial, flags) => {
          const input = { ...partial, ...flags };
          const valid =
            typeof input.id === "string" &&
            typeof input.draftVersion === "number" &&
            input.draftVersion >= 1 &&
            (flags.diary || flags.portfolio || flags.agent);
          if (!valid) {
            expect(() => parsePublicationInput(input)).toThrow();
            return;
          }
          const parsed = parsePublicationInput(input);
          expect(parsed.diary || parsed.portfolio || parsed.agent).toBe(true);
          expect(parsed).toEqual({ id: input.id, draftVersion: input.draftVersion, ...flags });
        },
      ),
      base,
    );
  });
  it("rejects every non-object, non-integer, and non-boolean variation", () => {
    fc.assert(
      fc.property(fc.anything(), (value) => {
        const input = value as { id?: unknown; draftVersion?: unknown; diary?: unknown };
        const plausible =
          input !== null &&
          typeof input === "object" &&
          typeof input.id === "string" &&
          Number.isSafeInteger(input.draftVersion) &&
          typeof input.diary === "boolean";
        if (!plausible) expect(() => parsePublicationInput(value)).toThrow();
      }),
      base,
    );
  });
});
