# Technical Architecture

*A local-first, cross-platform application starter with an isolated TypeScript core, WebGPU in-browser LLM inference, hybrid BYOK cloud/local AI, cross-platform STT/TTS, and optional zero-knowledge E2EE sync.*

---

## 1. Strictly Isolated Hexagonal Core (`src/core/`)

- **Zero Platform Coupling:** All shared configuration, LLM routing, tool schemas, sync engine, and service orchestration live in `src/core/` behind host-agnostic port interfaces in [ports.ts](./src/core/ports.ts) (`FileSystemInterface`, `FolderInspector`, `SettingsStore`, `CredentialStore`, `LlmClient`, `SttClient`, `NotificationPlatformAdapter`, `NativeSttAdapter`).
- **Build-Time Boundary Enforcement:** `npm run check:boundary` ([check-core-boundary.mjs](./scripts/check-core-boundary.mjs)) runs as part of `npm run typecheck` and fails if `src/core/` references `node:*`, `dotenv`, `process`, `import.meta`, or `Buffer` (or raw `JSON.parse` instead of `parseJson`).
- **Swappable Composition Roots:**
  - **Tauri (`src/tauri/composition.ts`):** `TauriFileSystem`, `TauriFolderInspector`, `TauriSettingsStore`, `EnvCredentialStore` (OS keyring), `TauriLlmClient` + in-browser fallback, `TauriSttClient`, `TauriNotificationAdapter`.
  - **Browser (`src/browser/composition.ts`):** `IndexedDbFileSystem`, `IndexedDbFolderInspector`, `IndexedDbSettingsStore`, `BrowserCredentialStore`, `createInBrowserLlmClient`, `BrowserSttClient`.
  - **Node (`src/node/composition.ts`):** `NodeFileSystem`, `NodeFolderInspector`, `FileSettingsStore`, `EnvCredentialStore`, `NodeLlmClient`, `createNodeSttClient`, `createSpeech`.

---

## 2. Hybrid AI Inference & Tool Calling

- **OpenAI-Compatible BYOK (`src/core/llm/openai.ts`, `src/tauri/llm/client.ts`):** Streams responses from any OpenAI-compatible endpoint. In Tauri, HTTP requests run in Rust (`src-tauri/src/lib.rs`) so API keys are resolved from the OS keyring (`src-tauri/src/secrets.rs`) and never exposed to the WebView.
- **In-Browser WebGPU/WASM Inference (`src/browser/llm/`, `src/core/llm/local/`):** Runs quantized ONNX models directly in the browser via `@huggingface/transformers`, with chunked prefill (`PREFILL_CHUNK_TOKENS = 512`) and `ToolValueGate` constrained decoding.
- **Zod-Validated Tools (`src/core/llm/tools/index.ts`):** Use `defineTool` and `createRegistry` to expose typed tools to `AppService.chat()`.

---

## 3. Cross-Platform Speech (STT & TTS)

- **Speech-to-Text (`SttClient` / `NativeSttAdapter`):**
  - **Tauri Desktop:** `whisper-rs` (`src-tauri/src/stt/mod.rs`).
  - **Tauri Android:** `tauri-plugin-stt` (`src/tauri/speech/nativeStt.ts`).
  - **Browser:** `@huggingface/transformers` Whisper (`src/browser/speech/client.ts`) on WebGPU/WASM.
  - **Node CLI:** `sherpa-onnx-node` (`src/node/speech/stt.ts`).
- **Text-to-Speech:**
  - **Browser / Tauri WebView:** `kokoro-js` in a background Web Worker (`frontend/src/services/browserTts.ts`, `browserTts.worker.ts`) and Web Speech API (`tts.ts`), testable via `VoiceModelTestView.vue`.
  - **Node CLI:** `sherpa-onnx-node` (`src/node/speech/tts.ts`).

---

## 4. End-to-End Encrypted Multi-Device Sync (`src/core/sync/` + `src/sync-server/`)

- **Zero-Knowledge Crypto (`src/core/sync/crypto.ts`):** Derives separate AES-256-GCM and HMAC-SHA256 keys via HKDF from a shared 256-bit master key. File keys are hashed to deterministic 64-char hex blob IDs, and contents are encrypted client-side before upload.
- **Storage-Agnostic Tracking (`src/core/sync/SyncTrackingFs.ts`, `SyncEngine.ts`):** `SyncTrackingFs` wraps any `FileSystemInterface` and records dirty/deleted keys in `.sync-journal.json`. `SyncEngine.syncOnce()` pulls remote changes, creates `.conflict-<timestamp>` copies on concurrent edits, and pushes local changes.
- **Standalone Sync Server (`src/sync-server/`):** Minimal Express 5 server (`SYNC_ROOT`, `SYNC_SERVER_KEY`, `SYNC_JWT_SECRET`) exposing `/health`, `POST /auth/token`, and `/workspaces/:wid/sync/{manifest,pull,push}` backed by `SyncBlobStore` (`FileSystemInterface`).

---

## 5. Runtime & Platform Matrix

| Capability | Tauri Desktop / Android | Web Browser (Static) | Node.js (CLI / Sync Server) |
| --- | --- | --- | --- |
| **Shell / UI** | Tauri v2 + Vue 3 + Tailwind CSS v4 | Browser + Vue 3 + Tailwind CSS v4 | Node.js / Express 5 (`sync-server`) |
| **Storage Backend** | `TauriFileSystem` (`tauri-plugin-fs`) | `IndexedDbFileSystem` | `NodeFileSystem` (`node:fs/promises`) |
| **Credential Store** | OS Keyring (`keyring` crate) | `BrowserCredentialStore` | `EnvCredentialStore` (`.env` / `process.env`) |
| **AI Inference** | Rust HTTP BYOK + In-Browser WebGPU | In-Browser WebGPU + HTTP | OpenAI-compatible HTTP |
| **Speech (STT / TTS)** | `whisper-rs` / `tauri-plugin-stt` + Kokoro/Web Speech | Whisper (WebGPU/WASM) + Kokoro Worker / Web Speech | `sherpa-onnx-node` |
