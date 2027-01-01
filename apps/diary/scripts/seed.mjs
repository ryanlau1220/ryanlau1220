#!/usr/bin/env node
/**
 * Seeds the first diary entry into D1 and its photo into R2.
 *
 *   pnpm seed:local    # Miniflare state used by `pnpm dev`
 *   pnpm seed:remote   # the real Cloudflare D1 database and R2 bucket
 *
 * Source photos are never uploaded as-is. ImageMagick re-encodes each one
 * with every metadata block stripped (EXIF, GPS, camera model) and the long edge capped at 2000px.
 * Re-running is safe: rows are upserted by fixed IDs.
 */
import { execFileSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import cloudflare from "../cloudflare.config.ts";

const target = process.argv.includes("--remote") ? "--remote" : "--local";
const cfTarget = target === "--local" ? ["--local", "--persist-to", ".wrangler/state"] : [];
const databaseId = cloudflare.worker.env.DIARY_DB.id;
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const output = join(root, ".seed-output");
mkdirSync(output, { recursive: true });

const ENTRY = {
  id: "7a3c9e10-4b2d-4f6e-8a51-0c9d2e7b2026",
  slug: "placeholder-event",
  title: "Placeholder Event",
  eventName: "Placeholder Event",
  entryDate: "2026-11-18",
  takeaways: [
    "(Placeholder) Write your first key takeaway here.",
    "(Placeholder) Write another takeaway here.",
    "(Placeholder) Add anything else worth remembering.",
  ],
  feeling: "(Placeholder) Write how the event felt for you here.",
  tags: ["placeholder"],
  links: [],
};

/** Earlier seeds that should no longer exist. Their rows and photos are removed on each run. */
const RETIRED = [
  {
    entryId: "5b1f5f0e-8f4a-4c3e-9d65-2f7a1c0d2026",
    objectKeys: [
      "entries/5b1f5f0e-8f4a-4c3e-9d65-2f7a1c0d2026/9c2e6a41-3d7b-4f0a-8e21-6b5d4c3a2026.jpg",
    ],
  },
];

// `source` is relative to apps/diary. Originals are re-encoded before upload, never stored as-is.
const PHOTOS = [
  {
    id: "c41f8b72-9e3a-4d15-b6a0-2e8f7d1c2026",
    source: "../portfolio/public/images/portfolio-preview.png",
    alt: "Preview image of Ryan Lau's portfolio website.",
  },
];

function run(command, args, options = {}) {
  return execFileSync(command, args, {
    cwd: root,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "inherit"],
    ...options,
  });
}

const sql = (value) => `'${String(value).replace(/'/g, "''")}'`;

console.log(`Applying migrations (${target})…`);
run("node", ["../tools/migrate-db.mjs", "DIARY_DB", target], { stdio: "inherit" });

for (const retired of RETIRED) {
  for (const key of retired.objectKeys) {
    try {
      run("pnpm", [
        "exec",
        "cf",
        "r2",
        "objects",
        "delete",
        key,
        "--bucket-name",
        "diary-photos",
        "--force",
        ...cfTarget,
      ]);
    } catch {
      // Already gone.
    }
  }
}

const now = Date.now();
const statements = [
  ...RETIRED.map(
    (retired) =>
      `DELETE FROM photos WHERE entry_id = ${sql(retired.entryId)};\nDELETE FROM entries WHERE id = ${sql(retired.entryId)};`,
  ),
  `INSERT INTO entries (id, slug, title, event_name, entry_date, takeaways, feeling, tags, links, created_at, updated_at)
   VALUES (${[ENTRY.id, ENTRY.slug, ENTRY.title, ENTRY.eventName, ENTRY.entryDate, JSON.stringify(ENTRY.takeaways), ENTRY.feeling, JSON.stringify(ENTRY.tags), JSON.stringify(ENTRY.links)].map(sql).join(", ")}, ${now}, ${now})
   ON CONFLICT(id) DO UPDATE SET slug = excluded.slug, title = excluded.title, event_name = excluded.event_name,
     entry_date = excluded.entry_date, takeaways = excluded.takeaways, feeling = excluded.feeling,
     tags = excluded.tags, links = excluded.links, updated_at = excluded.updated_at;`,
];

for (const [index, photo] of PHOTOS.entries()) {
  const processed = join(output, `${photo.id}.jpg`);
  run("magick", [
    join(root, photo.source),
    "-auto-orient",
    "-resize",
    "2000x2000>",
    "-strip",
    "-sampling-factor",
    "4:2:0",
    "-quality",
    "86",
    "-interlace",
    "JPEG",
    processed,
  ]);
  const [width, height] = run("magick", ["identify", "-format", "%w %h", processed])
    .trim()
    .split(" ")
    .map(Number);
  const metadata = run("magick", ["identify", "-format", "%[EXIF:*]", processed]).trim();
  if (metadata) throw new Error(`Metadata survived processing for ${photo.source}`);

  const objectKey = `entries/${ENTRY.id}/${photo.id}.jpg`;
  console.log(`Uploading ${photo.source} → ${objectKey} (${width}×${height}, metadata stripped)…`);
  run(
    "pnpm",
    [
      "exec",
      "wrangler",
      "r2",
      "object",
      "put",
      `diary-photos/${objectKey}`,
      "--file",
      processed,
      "--content-type",
      "image/jpeg",
      "--cache-control",
      "public, max-age=31536000, immutable",
      target,
      ...(target === "--local" ? ["--persist-to", ".wrangler/state"] : []),
    ],
    { stdio: "inherit" },
  );
  statements.push(
    `INSERT INTO photos (id, entry_id, object_key, width, height, alt, sort_order, created_at)
     VALUES (${[photo.id, ENTRY.id, objectKey].map(sql).join(", ")}, ${width}, ${height}, ${sql(photo.alt)}, ${index}, ${now})
     ON CONFLICT(id) DO UPDATE SET object_key = excluded.object_key, width = excluded.width,
       height = excluded.height, alt = excluded.alt, sort_order = excluded.sort_order;`,
  );
}

console.log(`Writing entry rows (${target})…`);
run("pnpm", ["exec", "cf", "d1", "raw", databaseId, "--sql", statements.join("\n"), ...cfTarget], {
  stdio: "inherit",
});
console.log(`Seeded “${ENTRY.title}” at /${ENTRY.slug}.`);
