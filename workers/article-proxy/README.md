# Stateless Article Proxy (Cloudflare Worker)

Stateless CORS + Readability pre-filter proxy for the web demo.

## Security & Privacy Guardrails

- **SSRF Protection:** Allows only `http://` and `https://` URLs; blocks `localhost`, loopback, link-local (`169.254.0.0/16`), private IPv4/IPv6 ranges, embedded credentials, and unsafe redirect targets.
- **CORS Origin Lock:** Only origins listed in `ALLOWED_ORIGINS` are permitted.
- **Rate Limiting:** Enforces per-IP request limits (`RATE_LIMIT_PER_MIN`).
- **Content & Size Limits:** Accepts only `text/html`, `application/xhtml+xml`, and `text/plain` up to 3 MB, and strips `<script>`, `<style>`, `<noscript>`, `<iframe>`, `<object>`, and `<embed>` via `HTMLRewriter`.
- **Zero Storage:** Does not log URLs, IPs, or response bodies.

## Deploy

```bash
cd workers/article-proxy
npx wrangler deploy
```

Then set `VITE_ARTICLE_PROXY_URL` in the web demo build environment to your deployed Worker URL (e.g. `https://article-proxy.<your-subdomain>.workers.dev`).
