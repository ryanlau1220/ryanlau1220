import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { getPlatformProxy } from "wrangler";
import { PHOTO_MODEL, photoModelRequest } from "../src/lib/photo-model.ts";
import { parsePhotoCompletion } from "../src/lib/photo-notes.ts";

if (!process.argv.includes("--cloud")) {
  throw new Error("Pass --cloud to run the three synthetic fixtures against Workers AI.");
}

const dataset = await readFile(new URL("photo-cases.json", import.meta.url));
const cases = JSON.parse(dataset.toString("utf8"));
const directory = await mkdtemp(join(tmpdir(), "diary-photo-eval-"));
const configPath = join(directory, "wrangler.json");
await writeFile(
  configPath,
  JSON.stringify({
    name: "diary-vision-eval",
    compatibility_date: "2025-09-02",
    ai: { binding: "AI", remote: true },
  }),
);

function distance(expected, actual) {
  let row = Array.from({ length: actual.length + 1 }, (_, index) => index);
  for (const [index, token] of expected.entries()) {
    const next = [index + 1];
    for (const [offset, candidate] of actual.entries()) {
      next.push(
        Math.min(row[offset + 1] + 1, next[offset] + 1, row[offset] + Number(token !== candidate)),
      );
    }
    row = next;
  }
  return row[actual.length];
}
const normalize = (value) => value.normalize("NFC").trim().replace(/\s+/g, " ");

let platform;
try {
  platform = await getPlatformProxy({ configPath, persist: false, remoteBindings: true });
  const results = [];
  for (const sample of cases) {
    try {
      const imageFile = join(directory, `${sample.id}.jpg`);
      execFileSync("magick", [
        "-size",
        "1100x620",
        "xc:white",
        "-font",
        join(process.env.DIARY_EVAL_FONTS ?? "/usr/share/fonts/truetype/dejavu", sample.font),
        "-pointsize",
        "32",
        "-fill",
        "#24252d",
        "-gravity",
        "NorthWest",
        ...sample.lines.flatMap((line, index) => ["-annotate", `+44+${64 + 62 * index}`, line]),
        "-strip",
        "-quality",
        "86",
        imageFile,
      ]);
      const image = await readFile(imageFile);
      const start = performance.now();
      const output = await platform.env.AI.run(
        PHOTO_MODEL,
        photoModelRequest(`data:image/jpeg;base64,${image.toString("base64")}`),
      );
      const elapsedMs = Math.round(performance.now() - start);
      const notes = parsePhotoCompletion(output);
      const expected = normalize(sample.lines.join(" "));
      const observed = normalize(notes.transcript);
      const characters = Array.from(expected);
      const words = expected.split(" ");
      results.push({
        id: sample.id,
        elapsedMs,
        characterErrors: distance(characters, Array.from(observed)),
        characters: characters.length,
        wordErrors: distance(words, observed.split(" ")),
        words: words.length,
        summary: notes.summary,
        usage: output.usage,
      });
    } catch {
      results.push({ id: sample.id, status: "failed" });
      process.exitCode = 1;
    }
  }
  console.log(
    JSON.stringify(
      {
        schemaVersion: 1,
        benchmark: "diary-photo-extraction",
        kind: "synthetic",
        model: PHOTO_MODEL,
        datasetSha256: createHash("sha256").update(dataset).digest("hex"),
        results,
      },
      null,
      2,
    ),
  );
} finally {
  await platform?.dispose();
  await rm(directory, { recursive: true, force: true });
}
