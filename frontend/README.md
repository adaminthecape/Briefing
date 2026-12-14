# Frontend Architecture & Conventions

This document defines the rules for building Vue components, composables, and types in `frontend/`. It complements the root [AGENTS.md](../AGENTS.md).

---

## Directory Structure

```text
frontend/src/
├── App.vue                    # Root shell: initializes app/theme state, sidebar, breadcrumbs, and active view
├── main.ts                    # App entry point and Tauri/Browser service provider setup
├── style.css                  # Central CSS custom properties, Tailwind @theme inline mappings, and base styles
├── components/
│   ├── ui/                    # Standardized UI primitives (UiAppShell, UiSidebarDrawer, UiButton, UiCard, UiPageHeader, UiTabs, UiActionMenu, UiCategorizedNav, UiModal, etc.)
│   ├── common/                # Shared domain-agnostic components (AppIcon, ConfirmDialog, DemoScreenshotButton, ErrorBanner, MarkdownViewer, AiModelPicker)
│   ├── sidebar/               # Responsive sidebar (AppSidebar), BottomNavBar, SidebarAiPicker, SidebarModelLoad
│   ├── chat/                  # AI chat panel, message list, message bubbles, and composer
│   ├── speech/                # Voice dictation input component
│   ├── theme/                 # Theme preset picker, color editor, and style editor
│   └── settings/              # App settings UI, appSettingsRegistry.ts, and sections/ (AI, Speech, Sync, Theme, Advanced)
├── config/
│   └── appMeta.ts             # Central branding metadata (APP_META: name, logoSrc, logoAlt)
├── services/
│   ├── tauriApp.ts            # Singleton AppRuntime wrapper (getTauriApp, getAppRuntime, getAppService, provideTauriApp, useTauriApp)
│   ├── theme.ts               # Live application of ThemeConfig tokens to :root CSS custom properties
│   ├── icons.ts               # Named icon registry consumed by AppIcon.vue
│   ├── platform.ts            # Platform capability checks (Tauri, Android, WebGPU, BYOK)
│   ├── audioRecorder.ts       # Audio capture for voice dictation
│   ├── browserTts.ts          # In-browser Kokoro TTS manager (WebGPU/WASM via Web Worker)
│   ├── browserTts.worker.ts   # Background Web Worker running kokoro-js TTS inference
│   ├── fileTransfer.ts        # JSON/file import & export helpers
│   ├── nativeStt.ts           # Native speech-to-text router
│   ├── notifications.ts       # Notification router and browser notification adapter
│   ├── screenshot.ts          # Demo screenshot capture helper (gated by VITE_DEMO_SCREENSHOT)
│   ├── tts.ts                 # Text-to-speech playback wrapper
│   └── wakeLock.ts            # Screen Wake Lock helper
├── state/                     # Modular state composables (appState, chatState, integrationState, modelLoadState, navigationHistory, navigationState, settingsState, sidebarShellState, sttState, syncState, themeState)
├── types/                     # UI-only view-model types (chat.ts)
└── views/                     # Container views (HomeView, ChatView, VoiceModelTestView, SettingsView)
```

---

## 1. Component Rules

### Standardized UI Primitives (`src/components/ui/` & `AppIcon.vue`)
- **Use `Ui*` primitives**: Use `UiAppShell`, `UiSidebarDrawer`, `UiButton`, `UiCard`, `UiPageHeader`, `UiTabs`, `UiActionMenu`, `UiCategorizedNav`, `UiModal`, `UiInput`, `UiSelect`, `UiTextarea`, `UiBadge`, `UiBanner`, `UiHeading`, and `UiTooltip` instead of raw `<button>`, `<input>`, `<select>`, `<textarea>`, or custom modal overlays in feature views.
- **Unified page headers**: Views and top-level settings pages use `UiPageHeader.vue`, declaring header buttons as `PageHeaderAction[]` data.
- **Centralized icons**: Render all icons via `AppIcon.vue` using named keys from `src/services/icons.ts` rather than inline SVGs or raw FontAwesome imports.
- **Categorized navigation & search**: Large multi-section views (such as `SettingsView.vue`) follow the four-part pattern: a `*Registry.ts` module defining `CategorizedNavItem[]` and `CategorizedSearchItem[]`, presentational `sections/*Section.vue` components, `UiCategorizedNav.vue`, and an orchestrating view.

### Dumb Display Components (`src/components/**`)
- **Purely presentational**: Receive data via `defineProps` and communicate user actions via `defineEmits`.
- **No direct state or service access**: Never import from `@/state/*`, `@/services/*`, or `@core/domain/*` inside a dumb component. Only type imports (e.g., `import type { WorkspaceConfig } from '@core/config/app-config.js'`) are allowed.
- **Single purpose & reusable**: Extract repeated layout or UI patterns into `src/components/ui/` or `src/components/common/` rather than duplicating markup and styles across components.
- **Local form state only**: Ephemeral UI state such as form field bindings belongs in the component; persisted domain state belongs in `src/state/`.
- **Script setup & TypeScript**: Use `<script setup lang="ts">` with typed `defineProps<{ ... }>()` and `defineEmits<{ ... }>()`.

### Container Views (`src/views/**`) & `App.vue`
- **Orchestration only**: Views (`DashboardView`, `CategoryOverviewView`, `TaskOverviewView`, `FocusModeView`, `VoiceModelTestView`, `AiQueueView`, `SettingsView`, `WorkspaceSettingsView`, `CategorySettingsView`) connect composables from `src/state/` to dumb display components, passing props down and handling emitted events.
- **Minimal markup & styling**: Keep layout wrappers and view-level grids in views; delegate item rendering, forms, banners, and cards to dumb components.
- **Explicit lifecycle loading**: Trigger initial data loads in `onMounted` (or target watchers) via composable actions (e.g., `loadDashboard()`, `loadAppSettings()`).

---

## 2. Composable & State Rules (`src/state/`)

- **One concern per module**: Keep each composable small and focused on a single domain slice:
  - `asyncState.ts`: Shared `createAsyncRunner()` and `toErrorMessage()` for `loading` and `error` tracking.
  - `settingsState.ts`: App-level `AppConfig` loading, initialization state, and saving.
  - `workspaceState.ts`: Active workspace selection, addition, updating, and removal.
  - `categoryState.ts`: Category listing and creation for the active workspace.
  - `integrationState.ts`: AI integration configuration, secrets, model selection, and overridable `AiProviderRuntime`.
  - `appState.ts`: Thin facade composing `settingsState`, `workspaceState`, `categoryState`, and `integrationState` for views.
  - `navigationState.ts`: View switching (`'dashboard' | 'category-overview' | 'task-overview' | 'focus' | 'voice-test' | 'settings' | 'workspace-settings' | 'category-settings' | 'ai-queue'`) and stage-aware navigation targets (`CategoryTarget`, `TaskTarget`).
  - `navigationHistory.ts`: In-app back/forward navigation history stack.
  - `sidebarShellState.ts`: Responsive drawer open/collapsed state and `persistent_sidebar` preference.
  - `sidebarState.ts`: Workspace/category sidebar tree state.
  - `dashboardState.ts`: Batched dashboard data loading, derived counts, and UI state.
  - `categoryOverviewState.ts`: Batched category overview/Kanban board loading and stage moves.
  - `categorySettingsState.ts`: Category data, template, and per-stage agent editing.
  - `focusState.ts`: Focus Mode session lifecycle, deterministic timer, voice trigger classification, and summary persistence.
  - `taskState.ts`: Stage-aware task loading, document updates, stage transitions, and task deletion (`deleteTask`).
  - `taskChatState.ts` & `chatState.ts`: Per-task AI chat history, messaging, and streaming/submission state.
  - `aiQueueState.ts`: AI job queue inspection and status updates.
  - `cloudState.ts`: Cloud workspace connection testing and management.
  - `themeState.ts`: Theme customization, saved custom theme presets, and pluggable `ThemeStorageAdapter`.
  - `sttState.ts`: Speech-to-text / voice dictation state.
- **No duplicated async boilerplate**: Always use `createAsyncRunner()` from `@/state/asyncState.js` instead of writing inline `try / catch / finally` loading and error blocks.
- **Compose instead of duplicating**: Higher-level composables (such as `appState.ts` and `dashboardState.ts`) compose lower-level composables rather than re-implementing storage or selection logic.
- **Readonly state exports**: Expose state via `readonly(...)` or `computed(...)` from `use*State()` functions; mutations happen only inside named action functions in the same module.
- **Service boundary**: All backend calls go through `@/services/tauriApp.ts` (`getTauriApp()`, `getPipelineService()`, `getCloudService()`), never directly to `@tauri-apps/*` or filesystem APIs from components or state modules.

---

## 3. Type Rules

- **Reuse `@core` types directly**: Never redefine backend shapes in `frontend/`. Import domain and config types directly from `@core/...` (e.g., `AppConfig`, `WorkspaceConfig`, `CategoryMetadata`, `CategoryDocuments`, `Stage`).
- **Extend `@core` types when adding UI-only fields**: For example, `NewWorkspaceInput extends WorkspaceConfig` in `workspaceState.ts`.
- **Keep `src/types/` strictly for UI view models**: Only define types in `src/types/` that represent presentation concepts not modeled in `@core` (such as `DashboardCounts` or `CategoryCardItem` in `src/types/dashboard.ts`), and still reference `@core` primitives (like `Stage`) for shared fields.

---

## 4. Styling Rules

- **Use central theme tokens**: Reference the CSS custom properties defined in `src/style.css` (mapped into Tailwind `@theme inline` and updated live by `src/services/theme.ts`) rather than hardcoding colors, fonts, radii, or spacing:
  - **Colours**: `--bg`, `--code-bg` (surface), `--text`, `--text-h` (heading), `--border`, `--accent`, `--accent-bg`, `--accent-border`.
  - **Radii**: `--radius-sm`, `--radius-md`, `--radius-lg`, `--radius-pill`.
  - **Spacing**: `--pad`, `--space-xs`, `--space-sm`, `--space-md`, `--space-lg`, `--space-xl`.
  - **Typography**: `--sans`, `--heading`, `--mono`, `--font-size-base`.
- **Scoped component styles**: Keep component styles `<style scoped>` so styles never leak across components.
- **Shared visual patterns become shared components**: If two components share the same visual container, header, or banner styling, extract or reuse a `Ui*` / `common/` component rather than copying CSS.
