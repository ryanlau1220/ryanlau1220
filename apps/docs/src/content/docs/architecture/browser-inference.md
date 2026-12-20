---

title: Browser-local inference
description: Device eligibility, privacy, and adoption criteria for optional on-device answers.
---

Keep the public Agent on Workers AI. WebLLM can run a quantized language model and stream output inside a Web Worker on a supported device. A visitor would need to opt into downloading and retaining the model. The WebLLM catalogue lists approximately 1,403 MB of VRAM for its Qwen3 0.6B q4f16 model. That figure describes the model's GPU memory estimate. Download size, cold starts, cached starts, and sustained generation need separate measurements. [WebLLM documentation](https://webllm.mlc.ai/docs/) · [Official WebLLM model catalogue](https://github.com/mlc-ai/web-llm/blob/main/src/config.ts)

On December 20, 2026, the local Chromium 159 headless browser reported a secure context and exposed `navigator.gpu`, but returned no WebGPU adapter. It exposed storage quota estimates. The probe establishes that the API alone is insufficient to select local inference. Actual device coverage and inference quality remain unmeasured. [WebGPU adapter availability](https://developer.mozilla.org/en-US/docs/Web/API/GPU/requestAdapter) · [Browser storage estimates](https://developer.mozilla.org/en-US/docs/Web/API/StorageManager/estimate)

An optional experiment should request an adapter, check the model's feature and buffer requirements, and estimate available storage before offering the download. Keep evidence authorization server-side. Start with fixed public fixtures so the experiment cannot retain revocable Diary sources in a device cache. Compare cold download and startup, cached startup, answer latency, and citation support against the same native workload on named desktop and mobile devices. Use a short-lived client session and label the execution mode before any message is sent.
