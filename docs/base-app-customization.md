# Base App Customization Guide

When you create a new Tauri + Web + Node application from this template, use this guide as a map of **what to customize** and **where to find it**.

---

## 1. App Identity, Branding & Icons

| What to Customize | Where to Go | Notes |
| --- | --- | --- |
| **Frontend app name & logo path** | `frontend/src/config/appMeta.ts` (`APP_META`) | Sets `name`, `logoSrc`, and `logoAlt` used by `AppSidebar.vue` and `BottomNavBar.vue`. |
| **Browser tab title & favicon** | `frontend/index.html` & `frontend/public/favicon.svg` | Update `<title>` and replace `favicon.svg` (or point `APP_META.logoSrc` to a new file in `frontend/public/`). |
| **Browser IndexedDB root** | `src/browser/composition.ts` (`BROWSER_APP_ROOT`) | Change `'app-template'` to your app's storage namespace. |
| **Desktop / Mobile window title & app ID** | `src-tauri/tauri.conf.json` | Update `productName`, `identifier`, and `app.windows[0].title`. |
| **Android app name** | `src-tauri/gen/android/app/src/main/res/values/strings.xml` | Update `app_name` and `title_activity_main` (or remove `gen/android` if desktop-only). |
| **Tauri / OS app icons** | `src-tauri/icons/` | Replace the PNG/ICO/ICNS assets (or regenerate them via `tauri icon`). |
| **Package names & version** | `package.json`, `frontend/package.json`, `src-tauri/Cargo.toml` | Update `"name"` and `"version"` (keep `scripts/bump-version.mjs` in sync if needed). |

---

## 2. Themes, Colours & Design Tokens

| What to Customize | Where to Go | Notes |
| --- | --- | --- |
| **Built-in theme presets & defaults** | `src/core/config/theme.ts` (`THEME_PRESETS`, `DEFAULT_THEME_NAME`) | Add, remove, or edit colour presets, radius scales, font families, font sizes, and spacing scales. |
| **Fallback CSS tokens** | `frontend/src/style.css` (`:root`, `@media (prefers-color-scheme: dark)`) | Controls initial CSS variables (`--bg`, `--code-bg`, `--text`, `--text-h`, `--border`, `--accent`, `--accent-bg`, `--accent-border`, `--danger`) before JS hydrates. |
| **Document CSS variable mapping** | `frontend/src/services/theme.ts` (`applyThemeToDocument`) | Maps `ResolvedTheme` fields onto `document.documentElement.style`. |
| **Theme persistence adapter** | `frontend/src/state/themeState.ts` (`ThemeStorageAdapter`, `setThemeStorageAdapter`) | Defaults to `settingsState.ts` (`AppConfig`). Override only if your app stores theme config elsewhere. |
| **Icon registry** | `frontend/src/services/icons.ts` (`AppIconName`) | Register additional FontAwesome / UI icon keys here; all views render icons through `components/common/AppIcon.vue`. |

---

## 3. App Shell, Navigation & Views

| What to Customize | Where to Go | Notes |
| --- | --- | --- |
| **Shell layout** | `frontend/src/components/ui/UiAppShell.vue` | Generic flex shell with `#sidebar`, `#banners`, default content, `#bottom-bar`, and `#overlays` slots. |
| **Sidebar drawer** | `frontend/src/components/ui/UiSidebarDrawer.vue` & `frontend/src/state/sidebarShellState.ts` | Generic responsive drawer (`min-width: 768px` persistent mode). Customize nav items in `frontend/src/components/sidebar/AppSidebar.vue`. |
| **Bottom navigation bar** | `frontend/src/components/sidebar/BottomNavBar.vue` | Accepts generic `BottomNavBreadcrumbItem[]`, `historyEntries`, `menuIconSrc`, and an `#actions` slot. |
| **Views & routes** | `frontend/src/state/navigationState.ts` (`ActiveView`) & `frontend/src/App.vue` | Add your app's views to `ActiveView` (`'home' \| 'chat' \| 'voice-test' \| 'settings'`) and `App.vue`. |
| **Demo screenshot dock** | `frontend/src/services/screenshot.ts` & `DemoScreenshotButton.vue` | Enabled when `VITE_DEMO_SCREENSHOT=true` in `.env`. |

---

## 4. Settings Page & Feature Sections

| What to Customize | Where to Go | Notes |
| --- | --- | --- |
| **Settings categories & search** | `frontend/src/components/settings/appSettingsRegistry.ts` | Add/remove categories in `APP_SETTINGS_CATEGORIES` (`ai`, `speech`, `sync`, `theme`, `advanced`) and search entries in `APP_SETTINGS_SEARCH_ITEMS`. |
| **Settings view composition** | `frontend/src/views/SettingsView.vue` | Pass `enabledCategories` and `defaultCategory` props, and render custom sections via the `#extra-sections` slot. |

---

## 5. AI Integration, Chat, Speech & Sync

| What to Customize | Where to Go | Notes |
| --- | --- | --- |
| **AI model & secret runtime** | `frontend/src/state/integrationState.ts` & `frontend/src/services/tauriApp.ts` | Uses `AppService` (`modelChoices`, `hasSecret`, `setSecret`, `deleteSecret`). Call `setAiProviderRuntime(...)` to override. |
| **Chat UI & streaming controller** | `frontend/src/state/chatState.ts` (`createChatController`, `ChatSessionAdapter`) & `frontend/src/views/ChatView.vue` | Implement a `ChatSessionAdapter` (`loadHistory`, `sendMessage`, `clearHistory`) and pass custom `ToolRegistry` tools to `service.chat()`. |
| **Speech (STT / TTS)** | `frontend/src/state/sttState.ts`, `frontend/src/services/tts.ts`, `frontend/src/services/nativeStt.ts` | Works out of the box across WebGPU/WASM Whisper, `whisper-rs`, `tauri-plugin-stt-api`, `sherpa-onnx-node`, Kokoro TTS, and Web Speech. |
| **E2EE Multi-Device Sync** | `src/core/sync/`, `src/sync-server/`, `frontend/src/state/syncState.ts` | Run `npm run sync-server` and configure in **Settings → Sync**. Use `service.getTrackedFs()` so writes/deletes are tracked automatically. |

---

## 6. Service Trunk & Platform Wiring

| What to Customize | Where to Go | Notes |
| --- | --- | --- |
| **Runtime compositions** | `frontend/src/services/tauriApp.ts`, `src/tauri/composition.ts`, `src/browser/composition.ts`, `src/node/composition.ts` | `getTauriApp()` / `getAppRuntime()` selects Tauri vs. Browser at runtime; `getAppService()` returns `AppService`. |
| **App config schema** | `src/core/config/app-config.ts` & `frontend/src/state/settingsState.ts` | Extend `AppConfig` and `emptyAppConfig()` with your app's top-level settings while preserving `theme`, `integrations`, `saved_themes`, `sync`, and `persistent_sidebar`. |
| **Platform capability checks** | `frontend/src/services/platform.ts` | Centralizes `isTauriRuntime`, `isAndroidPlatform`, `hasWebGpuSupport`, `canOpenLocalFolder`, and `supportsByokIntegrations`. |
