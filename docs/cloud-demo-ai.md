# Cloud Demo AI (Cloudflare Workers AI) Integration Guide

This document describes the secure, opt-in **Cloud Demo AI** integration implemented in `briefing` for low-spec web-demo devices, how to deploy it on Cloudflare's free tier, and the exact file-by-file blueprint for replicating it in sibling template apps such as **`prepbench`**.

---

## 1. Architecture & Security Model

```text
Browser Web Demo (GitHub Pages, no secrets)
  │  POST /v1/chat/completions  (optional X-Demo-Session header)
  ▼
Cloudflare Worker Proxy (workers/demo-ai-proxy)
  ├─ Strict CORS allowlist (ALLOWED_ORIGINS)
  ├─ Optional Turnstile + HMAC-SHA256 session verification
  ├─ Per-IP rate limiting (native RATE_LIMITER binding)
  ├─ Bounded body read (MAX_BODY_BYTES), message count & max_tokens clamp
  ├─ Strict model allowlist (ALLOWED_MODELS)
  ├─ Zero prompt / payload / raw-IP logging
  ▼
Cloudflare Workers AI (native `env.AI` binding — zero API tokens)
```

### Why This Is Safe & Cost-Controlled
- **No Cloudflare API key in the browser (or Worker)**: The Worker invokes Workers AI through its native `env.AI` binding.
- **Browser BYOK guardrails remain intact**: `cloud-demo` is a dedicated keyless `LlmBackend` (`'in-browser' | 'cloud-demo'`). Arbitrary `'http'` / BYOK endpoints and API keys remain blocked in browser mode (`supportsByokIntegrations() === false`).
- **Hard \$0 cap on Workers Free plan**: On Cloudflare's Workers Free plan, the **10,000 Neurons/day** allowance (resets at `00:00 UTC`) is a hard ceiling. When exhausted, the Worker returns `429` (`code: "daily_quota_exceeded"`), and the browser client surfaces a friendly quota message. *(Note: On a Workers Paid plan, usage past 10,000 Neurons/day incurs pay-as-you-go overages unless you deploy the demo on a separate Free account.)*
- **Explicit user opt-in & transparency**: Cloud Demo AI is never enabled by default. Users must check an explicit privacy acknowledgement in **Easy AI Setup**, and a persistent `UiBanner` appears in the chat workspace whenever Cloud Demo AI is active with a one-click button to switch back to local In-Browser AI.
- **Hidden when unconfigured**: If `VITE_DEMO_AI_URL` is not set at build time (or when running in Tauri desktop/mobile), the Cloud Demo AI backend and UI are completely hidden.

---

## 2. Deployment Guide (Cloudflare Worker + GitHub Pages)

### Step A: Configure & Deploy the Worker
1. Open `workers/demo-ai-proxy/wrangler.jsonc` and set `ALLOWED_ORIGINS` to your GitHub Pages origin (plus localhost if testing locally):
   ```jsonc
   "ALLOWED_ORIGINS": "https://<your-github-username>.github.io,http://localhost:5173"
   ```
2. *(Optional, recommended for public traffic)* Uncomment the `ratelimits` block in `workers/demo-ai-proxy/wrangler.jsonc` to attach Cloudflare's native per-IP rate limiter.
3. Install dependencies and deploy:
   ```bash
   cd workers/demo-ai-proxy
   npm install
   npx wrangler login
   npx wrangler deploy
   ```
   Copy the deployed Worker URL, e.g. `https://briefing-demo-ai-proxy.<your-subdomain>.workers.dev`.

### Step B: Optional Cloudflare Turnstile Bot Protection
If you want to prevent automated `curl`/script abuse:
1. Create a free Turnstile widget in the Cloudflare Dashboard (Widget Mode: **Managed** or **Invisible**) for `<your-github-username>.github.io`.
2. Set the Worker secrets:
   ```bash
   cd workers/demo-ai-proxy
   npx wrangler secret put TURNSTILE_SECRET_KEY
   npx wrangler secret put SESSION_SIGNING_SECRET   # any random 32+ char string
   ```
3. Add `VITE_DEMO_AI_TURNSTILE_SITE_KEY` as a GitHub Actions Repository Variable (Step C).

### Step C: Enable in GitHub Pages Workflow
In your GitHub repository → **Settings → Secrets and variables → Actions → Variables**, add:
- `VITE_DEMO_AI_URL` = `https://briefing-demo-ai-proxy.<your-subdomain>.workers.dev`
- `VITE_DEMO_AI_MODEL` *(optional)* = `@cf/meta/llama-3.1-8b-instruct-fast`
- `VITE_DEMO_AI_TURNSTILE_SITE_KEY` *(optional, if Turnstile enabled)* = your Turnstile site key

Push to `main` (or trigger the `Deploy to GitHub Pages` workflow).

---

## 3. File-by-File Porting Checklist (for `prepbench`)

Because `prepbench` shares the same host-agnostic template structure (`src/core/`, `src/browser/`, `frontend/src/`), porting this integration requires the following exact changes:

### Core (`src/core/` — host-agnostic, passes `npm run check:boundary`)
1. `src/core/llm/backend.ts`
   - Add `'cloud-demo'` to `LLM_BACKENDS`.
   - Export `isKeylessLlmBackend(backend)` returning `true` for `'in-browser' | 'cloud-demo'`.
2. `src/core/llm/cloud-demo.ts` *(new file)*
   - Export `CLOUD_DEMO_INTEGRATION_ID`, `DEFAULT_CLOUD_DEMO_MODEL`, and `CLOUD_DEMO_MODEL_PRESETS`.
3. `src/core/config/app-config.ts`
   - Update `integrationSchema` `.superRefine(...)` to use `!isKeylessLlmBackend(integration.backend)`.
4. `src/core/service/app-service.ts`
   - Update both `modelChoices()` and `chat()` to check `!isKeylessLlmBackend(agent.backend)` before requiring `baseUrl`.
5. `src/core/llm/local/advisor.ts`
   - Update `describeModel()` to recognize `CLOUD_DEMO_MODEL_PRESETS` (label, `0 MB` cloud hosted, summary).

### Browser Host (`src/browser/`)
6. `src/browser/llm/cloud-demo-client.ts` *(new file)*
   - Implement `BrowserCloudDemoLlmClient` (`LlmClient`) with OpenAI-compatible SSE streaming + non-streaming JSON tool call parsing, optional `X-Demo-Session` header, timeout/abort handling, and friendly `429`/`413`/`401` error messages.
7. `src/browser/llm/index.ts`
   - Export `createCloudDemoLlmClient`, `BrowserCloudDemoLlmClient`, and `CloudDemoClientOptions`.
8. `src/browser/composition.ts`
   - Accept optional `BrowserAppOptions` (`cloudDemo?: (CloudDemoClientOptions & { defaultModel?: string }) | null`) in `createBrowserApp()`.
   - Register `'cloud-demo'` in `RoutingLlmClient` only when `cloudDemo?.baseUrl` is configured.
   - Update `ensureDefaultBrowserIntegration()` to auto-provision the `'cloud-demo'` integration alongside `'in-browser'` when `cloudDemoEnabled` is `true` (keeping `'in-browser'` selected by default unless `'cloud-demo'` is already selected).

### Frontend (`frontend/src/`)
9. `frontend/src/services/cloudDemo.ts` *(new file)*
   - Read `VITE_DEMO_AI_URL`, `VITE_DEMO_AI_MODEL`, and `VITE_DEMO_AI_TURNSTILE_SITE_KEY` (returning `null` in Tauri runtime or when unset).
   - Provide optional Turnstile script loader + `/auth/session` token exchange (`getCloudDemoSessionToken()`).
10. `frontend/src/services/tauriApp.ts`
    - Pass `getCloudDemoConfig()` into `createBrowserApp({ cloudDemo: ... })`.
11. `frontend/src/state/integrationState.ts` & `frontend/src/state/briefingState.ts`
    - Use `isKeylessLlmBackend(backend)` in `normalizeIntegration()` and any background summary/AI checks (`briefingState.ts`) so `'cloud-demo'` does not require `baseUrl`.
    - Permit `'cloud-demo'` in browser mode only when `isCloudDemoAvailable()` is `true` (and no `apiKey` is supplied).
12. `frontend/src/components/settings/IntegrationForm.vue` & `IntegrationList.vue`
    - Add `'cloud-demo'` backend label, model preset dropdown, and hide base URL / API key fields using `isKeylessLlmBackend`.
13. `frontend/src/components/common/EasyAiSetupModal.vue`
    - Add optional `cloudDemoAvailable` and `cloudDemoDefaultModel` props and `enableCloudDemo` emit.
    - Render the opt-in **Cloud Demo AI (Low-Spec Fallback)** card with a `UiBanner` privacy/quota disclaimer and consent checkbox.
14. `frontend/src/state/cloudDemoBannerState.ts` *(new file)*
    - Persisted `localStorage` dismissal state (`<app>.cloud_demo_banner_dismissed`) for the Cloud Demo AI chat notice banner.
15. `frontend/src/App.vue` & `frontend/src/components/chat/AiChatWorkspace.vue`
    - Pass `cloudDemoConfig` props to `EasyAiSetupModal` and handle `@enable-cloud-demo`.
    - Display a dismissible `UiBanner` in `AiChatWorkspace.vue` whenever `backend === 'cloud-demo'` is active (remembering dismissal via `useCloudDemoBannerState()`), with a quick **Switch to Local AI** button.

### Worker, CI & Tests
15. `workers/demo-ai-proxy/` *(new directory: `wrangler.jsonc`, `package.json`, `tsconfig.json`, `src/index.ts`)*
    - Rename `"name"` in `wrangler.jsonc` to `prepbench-demo-ai-proxy` and update `ALLOWED_ORIGINS`.
16. `.github/workflows/deploy.yml`
    - Pass `VITE_DEMO_AI_URL`, `VITE_DEMO_AI_MODEL`, and `VITE_DEMO_AI_TURNSTILE_SITE_KEY` from `${{ vars.* }}` to the frontend build step.
17. Unit tests:
    - `src/browser/llm/cloud-demo-client.test.ts`
    - `test/demo-ai-proxy.test.ts`
18. Verify:
    - `npm run typecheck`
    - `npm test`
    - `npm run build --workspace=frontend`
