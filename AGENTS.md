# AGENTS.md

This file serves as the primary reference for AI agents operating within this **App Template** repository, providing guidelines, architectural boundaries, and UI conventions for building local-first Tauri + Web + Node applications.

## App Purpose

This repository is a reusable **local-first application starter** combining:
- A host-agnostic TypeScript core (`src/core/`)
- Platform adapters for **Tauri v2** (`src/tauri/`, `src-tauri/`), **Browser/IndexedDB** (`src/browser/`), and **Node.js** (`src/node/`)
- A token-driven **Vue 3 + Tailwind CSS v4** frontend (`frontend/`) with standardized `Ui*` primitives and a live theme editor
- Hybrid **AI chat & tool calling** (OpenAI-compatible BYOK + in-browser WebGPU inference)
- Cross-platform **STT/TTS speech**, **notifications/reminders**, and optional **E2EE multi-device sync** (`src/core/sync/` + `src/sync-server/`)

## Data Access Pattern

Core logic (`src/core/`) must never touch the file system, paths, or platform APIs directly. Storage is reached only through host-agnostic ports defined in `src/core/ports.ts`, allowing apps built on this template to swap storage backends (Tauri FS, Browser IndexedDB, Node FS, or SQLite) without changing core logic.

- Storage and platform capabilities are injected via `src/core/ports.ts`:
  - `FileSystemInterface`, `FolderInspector`, `SettingsStore`, `CredentialStore`, `LlmClient`, `SttClient`, `NativeSttAdapter`, `NotificationPlatformAdapter`.
- `src/core/service/app-service.ts` (`AppService`) wires `AppConfigStore`, `CredentialStore`, `LlmClient`, `SttClient`, `FileSystemInterface`, `FolderInspector`, and `SyncEngine` (`getTrackedFs()`, `syncNow()`).
- New app domains should add their own `FileApi` / `DomainService` modules in `src/core/` on top of `FileSystemInterface` (with Zod validation), rather than leaking raw platform paths into UI or domain logic.
- Platform-specific code lives in `src/tauri/`, `src/browser/`, `src/node/`, `src-tauri/`, and `src/sync-server/`.
- `scripts/check-core-boundary.mjs` (run by `npm run typecheck`) enforces that `src/core/` does not import `node:*`, `dotenv`, or use `process`, `import.meta`, `Buffer`, or raw `JSON.parse`.

## UI Direction

Maintain clear separation between app-level shell/settings concerns and any domain features you add on top of the template.

### Basic UI Concerns

The essential concerns for any UI development are:

- Composable layouts
- Atomic, reusable components
- Consistent, reusable state management
- Dedicated wrappers around all external dependencies and APIs
- Dedicated error handling and logging mechanisms
- Dedicated (preferably class-based) handlers for any module-level logic
- Clear separation of concerns between app-level, workspace-level, category-level, and task-instance-level logic and data
- Clear documentation at every relevant level of the app file structure
- Consistent naming for files, directories, components, and props to enhance readability and maintainability

### Advanced UI Concerns

- State management must be kept in dedicated files/modules, so that it is very clear that they are managing *state* and not *UI logic*. There must be dumb components which are purely presentational and do not contain any state management logic themselves, and higher-order components that handle the orchestration of state and pass it down to the presentational components as props.
- All style concerns must be defined as centrally as possible, with components implementing the app-level styling consistently. App-level styling must be configurable through a theme editor. It must apply to all components, taking care to ensure that dumb components do not access app state directly.
- Components must be designed to be easily testable in isolation, with clear boundaries between their internal logic, state management, and external dependencies. This ensures that each component can be reliably verified and maintained independently of the rest of the application.
- Any side effects, such as API calls or interactions with external services, must be encapsulated within dedicated modules or hooks, ensuring that components remain pure and predictable.
- All components and modules must adhere to a clear and consistent interface, with well-defined input and output contracts, to facilitate maintainability, scalability, and ease of integration within the larger application architecture.
- Any shared utilities, constants, or helper functions must be centralized and documented, ensuring that they are easily discoverable and consistently used across the application to avoid duplication and inconsistencies.
- Performance considerations must be taken into account at both the component and application levels, with careful attention to rendering efficiency, memoization of expensive computations, and avoidance of unnecessary re-renders to maintain a responsive and performant user interface.
- Security must be taken into account at both the component and application levels, with careful handling of sensitive data, proper validation and sanitization of user inputs, and adherence to best practices for secure coding to protect the application and its users from potential vulnerabilities.

### Theme Tokens & Standardized UI Components

All frontend views and feature components must use the centralized theme tokens and standardized UI primitives instead of hardcoding colours, border radii, fonts, font sizes, or spacing.

- **Theme Configuration & Tokens**:
  - Defined in `src/core/config/theme.ts` and validated in `src/core/config/app-config.ts`.
  - Applied live to `:root` CSS custom properties by `frontend/src/services/theme.ts` and mapped into Tailwind `@theme inline` in `frontend/src/style.css`.
  - **Colours**: `--bg`, `--code-bg` (surface), `--text`, `--text-h` (heading), `--border`, `--accent`, `--accent-bg` (hover), `--accent-border`, `--danger`, `--danger-bg`, `--danger-border`.
  - **Border Radius**: `--radius-sm`, `--radius-md`, `--radius-lg`, `--radius-pill` (customizable via `theme.radius`: `'none' | 'sm' | 'md' | 'lg' | 'xl'`).
  - **Typography**: `--sans`, `--heading`, `--mono`, `--font-size-base` (customizable via `theme.fontFamily` and `theme.fontSize`).
  - **Spacing / Padding**: `--pad`, `--space-xs`, `--space-sm`, `--space-md`, `--space-lg`, `--space-xl` (customizable via `theme.padding`: `'xs' | 'sm' | 'md' | 'lg' | 'xl'`, or legacy `theme.density`).
- **Standardized UI Primitives (`frontend/src/components/ui/`)**:
  - `UiAppShell.vue`: Responsive flex shell with `#sidebar`, `#banners`, default content, `#bottom-bar`, and `#overlays` slots.
  - `UiSidebarDrawer.vue`: Responsive sidebar drawer supporting mobile overlay and persistent desktop modes.
  - `UiButton.vue`: Standard button (`variant`: `'primary' | 'secondary' | 'ghost' | 'danger'`, `size`: `'sm' | 'md'`, optional `icon` and `loading`).
  - `UiHeading.vue`: Section/page heading (`level`: `1 | 2 | 3 | 4`, optional `subtitle`).
  - `UiPageHeader.vue`: Unified page header with title, subtitle, back navigation, and `PageHeaderAction[]` action buttons.
  - `UiInput.vue`, `UiSelect.vue`, `UiTextarea.vue`: Form controls with optional `label` and `error` display.
  - `UiModal.vue`: Accessible teleported dialog with backdrop, `Escape` handling, header close button, and `#footer` slot.
  - `UiTooltip.vue`: Hover/focus-visible tooltip (`text`, `position`: `'top' | 'bottom' | 'left' | 'right'`).
  - `UiBanner.vue`: Notification/alert banner (`variant`: `'info' | 'success' | 'warning' | 'error'`, optional `dismissible`).
  - `UiBadge.vue`: Pill badge (`variant`: `'default' | 'accent'`).
  - `UiProgressBar.vue`: Themed progress bar (`value`: `0–100` or `null` for indeterminate, optional `label`).
  - `UiCard.vue`: Themed container (`padding`: `'sm' | 'md' | 'lg'`).
  - `UiTabs.vue`: Tabbed switcher component.
  - `UiActionMenu.vue`: Overflow/contextual action menu.
  - `UiCategorizedNav.vue`: Responsive sidebar/tab navigation container with built-in search (`categorizedNav.ts` types and filtering helpers).
- **Iconography**: Always render icons via `AppIcon.vue` (`frontend/src/components/common/AppIcon.vue`) with named keys from `frontend/src/services/icons.ts` rather than inline SVGs or raw FontAwesome imports.
- **Rule for New UI**: Never introduce raw `<button>`, `<input>`, `<select>`, `<textarea>`, or custom modal overlays in feature views when a `Ui*` primitive fits, and never hardcode hex colours or pixel radii/spacing where a CSS custom property exists.

### Repeatable Categorized Navigation & Search Pattern

When a view grows too large or mixes distinct configuration categories (as in `SettingsView.vue`), apply this four-part pattern:

1. **Registry (`*Registry.ts`)**: Define `CategorizedNavItem[]` (top-level categories with `id`, `label`, `icon`, `description`, `keywords`) and `CategorizedSearchItem[]` (granular searchable options mapped via `categoryId`) in a dedicated TypeScript module (e.g., `frontend/src/components/settings/appSettingsRegistry.ts`, `frontend/src/components/settings/categorySettingsRegistry.ts`).
2. **Presentational Section Components (`sections/*Section.vue`)**: Split each category's UI into a focused component that accepts domain props and emits events without owning global state.
3. **Navigation & Search Container (`UiCategorizedNav.vue`)**: Wrap the sections in `UiCategorizedNav` bound to `activeCategory`, passing `:categories` and `:search-items`. It provides a sticky desktop sidebar, a horizontally scrollable mobile tab bar (`< 768px`), and instant multi-token search with per-category match counts and jump-to-category results.
4. **Orchestrating View**: The parent view (`*View.vue`) owns state composable calls, holds `activeCategory`, and renders the matching section component inside `UiCategorizedNav`'s default slot.
