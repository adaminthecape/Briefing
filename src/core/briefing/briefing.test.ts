import { describe, expect, it } from 'vitest';
import type { LlmClient } from '../llm/openai.js';
import { createArticleToolRegistry } from '../llm/tools/article.js';
import type { DirEntry, FileSystemInterface } from '../ports.js';
import {
	BriefingStore,
	buildArticleQaContext,
	buildExtractiveSummary,
	chunkSectionsForSummary,
	createSampleBriefings,
	generateBriefingSummary,
	splitIntoSections,
} from './index.js';

function createMemoryFs(): FileSystemInterface {
	const files = new Map<string, string>();
	const dirs = new Set<string>();

	return {
		async readText(key) {
			const val = files.get(key);
			if (val === undefined) throw new Error(`Missing file: ${key}`);
			return val;
		},
		async readTextIfExists(key) {
			return files.get(key) ?? null;
		},
		async writeText(key, content) {
			files.set(key, content);
		},
		async createTextIfMissing(key, content) {
			if (files.has(key)) return false;
			files.set(key, content);
			return true;
		},
		async appendText(key, content) {
			files.set(key, (files.get(key) ?? '') + content);
		},
		async listDirectory(key) {
			const prefix = key ? `${key.replace(/\/+$/, '')}/` : '';
			const entries: DirEntry[] = [];
			for (const fileKey of files.keys()) {
				if (!fileKey.startsWith(prefix)) continue;
				const rest = fileKey.slice(prefix.length);
				if (!rest.includes('/')) {
					entries.push({ name: rest, isFile: true, isDirectory: false });
				}
			}
			return entries;
		},
		async ensureDirectory(key) {
			dirs.add(key);
		},
		async createDirectoryIfMissing(key) {
			if (dirs.has(key)) return false;
			dirs.add(key);
			return true;
		},
		async fileExists(key) {
			return files.has(key);
		},
		async moveFile(fromKey, toKey) {
			const val = files.get(fromKey);
			if (val !== undefined) {
				files.set(toKey, val);
				files.delete(fromKey);
			}
		},
		async removePath(key) {
			files.delete(key);
		},
	};
}

describe('briefing chunker & extractive summary', () => {
	it('splits markdown headings and paragraphs into sections', () => {
		const raw = [
			'# Intro',
			'First paragraph about local-first apps. They run fast.',
			'# Architecture',
			'Second paragraph about ports and adapters.',
		].join('\n\n');

		const sections = splitIntoSections(raw);
		expect(sections).toHaveLength(2);
		expect(sections[0].heading).toBe('Intro');
		expect(sections[1].heading).toBe('Architecture');
		expect(sections[0].wordCount).toBeGreaterThan(0);
	});

	it('groups sections into token-budgeted chunks', () => {
		const longPara = Array.from({ length: 120 }, () => 'word').join(' ');
		const sections = splitIntoSections(
			`# One\n\n${longPara}\n\n# Two\n\n${longPara}\n\n# Three\n\n${longPara}`,
			200,
		);
		const chunks = chunkSectionsForSummary(sections, 250);
		expect(chunks.length).toBeGreaterThanOrEqual(2);
		expect(chunks.every((c) => c.wordCount <= 250)).toBe(true);
	});

	it('builds deterministic extractive summary with zero LLM', () => {
		const samples = createSampleBriefings('2026-12-14T00:00:00.000Z');
		expect(samples).toHaveLength(3);
		const summary = buildExtractiveSummary(samples[0].title, samples[0].sections);
		expect(summary.source).toBe('extractive');
		expect(summary.takeaways.length).toBeGreaterThan(0);
		expect(summary.estimatedListenSeconds).toBeGreaterThan(0);
	});
});

describe('BriefingStore', () => {
	it('seeds once, lists, reads, and removes briefings', async () => {
		const fs = createMemoryFs();
		const store = new BriefingStore(fs);
		const samples = createSampleBriefings('2026-12-14T00:00:00.000Z');

		expect(await store.seedIfEmpty(samples)).toBe(true);
		expect(await store.seedIfEmpty(samples)).toBe(false);

		const list = await store.list();
		expect(list).toHaveLength(3);

		const loaded = await store.get('sample-local-first');
		expect(loaded.title).toContain('Local-First');

		await store.remove('sample-local-first');
		expect(await store.getIfExists('sample-local-first')).toBeNull();
	});

	it('rejects invalid briefing ids', async () => {
		const store = new BriefingStore(createMemoryFs());
		await expect(store.get('../secret')).rejects.toThrow(/Invalid briefing id/);
	});
});

describe('generateBriefingSummary', () => {
	const baseLlmOptions = {
		baseUrl: 'http://localhost:11434/v1',
		apiKey: 'test',
		model: 'test-model',
		timeoutMs: 5000,
	};

	it('parses fenced JSON AI summary', async () => {
		const llm: LlmClient = {
			async listModels() {
				return [];
			},
			async chat() {
				return {
					content: [
						'```json',
						JSON.stringify({
							headline: 'AI Headline',
							summary: 'Concise AI summary.',
							takeaways: ['Point one', 'Point two'],
							spokenScript: 'Here is your quick audio briefing.',
						}),
						'```',
					].join('\n'),
					toolCalls: [],
				};
			},
		};

		const sections = splitIntoSections('# Heading\n\nSome clean article text.');
		const result = await generateBriefingSummary({
			llm,
			llmOptions: baseLlmOptions,
			title: 'Test Article',
			sections,
		});

		expect(result.source).toBe('ai');
		expect(result.headline).toBe('AI Headline');
		expect(result.takeaways).toEqual(['Point one', 'Point two']);
	});

	it('falls back to extractive summary when AI returns invalid JSON', async () => {
		const llm: LlmClient = {
			async listModels() {
				return [];
			},
			async chat() {
				return { content: 'not json at all', toolCalls: [] };
			},
		};

		const sections = splitIntoSections('# Heading\n\nFallback text works.');
		const result = await generateBriefingSummary({
			llm,
			llmOptions: baseLlmOptions,
			title: 'Fallback Test',
			sections,
		});

		expect(result.source).toBe('extractive');
		expect(result.headline).toBe('Fallback Test');
	});
});

describe('article Q&A tools', () => {
	it('lists, reads, and searches sections of the active briefing', async () => {
		const fs = createMemoryFs();
		const store = new BriefingStore(fs);
		const samples = createSampleBriefings('2026-12-14T00:00:00.000Z');
		await store.seedIfEmpty(samples);

		const tools = createArticleToolRegistry();
		const ctx = { fs, activeBriefingId: 'sample-webgpu-ai' };

		const toc = (await tools.list_article_sections.invoke({}, ctx)) as {
			sections: Array<{ id: string }>;
		};
		expect(toc.sections.length).toBeGreaterThan(0);

		const sec = (await tools.read_article_section.invoke({ index: 0 }, ctx)) as {
			section: { id: string; text: string };
		};
		expect(sec.section.id).toBe('sec-1');

		const search = (await tools.search_article.invoke({ query: 'token HTML' }, ctx)) as {
			matches: Array<{ id: string; matchedTerms: number }>;
		};
		expect(search.matches.length).toBeGreaterThan(0);
		expect(search.matches[0].matchedTerms).toBeGreaterThan(0);
	});
});

describe('buildArticleQaContext', () => {
	it('includes the full article when within the word budget', () => {
		const [sample] = createSampleBriefings('2026-12-14T00:00:00.000Z');
		const ctx = buildArticleQaContext(sample, 'What are the main counterarguments?');

		expect(ctx.mode).toBe('full');
		expect(ctx.includedSectionCount).toBe(sample.sections.length);
		expect(ctx.contextText).toContain(`[Section 1`);
	});

	it('selects summary and relevant sections when article exceeds the word budget', () => {
		const [sample] = createSampleBriefings('2026-12-14T00:00:00.000Z');
		const ctx = buildArticleQaContext(sample, 'counterarguments offline conflicts', 120);

		expect(ctx.mode).toBe('excerpted');
		expect(ctx.includedSectionCount).toBeLessThan(ctx.totalSectionCount);
		expect(ctx.contextText).toContain('Summary:');
		expect(ctx.contextText).toContain('Relevant excerpts');
	});
});
