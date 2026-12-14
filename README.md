<div align="center">
  <img src="frontend/public/favicon.svg" alt="Briefing logo" width="72" height="72" />
  <h1>Briefing</h1>
  <p>
    <strong>A local-first AI article reader, spoken briefing generator, and grounded Q&amp;A workspace</strong><br />
    Running privately in your browser via WebGPU or natively on Desktop &amp; Android via Tauri v2.
  </p>

  <p>
    <img src="https://img.shields.io/badge/Vue-3.5-4FC08D?style=flat-square&logo=vue.js&logoColor=white" alt="Vue 3" />
    <img src="https://img.shields.io/badge/TypeScript-6.0-3178C6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript" />
    <img src="https://img.shields.io/badge/Tailwind_CSS-v4-06B6D4?style=flat-square&logo=tailwindcss&logoColor=white" alt="Tailwind CSS v4" />
    <img src="https://img.shields.io/badge/Tauri-v2-FFC131?style=flat-square&logo=tauri&logoColor=black" alt="Tauri v2" />
    <img src="https://img.shields.io/badge/AI-WebGPU_%2B_BYOK-7C3AED?style=flat-square" alt="WebGPU + BYOK" />
    <img src="https://img.shields.io/badge/Sync-Zero--Knowledge_E2EE-10B981?style=flat-square" alt="Zero-Knowledge E2EE Sync" />
  </p>

  <p>
    <a href="#-features">Features</a> ·
    <a href="#%EF%B8%8F-architecture">Architecture</a> ·
    <a href="#-quick-start">Quick Start</a> ·
    <a href="#-cross-platform-matrix">Platform Matrix</a> ·
    <a href="#-project-structure">Project Structure</a>
  </p>
</div>

---

## Overview

**Briefing** turns long-form articles, pasted text, and web pages into concise spoken briefings and interactive audio reading sessions—without forcing your data onto a third-party cloud.

Built on a **strictly isolated hexagonal TypeScript core** (`src/core/`) with swappable platform adapters, the exact same domain logic powers a static **Web Demo** (IndexedDB + in-browser WebGPU/WASM AI & speech), a **Desktop / Android app** (Tauri v2 + Rust OS keyring + native Whisper STT), and a **Node.js CLI / E2EE Sync Server**.

> **Zero-setup Web Demo:** Includes 3 pre-loaded sample articles and an instant extractive summarizer fallback, so you can test extraction, section playback, neural TTS, and grounded Q&A immediately—even before configuring an API key or downloading a local WebGPU model.

---

## ✨ Features

### 🎧 Audio Briefing & Reader
- **Clean Article Extraction:** Paste any URL or raw text; strips navigation, ads, and boilerplate using `@mozilla/readability` and `linkedom`, then chunks content into navigable sections.
- **Structured Briefings:** Generates a headline, executive summary, key takeaways, and a natural spoken script—using your configured AI model or a fast built-in extractive fallback.
- **Neural Text-to-Speech:** Synthesizes speech locally in a background Web Worker via `kokoro-js` (with Web Speech API fallback), complete with playback speed controls, voice selection, and section-by-section navigation.
- **Grounded Pause-and-Ask Q&A:** Interrupt playback at any time to ask questions. Relevant sections are retrieved (`qa-context.ts`) and answered strictly from the source text, with one-click resume back to where you left off.

### 🧠 Hybrid AI & Cross-Platform Speech
- **In-Browser WebGPU / WASM Inference:** Run quantized models directly in your browser tab via `@huggingface/transformers` and `@mlc-ai/web-llm` with zero server costs and full privacy.
- **BYOK OpenAI-Compatible Support:** Connect any OpenAI-compatible provider. In Tauri desktop builds, API requests execute in Rust with keys stored in the OS keyring—never exposed to the WebView.
- **Multi-Target Speech-to-Text (STT):** Whisper on WebGPU/WASM in the browser, `whisper-rs` on Tauri desktop, `tauri-plugin-stt` on Android, and `sherpa-onnx-node` in Node.js, plus a dedicated **Voice Model Test** view.

### 🎨 Local-First Storage, E2EE Sync & Live Theming
- **Instant Local Persistence:** Runs on `IndexedDbFileSystem` in the browser and native filesystem in Tauri/Node.
- **Optional Zero-Knowledge E2EE Sync:** Wraps any storage adapter with `SyncTrackingFs`, deriving separate AES-256-GCM and HMAC-SHA256 keys via HKDF so the standalone Express 5 sync server only ever sees encrypted blobs.
- **Live Theme Engine:** Switch between 5 built-in presets (`dark`, `light`, `cobalt`, `slate`, `sand`) or customize colors, border radii, typography, and spacing live via CSS custom properties and Tailwind CSS v4.

---

## 🏗️ Architecture

Briefing is engineered around a **hexagonal (ports & adapters) architecture** that keeps all business logic, schemas, AI orchestration, and crypto completely decoupled from the host runtime:

```mermaid
flowchart TB
    UI["Vue 3 + Tailwind CSS v4 Frontend<br/>(Briefing, Chat, Voice Test, Settings)"]
    CORE["Strictly Isolated Core (src/core/)<br/>Briefing Pipeline · AI &amp; Tools · Sync Engine · Config &amp; Themes<br/><i>Enforced by scripts/check-core-boundary.mjs</i>"]
    PORTS["Host-Agnostic Ports (src/core/ports.ts)<br/>FileSystem · SettingsStore · CredentialStore · LlmClient · SttClient"]

    BROWSER["Browser Adapter<br/>IndexedDB · WebGPU/WASM · Kokoro Worker"]
    TAURI["Tauri v2 Adapter<br/>Native FS · OS Keyring · whisper-rs"]
    NODE["Node.js Adapter<br/>Node FS · Env Secrets · sherpa-onnx"]
    SYNC["Optional E2EE Sync Server<br/>Express 5 · Encrypted Blobs Only"]

    UI --> CORE
    CORE --> PORTS
    PORTS --> BROWSER
    PORTS --> TAURI
    PORTS --> NODE
    BROWSER -. "AES-256-GCM + HMAC" .-> SYNC
    TAURI -. "AES-256-GCM + HMAC" .-> SYNC
```

### Engineering Highlights
- **Compile-Time Boundary Enforcement:** `npm run typecheck` runs `scripts/check-core-boundary.mjs`, failing the build if `src/core/` imports `node:*`, `dotenv`, or references `process`, `import.meta`, `Buffer`, or raw `JSON.parse`.
- **Zod-Validated Contracts:** All briefing records, themes, app configs, and LLM tool schemas are validated at runtime with Zod.
- **Composable UI Primitives:** Built on standardized `Ui*` components (`UiAppShell`, `UiCategorizedNav`, `UiModal`, `UiCard`, etc.) driven entirely by centralized theme tokens.

---

## 💻 Cross-Platform Matrix

| Capability | Web Browser (Static Demo) | Tauri Desktop / Android | Node.js (CLI / Sync Server) |
| :--- | :--- | :--- | :--- |
| **Shell / UI** | Vue 3 + Tailwind CSS v4 | Tauri v2 + Vue 3 + Tailwind CSS v4 | Express 5 (`sync-server`) |
| **Storage Backend** | `IndexedDbFileSystem` | `TauriFileSystem` (`tauri-plugin-fs`) | `NodeFileSystem` (`node:fs/promises`) |
| **Credential Store** | `BrowserCredentialStore` | OS Keyring (`keyring` Rust crate) | `EnvCredentialStore` (`.env`) |
| **AI Inference** | In-Browser WebGPU + HTTP | Rust HTTP BYOK + In-Browser WebGPU | OpenAI-compatible HTTP |
| **Speech (STT / TTS)** | Whisper (WebGPU/WASM) + Kokoro Worker | `whisper-rs` / `tauri-plugin-stt` + Kokoro | `sherpa-onnx-node` |

---

## 🚀 Quick Start

### Prerequisites
- **Node.js** 20+ and **npm**
- *(Optional, for desktop/mobile builds)* **Rust** toolchain & Tauri v2 system dependencies

### 1. Install Dependencies
```bash
npm install
```

### 2. Run the Web Demo Locally
```bash
npm run dev --workspace=frontend
```
Opens the Vite dev server at `http://localhost:3161`.

### 3. Build the Static Web Demo (for GitHub Pages / Static Hosting)
```bash
npm run build --workspace=frontend
```
Outputs the production static bundle to `dist/vue/`. Set `VITE_BASE_PATH=/your-repo/` when deploying to a subpath such as GitHub Pages.

### 4. Run as a Native Desktop App (Tauri v2)
```bash
npm run gui:dev
```

### 5. Run Verification & Tests
```bash
npm run typecheck      # Enforces core boundary rules + TypeScript check
npm test               # Runs Vitest unit tests
npm run format:check   # Checks Prettier formatting
```

### 6. *(Optional)* Run the E2EE Sync Server
```bash
npm run sync-server
```

---

## 📁 Project Structure

```text
├── frontend/                  # Vue 3 + Vite + Tailwind CSS v4 UI
│   ├── public/                # Static assets (favicon.svg, icons.svg)
│   └── src/
│       ├── components/        # briefing/, chat/, speech/, settings/, theme/, ui/
│       ├── config/            # Centralized app branding (appMeta.ts)
│       ├── services/          # Theme engine, Kokoro TTS worker, audio recorder, platform helpers
│       ├── state/             # Modular composables (briefingState, chatState, themeState, etc.)
│       └── views/             # BriefingView, ChatView, VoiceModelTestView, SettingsView, WelcomeView
├── src/
│   ├── core/                  # Host-agnostic domain core (zero platform imports)
│   │   ├── briefing/          # Readability extraction, chunking, summarization, Q&A context, seeds
│   │   ├── chat/              # Chat thread & message management
│   │   ├── config/            # App config & theme token definitions
│   │   ├── llm/               # OpenAI BYOK, local WebGPU/WASM inference, Zod tool registry
│   │   ├── service/           # AppService & domain orchestration
│   │   ├── speech/            # Voice definitions
│   │   ├── sync/              # Zero-knowledge E2EE SyncEngine & SyncTrackingFs
│   │   └── ports.ts           # Dependency-injection port interfaces
│   ├── browser/               # IndexedDB, BrowserCredentialStore, WebGPU LLM, Whisper STT
│   ├── tauri/                 # Tauri FS, OS keyring credentials, Rust LLM/STT bridges
│   ├── node/                  # Node FS, env credentials, sherpa-onnx speech
│   └── sync-server/           # Standalone Express 5 encrypted blob sync server
├── src-tauri/                 # Rust Tauri v2 host, keyring secrets, whisper-rs STT
├── scripts/                   # Core boundary checker, version bump, Tauri CLI helpers
├── test/                      # Vitest test suite
├── TECH_README.md             # Deep-dive technical architecture notes
└── AGENTS.md                  # Repository conventions & UI/architecture guidelines
```

---

## 📚 Further Reading

- **[TECH_README.md](./TECH_README.md)** — Deep dive into the hexagonal core, WebGPU chunked prefill, speech pipelines, and E2EE sync cryptography.
- **[AGENTS.md](./AGENTS.md)** — Architectural boundaries, theme token system, and standardized UI component conventions.

---

## 📄 License

Copyright © 2026 Adam F. All rights reserved.  
Source code is made available for viewing, evaluation, and code review purposes. See [LICENSE](./LICENSE) for full terms.
