import { buildExtractiveSummary, estimateWordCount, splitIntoSections } from './chunker.js';
import type { BriefingRecord } from './schema.js';

interface SampleDefinition {
	id: string;
	title: string;
	byline: string;
	siteName: string;
	rawText: string;
}

const SAMPLE_DEFINITIONS: SampleDefinition[] = [
	{
		id: 'sample-local-first',
		title: 'Why Local-First Software Changes Everything',
		byline: 'Architecture Notes',
		siteName: 'Sample Library',
		rawText: [
			'# The Cloud Latency Tax',
			'Modern web apps often treat your own device as a dumb terminal. Every click waits for a round-trip to a remote server, and if your connection drops on a train or flight, your work freezes.',
			'Local-first software flips that model. Your data lives primarily on your device in fast local storage like IndexedDB or SQLite, so reads and writes happen in microseconds with zero loading spinners.',
			'# Sync Without Surrendering Ownership',
			'Moving data locally does not mean giving up multi-device convenience. Instead of keeping the canonical copy on a company server, devices exchange encrypted updates whenever a network is available.',
			'End-to-end encryption ensures that even a sync relay only sees ciphertext. Users keep full ownership of their notes, briefings, and reading history.',
			'# Resilience by Default',
			'When software works offline first, network errors become background details rather than fatal interruptions. The UI stays responsive, and background sync catches up automatically.',
		].join('\n\n'),
	},
	{
		id: 'sample-webgpu-ai',
		title: 'How WebGPU Brings Private AI to the Browser',
		byline: 'Edge AI Digest',
		siteName: 'Sample Library',
		rawText: [
			'# Running Models on Your Own GPU',
			'Historically, running language models required either a cloud API or a heavy native Python environment. WebGPU changes that by giving web browsers direct, low-overhead access to your device GPU.',
			'With quantized small language models cached in the browser, inference happens right inside your tab. No prompts or documents ever leave your machine.',
			'# Designing for Small Context Windows',
			'In-browser models are smaller and faster than datacenter models, which means input hygiene matters. Stripping HTML navigation, ads, and scripts before prompting cuts token count by up to 90 percent.',
			'Chunking long articles by section and retrieving only relevant passages keeps responses fast, accurate, and grounded in the source text.',
		].join('\n\n'),
	},
	{
		id: 'sample-spaced-recall',
		title: 'The Science of Active Recall and Audio Synthesis',
		byline: 'Learning Systems',
		siteName: 'Sample Library',
		rawText: [
			'# Passive Reading vs. Active Engagement',
			'Skimming a long article from top to bottom feels productive, but retention drops sharply within hours. Listening to a structured briefing primes your mental map before you dive into details.',
			'# Interleaving Listening with Questions',
			'Pausing mid-article to ask a question turns passive consumption into active recall. When you challenge an argument or ask for a concrete example, memory consolidation improves dramatically.',
			'Combining short spoken summaries with instant section-level lookup lets you cover more material in less time without losing depth.',
		].join('\n\n'),
	},
];

export function createSampleBriefings(nowIso = new Date().toISOString()): BriefingRecord[] {
	return SAMPLE_DEFINITIONS.map((sample) => {
		const sections = splitIntoSections(sample.rawText);
		const wordCount = sections.reduce((sum, s) => sum + s.wordCount, 0) || estimateWordCount(sample.rawText);
		const summary = buildExtractiveSummary(sample.title, sections);
		return {
			id: sample.id,
			title: sample.title,
			byline: sample.byline,
			siteName: sample.siteName,
			wordCount,
			sections,
			summary,
			createdAt: nowIso,
			updatedAt: nowIso,
			isSample: true,
		};
	});
}
