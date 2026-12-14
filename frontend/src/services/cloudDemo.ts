import { DEFAULT_CLOUD_DEMO_MODEL } from '@core/llm/cloud-demo.js';
import { isTauriRuntime } from '@/services/platform.js';

export interface CloudDemoConfig {
	baseUrl: string;
	defaultModel: string;
	turnstileSiteKey: string | null;
}

interface CachedSession {
	token: string;
	expiresAt: number;
}

interface TurnstileApi {
	render: (
		container: HTMLElement,
		options: {
			sitekey: string;
			size?: 'invisible' | 'compact' | 'normal';
			callback?: (token: string) => void;
			'error-callback'?: () => void;
			'expired-callback'?: () => void;
		},
	) => string;
	remove?: (widgetId: string) => void;
}

declare global {
	interface Window {
		turnstile?: TurnstileApi;
	}
}

const TURNSTILE_SCRIPT_SRC = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';

let cachedSession: CachedSession | null = null;
let turnstileScriptPromise: Promise<TurnstileApi> | null = null;

/**
 * Reads optional build-time Cloudflare Workers AI demo proxy configuration.
 * Always returns `null` inside the Tauri desktop/mobile runtime or when `VITE_DEMO_AI_URL` is unset.
 */
export function getCloudDemoConfig(): CloudDemoConfig | null {
	if (isTauriRuntime()) {
		return null;
	}
	const env = (import.meta as ImportMeta & { env?: Record<string, string | undefined> }).env;
	const rawUrl = env?.VITE_DEMO_AI_URL?.trim() ?? '';
	if (!rawUrl) {
		return null;
	}
	const rawModel = env?.VITE_DEMO_AI_MODEL?.trim() ?? '';
	const rawSiteKey = env?.VITE_DEMO_AI_TURNSTILE_SITE_KEY?.trim() ?? '';
	return {
		baseUrl: rawUrl.replace(/\/+$/, ''),
		defaultModel: rawModel || DEFAULT_CLOUD_DEMO_MODEL,
		turnstileSiteKey: rawSiteKey || null,
	};
}

/** Returns true when the hosted Cloud Demo AI fallback is enabled in this browser build. */
export function isCloudDemoAvailable(): boolean {
	return getCloudDemoConfig() !== null;
}

/** Clears any cached Turnstile session token (e.g. if the user switches away or retries). */
export function clearCloudDemoSession(): void {
	cachedSession = null;
}

function loadTurnstileScript(): Promise<TurnstileApi> {
	if (typeof window === 'undefined' || typeof document === 'undefined') {
		return Promise.reject(new Error('Turnstile is only available in a browser.'));
	}
	if (window.turnstile) {
		return Promise.resolve(window.turnstile);
	}
	if (!turnstileScriptPromise) {
		turnstileScriptPromise = new Promise<TurnstileApi>((resolve, reject) => {
			const existing = document.querySelector<HTMLScriptElement>(
				`script[src="${TURNSTILE_SCRIPT_SRC}"]`,
			);
			const onReady = () => {
				if (window.turnstile) {
					resolve(window.turnstile);
				} else {
					turnstileScriptPromise = null;
					reject(new Error('Cloudflare Turnstile failed to initialize.'));
				}
			};
			const onError = () => {
				turnstileScriptPromise = null;
				reject(new Error('Failed to load Cloudflare Turnstile verification script.'));
			};
			if (existing) {
				existing.addEventListener('load', onReady, { once: true });
				existing.addEventListener('error', onError, { once: true });
				return;
			}
			const script = document.createElement('script');
			script.src = TURNSTILE_SCRIPT_SRC;
			script.async = true;
			script.defer = true;
			script.addEventListener('load', onReady, { once: true });
			script.addEventListener('error', onError, { once: true });
			document.head.appendChild(script);
		});
	}
	return turnstileScriptPromise;
}

async function runTurnstileChallenge(siteKey: string): Promise<string> {
	const turnstile = await loadTurnstileScript();
	const container = document.createElement('div');
	container.style.position = 'fixed';
	container.style.bottom = '0';
	container.style.right = '0';
	container.style.zIndex = '-1';
	container.style.opacity = '0';
	container.style.pointerEvents = 'none';
	document.body.appendChild(container);

	let widgetId: string | null = null;
	try {
		return await new Promise<string>((resolve, reject) => {
			const timeout = window.setTimeout(() => {
				reject(new Error('Human verification timed out. Please try again.'));
			}, 20_000);
			widgetId = turnstile.render(container, {
				sitekey: siteKey,
				size: 'invisible',
				callback: (token: string) => {
					window.clearTimeout(timeout);
					resolve(token);
				},
				'error-callback': () => {
					window.clearTimeout(timeout);
					reject(new Error('Cloudflare Turnstile verification failed.'));
				},
				'expired-callback': () => {
					window.clearTimeout(timeout);
					reject(new Error('Verification token expired. Please retry.'));
				},
			});
		});
	} finally {
		if (widgetId && turnstile.remove) {
			try {
				turnstile.remove(widgetId);
			} catch {
				// Ignore cleanup errors.
			}
		}
		container.remove();
	}
}

/**
 * Returns a short-lived signed session token when Turnstile is enabled on the demo proxy,
 * or `null` when Turnstile is not configured.
 */
export async function getCloudDemoSessionToken(): Promise<string | null> {
	const config = getCloudDemoConfig();
	if (!config || !config.turnstileSiteKey) {
		return null;
	}
	if (cachedSession && Date.now() < cachedSession.expiresAt) {
		return cachedSession.token;
	}
	const turnstileToken = await runTurnstileChallenge(config.turnstileSiteKey);
	const response = await fetch(`${config.baseUrl}/auth/session`, {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify({ turnstileToken }),
	});
	if (!response.ok) {
		throw new Error(`Cloud Demo AI verification failed (HTTP ${response.status}).`);
	}
	const body = (await response.json()) as { token?: string; expiresIn?: number };
	if (!body.token) {
		throw new Error('Cloud Demo AI proxy did not return a session token.');
	}
	const ttlMs = Math.max(30_000, ((body.expiresIn ?? 1800) - 60) * 1000);
	cachedSession = {
		token: body.token,
		expiresAt: Date.now() + ttlMs,
	};
	return cachedSession.token;
}
