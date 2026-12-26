---

title: Local performance checks
description: Reproduce synthetic photo extraction, public-page HTTP checks, and browser lab measurements.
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

Run `k6 run apps/tools/public-pages.k6.js` with the three local apps up. Retain the environment and virtual-user count when comparing runs.

## Browser lab measurements

Lighthouse 13.9.0 ran three cold mobile-profile navigations per home page against built Workers on December 20, 2026. The local run used headless Chromium 159, with one seeded public Diary entry. This table reports medians.

| Home page     |    LCP | Total blocking time |    CLS |
| ------------- | -----: | ------------------: | -----: |
| Portfolio     | 777 ms |               26 ms | 0.0000 |
| Diary         | 764 ms |                0 ms | 0.0022 |
| Documentation | 766 ms |                0 ms | 0.0000 |

From `apps/`, run `pnpm run check`, then `bash tools/lighthouse.sh` on Linux with the Playwright Chromium browser installed. The script serves the built Workers in temporary local state and saves JSON and HTML reports to `tools/results/lighthouse/`. The weekly CI run retains those reports as an artifact. Field LCP, INP, and CLS require real-user measurements. [Lighthouse CI configuration](https://googlechrome.github.io/lighthouse-ci/docs/configuration.html)

## Diary browser validation in CI

The desktop owner flow was the longest part of the Diary browser suite while the normal WebGL scene kept redrawing behind the editor. Diary now renders that scene on demand while editing and resumes its animation when the editor closes.

| GitHub Actions measurement |               Before |                After |
| -------------------------- | -------------------: | -------------------: |
| Diary browser job          |               8m 05s |               3m 31s |
| Browser test step          |               7m 07s |               2m 36s |
| Test outcome               | 34 passed, 7 skipped | 34 passed, 7 skipped |

This is one comparison of two successful GitHub-hosted runs on December 26, 2026. The browser step includes local fixture setup. It fell by about 63% in this comparison. The test outcome and existing mobile skips were the same. [Baseline job](https://github.com/ryanlau1220/ryanlau1220/actions/runs/51887661459/job/160421555126) · [Optimized job](https://github.com/ryanlau1220/ryanlau1220/actions/runs/51903430741/job/160472049277)

## Diary publication across consumers

Twenty successive replacements of one synthetic note exercised the built Workers with local D1 and simulated Vectorize. Timers start before the approval-record write. The harness triggers reconciliation immediately, then reads the approved revision through each consumer and checks a unique token for that revision.

| Consumer       |    P50 |    P95 |
| -------------- | -----: | -----: |
| Diary OKF      |  99 ms | 106 ms |
| Portfolio home | 105 ms | 116 ms |
| Agent citation | 104 ms | 115 ms |

This lab excludes the browser approval flow, scheduled trigger wait, remote inference, and network latency. It measures availability through the citation endpoint rather than completion of an Agent answer. Run `DIARY_MEASURE_PUBLICATION=1 pnpm --filter diary-app test:knowledge` from `apps/` after building. The weekly CI run retains the local report.

A December 26, 2026 rerun used the same 20-replacement fixture. P95 was 161 ms for Diary OKF, 187 ms for the Portfolio home, and 183 ms for the Agent citation. These are local synthetic timings and do not establish production publication latency.
