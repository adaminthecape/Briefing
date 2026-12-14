import { describe, expect, it, vi } from 'vitest';
import { extractArticleInNode } from '../src/node/article/extractor.js';
import { isBlockedHostname, validateTargetUrl } from '../workers/article-proxy/src/ssrf.js';
import { resolveCorsOrigin } from '../workers/article-proxy/src/index.js';
import { BriefingTtsPlayer } from '../frontend/src/services/briefingPlayer.js';

vi.mock('../frontend/src/services/tauriApp.js', () => ({
	getAppService: vi.fn(),
}));

const { isHttpUrl } = await import('../frontend/src/state/briefingState.js');

describe('article-proxy SSRF & CORS guardrails', () => {
	it('allows public http and https URLs', () => {
		const res = validateTargetUrl('https://example.com/articles/local-first');
		expect(res.ok).toBe(true);
		if (res.ok) {
			expect(res.url.hostname).toBe('example.com');
		}
	});

	it('blocks non-http protocols and embedded credentials', () => {
		expect(validateTargetUrl('file:///etc/passwd').ok).toBe(false);
		expect(validateTargetUrl('ftp://example.com/file').ok).toBe(false);
		expect(validateTargetUrl('javascript:alert(1)').ok).toBe(false);
		expect(validateTargetUrl('https://user:pass@example.com/').ok).toBe(false);
	});

	it('blocks localhost, loopback, link-local, and private IPv4/IPv6 ranges', () => {
		const blockedHosts = [
			'localhost',
			'sub.localhost',
			'127.0.0.1',
			'127.0.1.1',
			'169.254.169.254',
			'10.0.0.5',
			'172.16.0.1',
			'172.31.255.254',
			'192.168.1.1',
			'100.64.0.1',
			'0.0.0.0',
			'metadata.google.internal',
			'printer.local',
			'[::1]',
			'[fe80::1]',
			'[fc00::1]',
			'[fd12:3456::1]',
			'[::ffff:127.0.0.1]',
		];
		for (const host of blockedHosts) {
			expect(isBlockedHostname(host), `expected ${host} to be blocked`).toBe(true);
			expect(validateTargetUrl(`http://${host}/test`).ok).toBe(false);
		}
	});

	it('locks CORS strictly to configured origins', () => {
		const allowed = 'https://briefing.pages.dev, http://localhost:3161';
		expect(resolveCorsOrigin('https://briefing.pages.dev', allowed)).toBe(
			'https://briefing.pages.dev',
		);
		expect(resolveCorsOrigin('http://localhost:3161', allowed)).toBe('http://localhost:3161');
		expect(resolveCorsOrigin('https://evil.example.com', allowed)).toBeNull();
		expect(resolveCorsOrigin(null, allowed)).toBeNull();
	});
});

describe('Readability & DOMPurify extraction', () => {
	it('extracts readable sections and strips scripts/XSS', () => {
		const html = `
			<!doctype html>
			<html>
				<head><title>Local-First Software</title></head>
				<body>
					<nav>Home | About | Login</nav>
					<article>
						<h1>Local-First Software</h1>
						<p>Local-first apps keep data on your device first and sync securely when online.</p>
						<h2>Why It Matters</h2>
						<p>Users own their files forever, even if a cloud service shuts down. Latency drops to zero.</p>
						<script>window.pwned = true;</script>
						<img src="x" onerror="alert(1)" />
					</article>
				</body>
			</html>
		`;

		const extracted = extractArticleInNode({
			html,
			finalUrl: 'https://example.com/local-first',
			contentType: 'text/html',
		});

		expect(extracted.title).toContain('Local-First Software');
		expect(extracted.rawText).not.toContain('pwned');
		expect(extracted.rawText).not.toContain('alert(1)');
		expect(extracted.sections.length).toBeGreaterThanOrEqual(1);
		expect(extracted.wordCount).toBeGreaterThan(15);
	});
});

describe('briefingState helpers & BriefingTtsPlayer', () => {
	it('detects http(s) URLs vs pasted text', () => {
		expect(isHttpUrl('https://example.com/post')).toBe(true);
		expect(isHttpUrl('  http://example.org/a?b=1  ')).toBe(true);
		expect(isHttpUrl('This is a pasted article paragraph.')).toBe(false);
		expect(isHttpUrl('ftp://example.com')).toBe(false);
	});

	it('manages TTS queue status and rate clamping', async () => {
		const statuses: string[] = [];
		const sections: number[] = [];
		const player = new BriefingTtsPlayer({
			onStatusChange: (s) => statuses.push(s),
			onSectionChange: (i) => sections.push(i),
		});

		player.setSegments([
			{ index: 0, text: 'First section.' },
			{ index: 1, text: 'Second section.' },
		]);
		player.setRate(2.5);
		expect(player.getRate()).toBe(1.75);

		await player.playFrom(0);
		expect(sections).toEqual([0, 1]);
		expect(statuses).toContain('playing');
		expect(player.getStatus()).toBe('idle');
	});
});
