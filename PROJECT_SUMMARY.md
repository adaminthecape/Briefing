# Project Summary — agent-pipeline (Waypoint)

> **Purpose:** High-level architectural handoff summary of the `agent-pipeline` (`waypoint`) repository, aligned with the current source tree.

---

## 1. Project Identity

**Package Name:** `waypoint` (`agent-pipeline` repository)
**Description:** A file-system-backed personal organizer, data manipulation layer, and AI agent runner. It manages workspaces (local or cloud-synced), categories, task instances, chat agents, focus sessions, and settings across Desktop/Android (Tauri + Vue 3), TUI (Ink + React), CLI, HTTP API, and a standalone Cloud Workspace Server.
**Tech Stack:** Vue 3 + Vite + Tailwind CSS v4 (frontend) + Tauri v2 (desktop/Android host) + TypeScript / Node.js (core, CLI, TUI, API, cloud server)
**Language:** TypeScript / JavaScript

---

## 2. Directory Structure

```text
<app-root>/
├── package.json                          # Root workspaces & scripts (cli, tui, api, cloud-server, gui:dev/build, android:build:*)
├── AGENTS.md                             # Primary agent guidelines, data access rules, UI & theme conventions
├── README.md                             # User-facing product overview (Waypoint)
├── src/
│   ├── cli.ts                            # CLI entry point
│   ├── paths.ts                          # PathBuilder & FileSystemPath logical keys
│   ├── types.ts                          # Shared DataAccessLayer & path types
│   ├── api/                              # Express HTTP API server (src/api/server.ts, app.ts)
│   ├── cloud-server/                     # Standalone HTTP + WebSocket cloud workspace server
│   ├── core/                             # Host-agnostic core logic (enforced by scripts/check-core-boundary.mjs)
│   │   ├── ports.ts                      # Port interfaces (FileSystemInterface, SettingsStore, CredentialStore, LlmClient, SttClient, etc.)
│   │   ├── cloud/                        # CloudConnectionManager
│   │   ├── config/                       # app-config.ts, workspace-config.ts, theme.ts
│   │   ├── domain/                       # AppService.ts (App), CategoryService, InstanceService, ReminderService, AgentService
│   │   ├── file-api/                     # Scoped file APIs (AppFileApi, WorkspaceFileApi, CategoryFileApi, InstanceFileApi, FileTypeApis)
│   │   ├── files/                        # AppDataManager, DataAccessApi, RemoteDataAccessApi, RoutingDataAccessLayer
│   │   ├── llm/                          # Agent runner, orchestrator, chat, focus, ai-queue, thinking, tools/
│   │   ├── pipeline/                     # Transitions, chat history, instance documents & templates
│   │   ├── service/                      # PipelineService, CachedPipelineService, catalog, dashboard-queries, default.ts
│   │   ├── speech/                       # Voice definitions (voices.ts)
│   │   └── utils/                        # errors.ts, json.ts, time.ts
│   ├── node/                             # Node.js host adapters (composition.ts, fs/, env/, speech/)
│   ├── tauri/                            # Tauri host adapters (composition.ts, platform.ts, fs/, env/, llm/, speech/)
│   └── tui/                              # Ink + React Terminal UI (App.tsx, components/, hooks/, screens/, README.md)
├── frontend/                             # Vue 3 + Vite + Tailwind frontend (see frontend/README.md)
│   └── src/
│       ├── App.vue                       # Root shell: initializes app/theme state, sidebar, breadcrumbs, and active view
│       ├── main.ts                       # App entry (createApp + mount)
│       ├── style.css                     # Central CSS custom properties & Tailwind @theme inline mappings
│       ├── components/                   # ui/, common/, sidebar/, dashboard/, category/, task/, chat/, ai-queue/, speech/, theme/, settings/
│       ├── config/                       # appMeta.ts (centralized branding metadata)
│       ├── services/                     # tauriApp.ts, theme.ts, icons.ts, platform.ts, audioRecorder.ts, browserTts.ts, browserTts.worker.ts, focusAudio.ts, nativeStt.ts, notifications.ts, tts.ts, wakeLock.ts
│       ├── state/                        # Modular state composables (appState, dashboardState, navigationState, sidebarShellState, focusState, etc.)
│       ├── types/                        # UI view-model types (chat.ts, dashboard.ts)
│       ├── utils/                        # Pure frontend utilities (taskDocument.ts)
│       └── views/                        # Container views (DashboardView, CategoryOverviewView, TaskOverviewView, FocusModeView, VoiceModelTestView, AiQueueView, SettingsView, WorkspaceSettingsView, CategorySettingsView)
├── src-tauri/                            # Rust Tauri host & capabilities
├── scripts/                              # bump-version.mjs, check-core-boundary.mjs, tauri-cli.mjs
├── docs/                                 # Architecture, feature docs (focus-mode.md, chain-of-command.md), plans/, staging/, old-docs/
└── test/                                 # Vitest test suite
```

---

## 3. Core Architecture

### 3.1 Separation of Concerns

The app is structured into distinct layers:

- **App-level settings** — global config (`AppConfig`), not tied to workspaces
- **Workspace-level config** — local or cloud workspace definitions and audit logs
- **Category-level config** — category metadata, reusable `data.json`, reminders, templates, custom stages, and per-stage agents
- **Task-instance level** — lifecycle stages (default: `pending`, `active`, `paused`, `completed`, `archived`; customizable per category)
- **AI agent definitions** — per-stage and chat Markdown agents with YAML frontmatter tool declarations

### 3.2 Core Logic Boundary

Core logic (`src/core/`) must **never** touch the file system, Node APIs, or platform APIs directly (`scripts/check-core-boundary.mjs` enforces this). Storage, settings, credentials, LLM calls, and STT are reached only through injected ports (`src/core/ports.ts`).

### 3.3 Data Access & Domain Layer

- `AppDataManager` (`src/core/files/AppDataManager.ts`) routes to scoped File APIs (`AppFileApi`, `WorkspaceFileApi`, `CategoryFileApi`, `InstanceFileApi`) backed by `RoutingDataAccessLayer` (local `DataAccessApi` vs. cloud `RemoteDataAccessApi`).
- `App` (`src/core/domain/AppService.ts`) and its sub-services (`CategoryService`, `InstanceService`, `ReminderService`, `AgentService`) expose domain operations.
- `PipelineService` / `CachedPipelineService` (`src/core/service/`) orchestrate workflows, transitions, and LLM runners.

### 3.4 UI Pattern: Categorized Navigation + Search

Multi-section views (`SettingsView.vue`, `CategorySettingsView.vue`) use a four-part pattern:
1. **Registry** (`appSettingsRegistry.ts`, `categorySettingsRegistry.ts`) — `CategorizedNavItem[]` and `CategorizedSearchItem[]`
2. **Section components** (`frontend/src/components/settings/sections/*Section.vue`) — focused presentational sections
3. **`UiCategorizedNav.vue`** — sticky desktop sidebar, scrollable mobile tab bar, and instant multi-token search with per-category match counts
4. **Parent view** — owns state and renders the matching section inside `UiCategorizedNav`'s default slot

---

## 4. Theme System

### 4.1 Colors (CSS custom properties)
- `--bg` — background
- `--code-bg` — surface (code blocks, secondary panels)
- `--text` — primary text
- `--text-h` — heading text
- `--border` — dividers, card outlines, inputs
- `--accent` — primary highlight and interactive focus
- `--accent-bg` — hover/active tint
- `--accent-border` — border for accent elements

### 4.2 Presets (5 total in `src/core/config/theme.ts`)
| Preset | Label | Scheme |
|---|---|---|
| `light` | Default Light | light |
| `dark` | Default Dark | dark |
| `cobalt` | Cobalt Ink | light |
| `slate` | Slate & Ember | dark |
| `sand` | Warm Sand | light |

### 4.3 Theme State
- `ThemeConfig` — `name`, optional `colors` overrides, `radius`, `fontFamily`, `fontSize`, `density`, `padding`
- `ResolvedTheme` — fully resolved with `accentBorder`, `radius` scale, `fontFamily` stack, `spacing` scale
- Defaults: `DEFAULT_THEME_NAME = 'dark'`, `DEFAULT_RADIUS_PRESET = 'md'`, `DEFAULT_FONT_FAMILY = 'system'`, `DEFAULT_FONT_SIZE = 'md'`, `DEFAULT_DENSITY = 'comfortable'`, `DEFAULT_PADDING_SIZE = 'md'`

---

## 5. State Stores (`frontend/src/state/`)

| Store | Purpose |
|---|---|
| `appState.ts` | Facade composing settings, workspace, category, and integration state |
| `asyncState.ts` | Shared `createAsyncRunner()` and `toErrorMessage()` |
| `settingsState.ts` | App-level `AppConfig` loading, initialization, and saving |
| `workspaceState.ts` | Active workspace selection, addition, updating, and removal |
| `categoryState.ts` | Category listing and creation for the active workspace |
| `categoryOverviewState.ts` | Batched category overview / Kanban board loading and stage moves |
| `categorySettingsState.ts` | Category data, template, stages, and per-stage agent editing |
| `dashboardState.ts` | Batched dashboard data loading and derived counts |
| `focusState.ts` | Focus Mode session timer, voice triggers, and summary persistence |
| `integrationState.ts` | AI integrations, secrets, and model selection |
| `navigationState.ts` | Active view (`dashboard`, `category-overview`, `task-overview`, `focus`, `voice-test`, `settings`, `workspace-settings`, `category-settings`, `ai-queue`) and targets |
| `navigationHistory.ts` | In-app back/forward navigation history |
| `sidebarShellState.ts` | Responsive sidebar drawer open/collapsed state and `persistent_sidebar` preference |
| `sidebarState.ts` | Workspace/category sidebar tree state |
| `taskState.ts` | Stage-aware task loading, document updates, stage transitions, and deletion |
| `taskChatState.ts` & `chatState.ts` | Per-task AI chat history and messaging |
| `aiQueueState.ts` | AI job queue inspection and status updates |
| `cloudState.ts` | Cloud workspace connection testing and management |
| `themeState.ts` | Theme customization and saved custom theme presets |
| `sttState.ts` | Speech-to-text / voice dictation state |

---

## 6. Current Features

1. **Workspaces** — create, edit, delete local or cloud-synced workspaces
2. **Categories** — add/edit/delete categories; templates; custom stages; per-stage AI agents
3. **Tasks** — Kanban board, task lists, checklists, notes, timeline, reminders, stage transitions, deletion
4. **Chat** — per-task AI agent chat with tool calling and saved history
5. **Focus Mode** — hands-free, voice-first work sessions with deterministic timing and spoken/written summaries (see [docs/focus-mode.md](docs/focus-mode.md))
6. **AI Queue** — inspect and manage queued AI jobs
7. **Settings & Theme Editor** — 5 built-in presets, custom saved themes, typography/radius/padding controls, speech/STT settings, AI integrations
8. **Multi-Surface Access** — Tauri GUI (desktop & Android), Ink TUI (`npm run tui`), CLI (`npm run cli`), HTTP API (`npm run api`), and Cloud Workspace Server (`npm run cloud-server`)

---

## 7. Key Files for Reference

| File | Purpose |
|---|---|
| `src/core/config/theme.ts` | Theme types, 5 presets, resolution logic |
| `src/core/config/app-config.ts` | App-level configuration & zod schemas |
| `src/core/domain/AppService.ts` | Core `App` domain facade |
| `src/core/files/AppDataManager.ts` | Scoped File API factory |
| `src/core/service/pipeline-service.ts` | `PipelineService` orchestration |
| `src/tauri/composition.ts` | Tauri composition root (`createTauriApp`) |
| `src/node/composition.ts` | Node composition root (`createNodeApp`) |
| `frontend/src/config/appMeta.ts` | Central frontend branding metadata (`APP_META`) |
| `frontend/src/components/ui/UiAppShell.vue` | Reusable responsive app shell layout |
| `frontend/src/components/ui/UiSidebarDrawer.vue` | Reusable responsive sidebar drawer |
| `frontend/src/services/tauriApp.ts` | Frontend singleton wrapper (`getPipelineService`, `getCloudService`) |
| `frontend/src/services/theme.ts` | Applies resolved theme to `:root` CSS custom properties |
| `frontend/src/main.ts` | Frontend entry point |
| `frontend/src/App.vue` | Root component wiring all views |
| `frontend/src/components/settings/appSettingsRegistry.ts` | App settings registry for categorized nav |
| `frontend/src/components/settings/categorySettingsRegistry.ts` | Category settings registry for categorized nav |
| `frontend/src/components/ui/UiCategorizedNav.vue` | Categorized navigation & search component |
| `frontend/src/views/DashboardView.vue` | Workspace dashboard view |
| `frontend/src/views/FocusModeView.vue` | Focus Mode view |
