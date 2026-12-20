---

title: Local performance checks
description: Reproduce the synthetic photo extraction and public-page HTTP measurements.
---

## Diary photo extraction

The dataset contains three generated JPEGs with fixed reference text. It covers a short slide, numeric technical notes, and italic typeset notes. The final case models variation in typography. Evaluate real handwriting and camera conditions with a separate dataset. The test compares transcriptions after collapsing whitespace, and manually reviews the generated summary against the fixture for factual fidelity.

| Fixture               | Character errors | Word errors | Inference time | Workers AI neurons |
| --------------------- | ---------------: | ----------: | -------------: | -----------------: |
| Workshop slide        |            0/113 |        0/14 |         9.89 s |              15.67 |
| Technical measurement |             0/84 |        0/12 |         7.99 s |              14.01 |
| Italic notes          |             0/87 |        0/13 |        12.81 s |              14.83 |

Gemma 4 26B A4B processed all three on December 20, 2026. The summaries reflected the topics on the images. This sample does not establish OCR accuracy for real photos or quantify the owner's review effort.

From `apps/`, run `pnpm --filter diary-app eval:photos --cloud` with ImageMagick, DejaVu fonts, and Wrangler access to Workers AI. The benchmark generates its own images. It reports the model, dataset digest, character and word errors, inference time, and model usage.

## Public-page HTTP requests

The local k6 smoke test visits the Portfolio, Diary, and Documentation home pages with two virtual users over 15 seconds. On December 20, 2026, all 102 local development-server HTTP checks passed. The pooled median request time was 86 ms and P95 was 217 ms. The exercise measures HTTP responses from local development builds. Browser rendering and production availability use separate measurements.

Run `k6 run apps/benchmarks/public-pages.k6.js` with the three local apps up. Retain the environment and virtual-user count when comparing runs.
