import { computed, reactive, readonly, ref, watch } from 'vue';
import { ArticleFetchError, extractArticleInDom } from '../../../src/browser/article/extractor.js';
import {
	BriefingStore,
	buildArticleQaContext,
	buildExtractiveSummary,
	createSampleBriefings,
	generateBriefingSummary,
	splitIntoSections,
	type BriefingListItem,
	type BriefingRecord,
} from '../../../src/core/briefing/index.js';
import { isKeylessLlmBackend } from '../../../src/core/llm/backend.js';
import type { ChatMessage } from '../../../src/core/llm/openai.js';
import {
	BriefingTtsPlayer,
	splitTextIntoSpeechChunks,
	type PlaybackStatus,
	type SpeechSegment,
} from '../services/briefingPlayer.js';
import { getAppService } from '../services/tauriApp.js';
import { initVoiceFromConfig, setSelectedVoice as setGlobalSelectedVoice, useVoiceState } from './voiceState.js';

export type BriefingMode = 'briefing' | 'full';
export type ExtractionStatus = 'idle' | 'fetching' | 'extracting' | 'blocked' | 'error';
export type SummaryStatus = 'idle' | 'generating' | 'ready' | 'fallback';

export interface BriefingQaMessage {
	id: string;
	role: 'user' | 'assistant';
	content: string;
	toolNames?: string[];
}

const articles = ref<BriefingListItem[]>([]);
const activeArticle = ref<BriefingRecord | null>(null);
const activeArticleId = ref<string | null>(null);
const activeMode = ref<BriefingMode>('briefing');
const activeSectionIndex = ref<number>(0);
const { selectedVoice } = useVoiceState();

const playbackStatus = ref<PlaybackStatus>('idle');
const playbackRate = ref<number>(1.0);
const ttsBusy = ref<boolean>(false);
const ttsStatusLabel = ref<string | null>(null);
const ttsProgress = ref<number | null>(null);
const ttsError = ref<string | null>(null);
const extractionStatus = ref<ExtractionStatus>('idle');
const extractionError = ref<string | null>(null);
const summaryStatus = ref<SummaryStatus>('idle');
const qaMessages = ref<BriefingQaMessage[]>([]);
const qaLoading = ref<boolean>(false);
const qaError = ref<string | null>(null);
const pausedForQa = ref<boolean>(false);
const initialized = ref<boolean>(false);

let initPromise: Promise<void> | null = null;
let summaryRunId = 0;

const player = new BriefingTtsPlayer({
	onSectionChange: (index) => {
		activeSectionIndex.value = index;
	},
	onStatusChange: (status) => {
		playbackStatus.value = status;
	},
	onSynthesisStateChange: (synthesis) => {
		ttsBusy.value = synthesis.active;
		ttsStatusLabel.value = synthesis.label;
		ttsProgress.value = synthesis.progress;
	},
	onError: (message) => {
		ttsError.value = message;
	},
	onVoiceFallback: (voiceId) => {
		setGlobalSelectedVoice(voiceId);
	},
	onFinish: () => {
		activeSectionIndex.value = 0;
	},
});
player.setVoice(selectedVoice.value);
watch(selectedVoice, (voiceId) => {
	player.setVoice(voiceId);
});

export function isHttpUrl(input: string): boolean {
	const trimmed = input.trim();
	return /^https?:\/\/\S+$/i.test(trimmed);
}

function buildSegmentsForRecord(record: BriefingRecord, mode: BriefingMode): SpeechSegment[] {
	if (mode === 'briefing') {
		if (record.summary.spokenScript.trim()) {
			const parts = splitTextIntoSpeechChunks(record.summary.spokenScript, 240);
			return parts.map((text) => ({ index: 0, text }));
		}
		return splitTextIntoSpeechChunks(
			`${record.summary.headline}. ${record.summary.summary}`,
			240,
		).map((text) => ({ index: 0, text }));
	}

	const segments: SpeechSegment[] = [];
	for (const section of record.sections) {
		const fullText = section.heading ? `${section.heading}. ${section.text}` : section.text;
		const chunks = splitTextIntoSpeechChunks(fullText, 240);
		for (const chunk of chunks) {
			segments.push({ index: section.index, text: chunk });
		}
	}
	return segments;
}

function syncPlayerQueue(): void {
	if (!activeArticle.value) {
		player.setSegments([]);
		return;
	}
	player.setSegments(buildSegmentsForRecord(activeArticle.value, activeMode.value));
}

function deriveTitleFromText(rawText: string, fallbackUrl?: string): string {
	const firstLine = rawText
		.split(/\r?\n/)
		.map((l) => l.replace(/^#+\s*/, '').trim())
		.find(Boolean);
	if (firstLine && firstLine.length <= 90) {
		return firstLine;
	}
	if (firstLine) {
		return `${firstLine.slice(0, 77).trimEnd()}...`;
	}
	if (fallbackUrl) {
		try {
			return new URL(fallbackUrl).hostname;
		} catch {
			return fallbackUrl;
		}
	}
	return 'Pasted Article';
}

function createRecordId(title: string): string {
	const slug = title
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, '-')
		.replace(/^-+|-+$/g, '')
		.slice(0, 36);
	const suffix = Math.random().toString(36).slice(2, 7);
	return `${slug || 'article'}-${suffix}`;
}

async function getStore(): Promise<BriefingStore> {
	const service = await getAppService();
	return new BriefingStore(await service.getTrackedFs());
}

async function refreshArticleList(store: BriefingStore): Promise<void> {
	articles.value = await store.list();
}

async function upgradeSummaryInBackground(record: BriefingRecord): Promise<void> {
	const runId = ++summaryRunId;
	try {
		const service = await getAppService();
		const agent = await service.config.getAgentSettings();
		if (!agent.model || (!isKeylessLlmBackend(agent.backend) && !agent.baseUrl)) {
			summaryStatus.value = 'fallback';
			return;
		}

		summaryStatus.value = 'generating';
		const summary = await generateBriefingSummary({
			title: record.title,
			sections: record.sections,
			llm: service.llm,
			llmOptions: {
				backend: agent.backend,
				baseUrl: agent.baseUrl,
				apiKey: agent.apiKey,
				apiKeyRef: agent.apiKeyRef,
				model: agent.model,
				timeoutMs: agent.timeoutMs,
			},
		});

		if (runId !== summaryRunId) return;

		const updated: BriefingRecord = {
			...record,
			summary,
			updatedAt: new Date().toISOString(),
		};
		const store = await getStore();
		await store.save(updated);
		await refreshArticleList(store);

		if (activeArticleId.value === updated.id) {
			activeArticle.value = updated;
			if (playbackStatus.value === 'idle') {
				syncPlayerQueue();
			}
		}
		summaryStatus.value = summary.source === 'ai' ? 'ready' : 'fallback';
	} catch {
		if (runId === summaryRunId) {
			summaryStatus.value = 'fallback';
		}
	}
}

export async function initBriefings(): Promise<void> {
	if (initialized.value) return;
	if (!initPromise) {
		initPromise = (async () => {
			const store = await getStore();
			await store.seedIfEmpty(createSampleBriefings());
			await refreshArticleList(store);
			await initVoiceFromConfig();
			if (!activeArticleId.value && articles.value.length > 0) {
				await selectArticle(articles.value[0].id);
			}
			initialized.value = true;
		})().finally(() => {
			initPromise = null;
		});
	}
	return initPromise;
}

export async function selectArticle(id: string): Promise<void> {
	player.stop();
	pausedForQa.value = false;
	const store = await getStore();
	const record = await store.get(id);
	activeArticle.value = record;
	activeArticleId.value = record.id;
	activeSectionIndex.value = 0;
	qaMessages.value = [];
	qaError.value = null;
	summaryStatus.value = record.summary.source === 'ai' ? 'ready' : 'fallback';
	syncPlayerQueue();
}

export async function ingestInput(input: string, pastedFallbackText?: string): Promise<BriefingRecord | null> {
	const trimmedInput = input.trim();
	const trimmedFallback = pastedFallbackText?.trim() ?? '';

	if (!trimmedInput && !trimmedFallback) {
		extractionStatus.value = 'error';
		extractionError.value = 'Paste an article URL or text to create a briefing.';
		return null;
	}

	extractionError.value = null;

	try {
		const service = await getAppService();
		let title = '';
		let sourceUrl: string | undefined;
		let byline: string | undefined;
		let siteName: string | undefined;
		let rawText = '';
		let sections = [] as BriefingRecord['sections'];

		if (trimmedFallback) {
			extractionStatus.value = 'extracting';
			sourceUrl = isHttpUrl(trimmedInput) ? trimmedInput : undefined;
			rawText = trimmedFallback;
			sections = splitIntoSections(rawText);
			title = deriveTitleFromText(rawText, sourceUrl);
		} else if (isHttpUrl(trimmedInput)) {
			sourceUrl = trimmedInput;
			if (!service.articleExtractor) {
				throw new ArticleFetchError(
					'Article fetcher is unavailable on this platform. Paste the article text below.',
					403,
				);
			}
			extractionStatus.value = 'fetching';
			const page = await service.articleExtractor.fetchPage(trimmedInput);
			extractionStatus.value = 'extracting';
			const extracted = extractArticleInDom(page);
			if (!extracted.rawText || extracted.sections.length === 0) {
				throw new ArticleFetchError(
					'Could not extract readable article text from that page. Paste the text below instead.',
					422,
				);
			}
			title = extracted.title;
			byline = extracted.byline;
			siteName = extracted.siteName;
			rawText = extracted.rawText;
			sections = extracted.sections;
			sourceUrl = page.finalUrl || trimmedInput;
		} else {
			extractionStatus.value = 'extracting';
			rawText = trimmedInput;
			sections = splitIntoSections(rawText);
			title = deriveTitleFromText(rawText);
		}

		const now = new Date().toISOString();
		const summary = buildExtractiveSummary(title, sections);
		const wordCount = sections.reduce((sum, s) => sum + s.wordCount, 0);

		const record: BriefingRecord = {
			id: createRecordId(title),
			title,
			sourceUrl,
			byline,
			siteName,
			wordCount,
			sections,
			summary,
			createdAt: now,
			updatedAt: now,
		};

		const store = await getStore();
		await store.save(record);
		await refreshArticleList(store);
		await selectArticle(record.id);
		extractionStatus.value = 'idle';

		void upgradeSummaryInBackground(record);
		return record;
	} catch (err) {
		if (err instanceof ArticleFetchError && err.isSiteBlocked) {
			extractionStatus.value = 'blocked';
			extractionError.value = err.message;
			return null;
		}
		extractionStatus.value = 'error';
		extractionError.value = err instanceof Error ? err.message : String(err);
		return null;
	}
}

export async function deleteArticle(id: string): Promise<void> {
	const store = await getStore();
	await store.remove(id);
	await refreshArticleList(store);
	if (activeArticleId.value === id) {
		player.stop();
		activeArticle.value = null;
		activeArticleId.value = null;
		if (articles.value.length > 0) {
			await selectArticle(articles.value[0].id);
		}
	}
}

export function setActiveMode(mode: BriefingMode): void {
	if (activeMode.value === mode) return;
	const wasPlaying = playbackStatus.value === 'playing';
	player.stop();
	activeMode.value = mode;
	activeSectionIndex.value = 0;
	syncPlayerQueue();
	if (wasPlaying) {
		void player.playFrom(0);
	}
}

export function setPlaybackRate(rate: number): void {
	playbackRate.value = rate;
	player.setRate(rate);
}

export function setSelectedVoice(voiceId: string): void {
	ttsError.value = null;
	setGlobalSelectedVoice(voiceId);
	player.setVoice(voiceId);
}

export function dismissTtsError(): void {
	ttsError.value = null;
}

export async function togglePlayPause(): Promise<void> {
	ttsError.value = null;
	pausedForQa.value = false;
	if (playbackStatus.value === 'playing') {
		player.pause();
		return;
	}
	if (playbackStatus.value === 'paused') {
		await player.resume();
		return;
	}
	syncPlayerQueue();
	await player.playFromSection(activeSectionIndex.value);
}

export async function jumpToSection(sectionIndex: number): Promise<void> {
	pausedForQa.value = false;
	if (activeMode.value !== 'full') {
		activeMode.value = 'full';
		syncPlayerQueue();
	}
	activeSectionIndex.value = sectionIndex;
	await player.playFromSection(sectionIndex);
}

export async function nextSection(): Promise<void> {
	pausedForQa.value = false;
	await player.next();
}

export async function prevSection(): Promise<void> {
	pausedForQa.value = false;
	await player.prev();
}

export function stopPlayback(): void {
	pausedForQa.value = false;
	player.stop();
}

export function pauseForQa(): void {
	if (playbackStatus.value === 'playing') {
		player.pause();
		pausedForQa.value = true;
	}
}

export async function resumeAfterQa(): Promise<void> {
	pausedForQa.value = false;
	await player.resume();
}

export async function askQuestion(question: string): Promise<void> {
	const trimmed = question.trim();
	if (!trimmed || !activeArticle.value || qaLoading.value) return;

	pauseForQa();
	qaError.value = null;
	qaLoading.value = true;

	const userMsg: BriefingQaMessage = {
		id: `q-${Date.now()}`,
		role: 'user',
		content: trimmed,
	};
	qaMessages.value = [...qaMessages.value, userMsg];

	const assistantMsgId = `a-${Date.now()}`;
	qaMessages.value = [
		...qaMessages.value,
		{ id: assistantMsgId, role: 'assistant', content: '' },
	];

	try {
		const service = await getAppService();
		const history: ChatMessage[] = qaMessages.value
			.slice(0, -1)
			.map((m) => ({ role: m.role, content: m.content }));

		const qaContext = buildArticleQaContext(activeArticle.value, trimmed);

		const result = await service.chat(history, {
			systemPrompt: [
				`You are a concise, grounded reading assistant answering questions about the article "${activeArticle.value.title}".`,
				'Answer using only the article content provided below. Cite section numbers or headings when helpful, and state clearly if the article does not cover the question.',
				'',
				qaContext.contextText,
			].join('\n'),
			onContentDelta: (delta) => {
				qaMessages.value = qaMessages.value.map((m) =>
					m.id === assistantMsgId ? { ...m, content: m.content + delta } : m,
				);
			},
		});

		qaMessages.value = qaMessages.value.map((m) => {
			if (m.id !== assistantMsgId) return m;
			const finalContent =
				result.reply.trim().length > 0
					? result.reply
					: m.content.trim().length > 0
						? m.content
						: 'No response generated.';
			return {
				...m,
				content: finalContent,
			};
		});
	} catch (err) {
		qaError.value = err instanceof Error ? err.message : String(err);
		qaMessages.value = qaMessages.value.filter((m) => m.id !== assistantMsgId);
	} finally {
		qaLoading.value = false;
	}
}

export function useBriefingState() {
	const hasActiveArticle = computed(() => activeArticle.value !== null);
	const isTtsSupported = computed(() => player.isSupported());

	return {
		state: reactive({
			articles,
			activeArticle,
			activeArticleId,
			activeMode,
			activeSectionIndex,
			playbackStatus,
			playbackRate,
			selectedVoice,
			ttsBusy,
			ttsStatusLabel,
			ttsProgress,
			ttsError,
			extractionStatus,
			extractionError,
			summaryStatus,
			qaMessages,
			qaLoading,
			qaError,
			pausedForQa,
			initialized,
		}),
		hasActiveArticle,
		isTtsSupported,
		articles: readonly(articles),
		activeArticle: readonly(activeArticle),
		initBriefings,
		selectArticle,
		ingestInput,
		deleteArticle,
		setActiveMode,
		setPlaybackRate,
		setSelectedVoice,
		dismissTtsError,
		togglePlayPause,
		jumpToSection,
		nextSection,
		prevSection,
		stopPlayback,
		pauseForQa,
		resumeAfterQa,
		askQuestion,
	};
}
