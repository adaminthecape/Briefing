<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue';
import {
	BriefingStore,
	createSampleBriefings,
	type BriefingListItem,
	type BriefingRecord,
} from '@core/briefing/index.js';
import {
	buildSystemPromptWithArticle,
	ChatHistoryStore,
	ChatThreadStore,
	DEFAULT_CHAT_HISTORY_KEY,
	formatBriefingForChat,
	MAX_CHAT_ARTICLE_TOKENS,
	type AttachedChatArticle,
	type ChatThreadMeta,
	type StoredChatTurn,
} from '@core/chat/index.js';
import type { ChatMessage } from '@core/llm/openai.js';
import { estimateTokenCount, summarizeLongText } from '@core/llm/text-trim.js';
import { isAbortError } from '@core/utils/errors.js';
import ChatArticleAttachmentBar from '@/components/chat/ChatArticleAttachmentBar.vue';
import ChatPanel from '@/components/chat/ChatPanel.vue';
import ChatThreadList from '@/components/chat/ChatThreadList.vue';
import AiModelPicker from '@/components/common/AiModelPicker.vue';
import EasyAiSetupModal from '@/components/common/EasyAiSetupModal.vue';
import UiBanner from '@/components/ui/UiBanner.vue';
import UiButton from '@/components/ui/UiButton.vue';
import UiModal from '@/components/ui/UiModal.vue';
import UiPageHeader, { type PageHeaderAction } from '@/components/ui/UiPageHeader.vue';
import UiTextarea from '@/components/ui/UiTextarea.vue';
import UiTextTrimModal from '@/components/ui/UiTextTrimModal.vue';
import { getCloudDemoConfig } from '@/services/cloudDemo.js';
import { getAppService } from '@/services/tauriApp.js';
import { useAppState } from '@/state/appState.js';
import { createChatController, type ChatStreamCallbacks } from '@/state/chatState.js';
import { useCloudDemoBannerState } from '@/state/cloudDemoBannerState.js';

const props = withDefaults(
	defineProps<{
		showHeader?: boolean;
		title?: string;
		subtitle?: string;
		panelTitle?: string;
		showThreadList?: boolean;
		defaultThreadsOpen?: boolean;
		showModelPicker?: boolean;
		showModelBadge?: boolean;
		showSystemPrompt?: boolean;
		showSetupBanner?: boolean;
		showCopy?: boolean;
		showSpeak?: boolean;
		canEdit?: boolean;
		canRegenerate?: boolean;
		canRetry?: boolean;
		voice?: boolean;
		fillHeight?: boolean;
		starterPrompts?: readonly string[];
		placeholder?: string;
		emptyText?: string;
		storageKey?: string;
		systemPrompt?: string;
	}>(),
	{
		showHeader: true,
		title: 'AI Chat',
		subtitle: 'Chat with your selected AI provider or local in-browser model.',
		panelTitle: 'Conversation',
		showThreadList: true,
		defaultThreadsOpen: true,
		showModelPicker: true,
		showModelBadge: false,
		showSystemPrompt: true,
		showSetupBanner: true,
		showCopy: true,
		showSpeak: true,
		canEdit: true,
		canRegenerate: true,
		canRetry: true,
		voice: true,
		fillHeight: true,
		starterPrompts: () => [
			'Summarize what this app template can do',
			'Help me brainstorm a feature plan',
			'Explain a concept step by step',
		],
		placeholder: 'Ask anything...',
		emptyText: 'Start a conversation with your configured AI model.',
		storageKey: DEFAULT_CHAT_HISTORY_KEY,
		systemPrompt: undefined,
	},
);

const appState = useAppState();

const WIDE_CHAT_QUERY = '(min-width: 768px)';

function isWideChatViewport(): boolean {
	if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
		return true;
	}
	return window.matchMedia(WIDE_CHAT_QUERY).matches;
}

const threads = ref<ChatThreadMeta[]>([]);
const activeThreadId = ref<string | null>(null);
const isWideViewport = ref(isWideChatViewport());
const threadsOpen = ref(props.defaultThreadsOpen && isWideViewport.value);
const showEasySetup = ref(false);
const showSystemPromptModal = ref(false);
const systemPromptDraft = ref('');
const briefingArticles = ref<BriefingListItem[]>([]);
const trimModalOpen = ref(false);
const trimLoading = ref(false);
const trimError = ref<string | null>(null);
const trimSummary = ref('');
const pendingTrimArticle = ref<{
	record: BriefingRecord;
	fullText: string;
	tokens: number;
} | null>(null);
let trimAbortController: AbortController | null = null;
let wideMediaQuery: MediaQueryList | null = null;
let onWideMediaChange: ((event: MediaQueryListEvent) => void) | null = null;

const activeThread = computed(
	() => threads.value.find((t) => t.id === activeThreadId.value) ?? null,
);

const hasConfiguredModel = computed(
	() => Boolean(appState.state.selectedIntegrationId && appState.state.selectedModel.trim()),
);

const cloudDemoConfig = getCloudDemoConfig();
const {
	dismissed: cloudDemoBannerDismissed,
	dismiss: dismissCloudDemoBanner,
} = useCloudDemoBannerState();

const isUsingCloudDemo = computed(() => {
	const id = appState.state.selectedIntegrationId;
	return Boolean(id && appState.state.integrations[id]?.backend === 'cloud-demo');
});

const inBrowserIntegrationId = computed(() => {
	const entry = Object.entries(appState.state.integrations).find(
		([, item]) => item.backend === 'in-browser',
	);
	return entry?.[0] ?? null;
});

const headerSubtitle = computed(() => {
	const model = appState.state.selectedModel.trim();
	return model ? model : props.subtitle;
});

const headerActions = computed<PageHeaderAction[]>(() => {
	if (!props.showThreadList) {
		return [];
	}
	return [
		{
			id: 'toggle-threads',
			label: threadsOpen.value ? 'Hide Chats' : 'Chats',
			icon: 'chat',
			variant: threadsOpen.value ? 'secondary' : 'ghost',
			onClick: () => {
				threadsOpen.value = !threadsOpen.value;
			},
		},
		{
			id: 'new-chat',
			label: 'New Chat',
			icon: 'plus',
			variant: 'primary',
			disabled: chat.sending.value,
			onClick: () => void handleCreateThread(),
		},
	];
});

const effectiveSystemPrompt = computed(() => {
	const basePrompt =
		props.showThreadList && props.showSystemPrompt
			? (activeThread.value?.systemPrompt ?? props.systemPrompt)
			: props.systemPrompt;
	const attached = props.showThreadList ? activeThread.value?.attachedArticle : undefined;
	return buildSystemPromptWithArticle(basePrompt, attached);
});

async function getThreadStore(): Promise<ChatThreadStore> {
	const service = await getAppService();
	const fs = await service.getTrackedFs();
	return new ChatThreadStore(fs);
}

async function getBriefingStore(): Promise<BriefingStore> {
	const service = await getAppService();
	const fs = await service.getTrackedFs();
	return new BriefingStore(fs);
}

async function loadBriefingArticles(): Promise<void> {
	if (!props.showThreadList) return;
	try {
		const store = await getBriefingStore();
		await store.seedIfEmpty(createSampleBriefings());
		briefingArticles.value = await store.list();
	} catch {
		// Non-fatal: article attachment dropdown remains empty if briefing store fails.
	}
}

async function getActiveHistoryStore(): Promise<ChatHistoryStore> {
	const service = await getAppService();
	const fs = await service.getTrackedFs();
	if (!props.showThreadList) {
		return new ChatHistoryStore(fs, props.storageKey);
	}
	const threadStore = new ChatThreadStore(fs);
	let id = activeThreadId.value;
	if (!id) {
		const index = await threadStore.loadIndex();
		threads.value = index.threads;
		activeThreadId.value = index.activeThreadId;
		id = index.activeThreadId;
	}
	return threadStore.getHistoryStore(id);
}

async function runChatTurn(
	turns: readonly StoredChatTurn[],
	store: ChatHistoryStore,
	callbacks: ChatStreamCallbacks,
) {
	const service = await getAppService();
	const history: ChatMessage[] = turns.map((t) => ({
		role: t.role,
		content: t.text,
	}));

	const result = await service.chat(history, {
		systemPrompt: effectiveSystemPrompt.value,
		onContentDelta: callbacks.onDelta,
		onReasoningDelta: callbacks.onReasoningDelta,
		onToolCall: (tool) => {
			callbacks.onToolCall?.({
				name: tool.name,
				ok: tool.ok,
				detail: tool.summary ?? (tool.ok ? 'ok' : 'error'),
			});
		},
		signal: callbacks.signal,
	});

	const toolEvents = result.toolEvents.map((e) => ({
		name: e.name,
		ok: e.ok,
		detail: e.summary ?? (e.ok ? 'ok' : 'error'),
	}));

	await store.appendTurn({
		role: 'assistant',
		text: result.reply,
		reasoning: result.reasoning || undefined,
		model: result.model || appState.state.selectedModel || undefined,
		tools: toolEvents.length > 0 ? toolEvents : undefined,
		created_at: new Date().toISOString(),
	});

	return {
		reply: result.reply,
		reasoning: result.reasoning ?? undefined,
		model: result.model || appState.state.selectedModel || undefined,
		toolEvents,
		toolErrors: result.toolErrors,
	};
}

const chat = createChatController({
	loadHistory: async () => {
		if (!props.showThreadList) {
			const store = await getActiveHistoryStore();
			return store.load();
		}
		const threadStore = await getThreadStore();
		const index = await threadStore.loadIndex();
		threads.value = index.threads;
		activeThreadId.value = index.activeThreadId;
		return threadStore.getHistoryStore(index.activeThreadId).load();
	},
	sendMessage: async (message, callbacks) => {
		const store = await getActiveHistoryStore();
		const updatedTurns = await store.appendTurn({
			role: 'user',
			text: message,
			created_at: new Date().toISOString(),
		});
		if (props.showThreadList && activeThreadId.value) {
			const threadStore = await getThreadStore();
			const updatedIndex = await threadStore.touchThread(activeThreadId.value, message);
			threads.value = updatedIndex.threads;
		}
		return runChatTurn(updatedTurns, store, callbacks);
	},
	retryLastMessage: async (callbacks) => {
		const store = await getActiveHistoryStore();
		const turns = await store.dropTrailingAssistantTurns();
		return runChatTurn(turns, store, callbacks);
	},
	editAndResend: async (turnIndex, newText, callbacks) => {
		const store = await getActiveHistoryStore();
		const turns = await store.editUserTurnAndTruncate(
			turnIndex,
			newText,
			new Date().toISOString(),
		);
		return runChatTurn(turns, store, callbacks);
	},
	regenerateFrom: async (turnIndex, callbacks) => {
		const store = await getActiveHistoryStore();
		const turns = await store.truncateFrom(turnIndex);
		return runChatTurn(turns, store, callbacks);
	},
	onTurnAborted: async (partial) => {
		const store = await getActiveHistoryStore();
		await store.appendTurn({
			role: 'assistant',
			text: partial.text,
			reasoning: partial.reasoning,
			model: appState.state.selectedModel || undefined,
			tools: partial.tools && partial.tools.length > 0 ? [...partial.tools] : undefined,
			created_at: new Date().toISOString(),
		});
	},
	clearHistory: async () => {
		const store = await getActiveHistoryStore();
		await store.clear();
	},
});

async function handleCreateThread(): Promise<void> {
	if (chat.sending.value || !props.showThreadList) {
		return;
	}
	const threadStore = await getThreadStore();
	const index = await threadStore.createThread();
	threads.value = index.threads;
	activeThreadId.value = index.activeThreadId;
	if (!isWideViewport.value) {
		threadsOpen.value = false;
	}
	await chat.load();
}

async function handleSelectThread(id: string): Promise<void> {
	if (chat.sending.value || !props.showThreadList) {
		return;
	}
	if (id === activeThreadId.value) {
		if (!isWideViewport.value) {
			threadsOpen.value = false;
		}
		return;
	}
	const threadStore = await getThreadStore();
	const index = await threadStore.selectThread(id);
	threads.value = index.threads;
	activeThreadId.value = index.activeThreadId;
	if (!isWideViewport.value) {
		threadsOpen.value = false;
	}
	await chat.load();
}

async function handleRenameThread(id: string, title: string): Promise<void> {
	if (!props.showThreadList) {
		return;
	}
	const threadStore = await getThreadStore();
	const index = await threadStore.renameThread(id, title);
	threads.value = index.threads;
}

async function handleDeleteThread(id: string): Promise<void> {
	if (chat.sending.value || !props.showThreadList) {
		return;
	}
	const threadStore = await getThreadStore();
	const index = await threadStore.deleteThread(id);
	threads.value = index.threads;
	activeThreadId.value = index.activeThreadId;
	await chat.load();
}

function openSystemPromptModal(): void {
	systemPromptDraft.value = activeThread.value?.systemPrompt ?? '';
	showSystemPromptModal.value = true;
}

async function saveSystemPrompt(): Promise<void> {
	if (!activeThreadId.value) {
		showSystemPromptModal.value = false;
		return;
	}
	const threadStore = await getThreadStore();
	const index = await threadStore.updateSystemPrompt(
		activeThreadId.value,
		systemPromptDraft.value,
	);
	threads.value = index.threads;
	showSystemPromptModal.value = false;
}

async function persistAttachedArticle(
	attachedArticle: AttachedChatArticle | undefined,
): Promise<void> {
	if (!activeThreadId.value) return;
	const threadStore = await getThreadStore();
	const index = await threadStore.updateAttachedArticle(
		activeThreadId.value,
		attachedArticle,
	);
	threads.value = index.threads;
}

function buildFallbackBriefingSummary(record: BriefingRecord): string {
	const lines = [`Title: ${record.title}`, '', record.summary.summary];
	if (record.summary.takeaways.length > 0) {
		lines.push('', 'Key takeaways:', ...record.summary.takeaways.map((t) => `- ${t}`));
	}
	return lines.join('\n');
}

async function stopArticleTrimSummary(): Promise<void> {
	trimAbortController?.abort();
	trimAbortController = null;
	trimModalOpen.value = false;
	pendingTrimArticle.value = null;
	trimLoading.value = false;
	trimError.value = null;
	trimSummary.value = '';
	await persistAttachedArticle(undefined);
}

async function runArticleTrimSummary(): Promise<void> {
	const pending = pendingTrimArticle.value;
	if (!pending) return;

	trimAbortController?.abort();
	const abortController = new AbortController();
	trimAbortController = abortController;

	trimLoading.value = true;
	trimError.value = null;
	trimSummary.value = '';

	if (!hasConfiguredModel.value) {
		trimSummary.value = buildFallbackBriefingSummary(pending.record);
		trimLoading.value = false;
		if (trimAbortController === abortController) {
			trimAbortController = null;
		}
		return;
	}

	try {
		const service = await getAppService();
		const summary = await summarizeLongText(service, pending.fullText, {
			label: 'article',
			maxTokens: MAX_CHAT_ARTICLE_TOKENS,
			signal: abortController.signal,
			onContentDelta: (delta) => {
				trimSummary.value += delta;
			},
		});
		trimSummary.value = summary;
	} catch (err) {
		if (abortController.signal.aborted || isAbortError(err)) {
			if (!trimSummary.value.trim()) {
				trimError.value = 'Summarization stopped.';
			}
			return;
		}
		trimError.value = err instanceof Error ? err.message : String(err);
	} finally {
		if (trimAbortController === abortController) {
			trimAbortController = null;
		}
		trimLoading.value = false;
	}
}

async function handleSelectAttachedArticle(articleId: string): Promise<void> {
	if (!props.showThreadList || !activeThreadId.value) return;
	if (!articleId) {
		await persistAttachedArticle(undefined);
		return;
	}
	const store = await getBriefingStore();
	const record = await store.get(articleId);
	const fullText = formatBriefingForChat(record);
	const tokens = estimateTokenCount(fullText);

	if (tokens <= MAX_CHAT_ARTICLE_TOKENS) {
		await persistAttachedArticle({
			id: record.id,
			title: record.title,
			contextText: fullText,
			isSummarized: false,
		});
		return;
	}

	pendingTrimArticle.value = { record, fullText, tokens };
	trimModalOpen.value = true;
	await runArticleTrimSummary();
}

async function handleConfirmTrimmedArticle(): Promise<void> {
	const pending = pendingTrimArticle.value;
	const trimmed = trimSummary.value.trim();
	if (!pending || !trimmed) return;
	await persistAttachedArticle({
		id: pending.record.id,
		title: pending.record.title,
		contextText: trimmed,
		isSummarized: true,
	});
	trimModalOpen.value = false;
	pendingTrimArticle.value = null;
}

async function handleKeepFullArticle(): Promise<void> {
	const pending = pendingTrimArticle.value;
	trimModalOpen.value = false;
	pendingTrimArticle.value = null;
	if (!pending) return;
	await persistAttachedArticle({
		id: pending.record.id,
		title: pending.record.title,
		contextText: pending.fullText,
		isSummarized: false,
	});
}

async function handleAddInBrowser(model: string): Promise<void> {
	await appState.addIntegration({
		id: 'in-browser',
		backend: 'in-browser',
		base_url: '',
		api_key_ref: '',
		model,
		select: true,
	});
	showEasySetup.value = false;
}

async function handleEnableCloudDemo(model: string): Promise<void> {
	const existing = Object.entries(appState.state.integrations).find(
		([, item]) => item.backend === 'cloud-demo',
	);
	if (existing) {
		await appState.selectIntegration(existing[0]);
		showEasySetup.value = false;
		return;
	}
	await appState.addIntegration({
		id: 'cloud-demo',
		backend: 'cloud-demo',
		base_url: '',
		api_key_ref: '',
		model,
		select: true,
	});
	showEasySetup.value = false;
}

onMounted(() => {
	void chat.load();
	void loadBriefingArticles();
	if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
		wideMediaQuery = window.matchMedia(WIDE_CHAT_QUERY);
		onWideMediaChange = (event: MediaQueryListEvent) => {
			isWideViewport.value = event.matches;
			threadsOpen.value = event.matches ? props.defaultThreadsOpen : false;
		};
		wideMediaQuery.addEventListener('change', onWideMediaChange);
	}
});

onUnmounted(() => {
	trimAbortController?.abort();
	trimAbortController = null;
	if (wideMediaQuery && onWideMediaChange) {
		wideMediaQuery.removeEventListener('change', onWideMediaChange);
	}
});
</script>

<template>
	<div class="ai-chat-workspace">
		<UiPageHeader
			v-if="showHeader"
			icon="ai"
			:title="title"
			:subtitle="headerSubtitle"
			:actions="headerActions"
		/>

		<UiBanner
			v-if="showSetupBanner && !hasConfiguredModel"
			variant="warning"
			message="No AI model is selected yet. Configure a provider or local model to start chatting."
		>
			<UiButton
				variant="secondary"
				size="xs"
				icon="generate"
				label="Easy AI Setup"
				@click="showEasySetup = true"
			/>
		</UiBanner>

		<UiBanner
			v-else-if="isUsingCloudDemo && !cloudDemoBannerDismissed"
			variant="info"
			:dismissible="true"
			message="Cloud Demo AI active — chat messages and attached articles are sent to Cloudflare Workers AI (not logged, shared daily free quota). Avoid sensitive data."
			@dismiss="dismissCloudDemoBanner"
		>
			<UiButton
				v-if="inBrowserIntegrationId"
				variant="secondary"
				size="xs"
				label="Switch to Local AI"
				@click="() => void appState.selectIntegration(inBrowserIntegrationId!)"
			/>
			<UiButton
				v-else
				variant="secondary"
				size="xs"
				icon="generate"
				label="AI Setup"
				@click="showEasySetup = true"
			/>
		</UiBanner>

		<div class="chat-workspace-body">
			<Transition name="threads-backdrop-fade">
				<div
					v-if="showThreadList && threadsOpen && !isWideViewport"
					class="threads-drawer-backdrop"
					aria-hidden="true"
					@click="threadsOpen = false"
				/>
			</Transition>
			<Transition :name="isWideViewport ? 'threads-slide' : 'threads-drawer'">
				<div
					v-if="showThreadList && threadsOpen"
					class="threads-drawer"
				>
					<ChatThreadList
						:threads="threads"
						:active-thread-id="activeThreadId"
						:disabled="chat.sending.value"
						:show-close="!isWideViewport"
						@create="() => void handleCreateThread()"
						@select="(id) => void handleSelectThread(id)"
						@rename="(id, title) => void handleRenameThread(id, title)"
						@delete="(id) => void handleDeleteThread(id)"
						@close="threadsOpen = false"
					/>
				</div>
			</Transition>

			<div class="chat-container">
				<ChatPanel
					:messages="chat.messages.value"
					:loading="chat.loading.value"
					:sending="chat.sending.value"
					:clearing="chat.clearing.value"
					:error="chat.error.value"
					:can-retry="canRetry && chat.canRetry.value"
					:can-edit="canEdit && chat.canEdit.value"
					:can-regenerate="canRegenerate && chat.canRegenerate.value"
					:show-copy="showCopy"
					:show-speak="showSpeak"
					:show-system-prompt="showSystemPrompt && showThreadList"
					:has-system-prompt="Boolean(activeThread?.systemPrompt)"
					:show-header="true"
					:title="showThreadList ? (activeThread?.title ?? panelTitle) : panelTitle"
					:model-label="showModelBadge && !showModelPicker ? (appState.state.selectedModel || null) : null"
					:placeholder="placeholder"
					:empty-text="emptyText"
					:starter-prompts="starterPrompts"
					:voice="voice"
					:fill-height="fillHeight"
					@send="(text) => void chat.send(text)"
					@stop="chat.stop()"
					@retry="() => void chat.retry()"
					@open-system-prompt="openSystemPromptModal"
					@edit-message="(id, text) => void chat.editAndResend(id, text)"
					@regenerate-from="(id) => void chat.regenerateFrom(id)"
					@clear="() => void chat.clear()"
				>
					<template v-if="showModelPicker" #header-meta>
						<div class="inline-model-picker">
							<AiModelPicker
								:integrations="appState.state.integrations"
								:selected-integration-id="appState.state.selectedIntegrationId"
								:selected-model="appState.state.selectedModel"
								:models="appState.state.availableModels"
								:models-loading="appState.state.modelsLoading"
								:models-fallback-reason="appState.state.modelsFallbackReason"
								:disabled="chat.sending.value"
								placement="down"
								aria-label="Active chat model"
								:show-easy-setup="showSetupBanner"
								@select-integration="(id) => void appState.selectIntegration(id)"
								@select-model="(model) => void appState.setIntegrationModel(model)"
								@refresh-models="() => void appState.refreshModels()"
								@open-easy-setup="showEasySetup = true"
							/>
						</div>
					</template>
					<template v-if="showThreadList" #subheader>
						<ChatArticleAttachmentBar
							:articles="briefingArticles"
							:attached-article="activeThread?.attachedArticle ?? null"
							:selected-article-id="pendingTrimArticle?.record.id ?? activeThread?.attachedArticle?.id ?? ''"
							:disabled="chat.sending.value || chat.loading.value"
							@select-article="(id) => void handleSelectAttachedArticle(id)"
							@detach="() => void persistAttachedArticle(undefined)"
						/>
					</template>
				</ChatPanel>
			</div>
		</div>

		<UiModal
			v-if="showSystemPrompt && showThreadList"
			:open="showSystemPromptModal"
			title="Conversation System Prompt"
			@close="showSystemPromptModal = false"
		>
			<div class="system-prompt-body">
				<UiTextarea
					v-model="systemPromptDraft"
					label="System Instructions"
					:rows="5"
					placeholder="Optional instructions prepended to every request in this conversation..."
				/>
			</div>
			<template #footer>
				<UiButton
					variant="ghost"
					size="sm"
					label="Clear"
					@click="systemPromptDraft = ''"
				/>
				<UiButton
					variant="ghost"
					size="sm"
					label="Cancel"
					@click="showSystemPromptModal = false"
				/>
				<UiButton
					variant="primary"
					size="sm"
					icon="save"
					label="Save"
					@click="void saveSystemPrompt()"
				/>
			</template>
		</UiModal>

		<UiTextTrimModal
			v-if="showThreadList"
			:open="trimModalOpen"
			title="Summarize Attached Article"
			item-label="article"
			summary-label="Article Summary for Chat"
			:loading="trimLoading"
			:error="trimError"
			:original-tokens="pendingTrimArticle?.tokens ?? 0"
			:max-tokens="MAX_CHAT_ARTICLE_TOKENS"
			:summary="trimSummary"
			confirm-label="Attach Summary"
			keep-label="Attach Full Article"
			@update:summary="trimSummary = $event"
			@confirm="() => void handleConfirmTrimmedArticle()"
			@keep-original="() => void handleKeepFullArticle()"
			@retry="() => void runArticleTrimSummary()"
			@stop="() => void stopArticleTrimSummary()"
		/>

		<EasyAiSetupModal
			v-if="showSetupBanner || showModelPicker"
			:open="showEasySetup"
			:integrations="appState.state.integrations"
			:selected-integration-id="appState.state.selectedIntegrationId"
			:selected-model="appState.state.selectedModel"
			:cloud-demo-available="Boolean(cloudDemoConfig)"
			:cloud-demo-default-model="cloudDemoConfig?.defaultModel"
			@close="showEasySetup = false"
			@select-integration="(id) => void appState.selectIntegration(id)"
			@select-model="(model) => void appState.setIntegrationModel(model)"
			@add-in-browser="(model) => void handleAddInBrowser(model)"
			@enable-cloud-demo="(model) => void handleEnableCloudDemo(model)"
		/>
	</div>
</template>

<style scoped>
.ai-chat-workspace {
	display: flex;
	flex-direction: column;
	gap: var(--space-md);
	width: 100%;
	flex: 1 1 auto;
	min-height: 0;
}

.chat-workspace-body {
	display: flex;
	gap: var(--space-md);
	flex: 1 1 auto;
	min-height: 0;
}

.chat-container {
	flex: 1 1 auto;
	min-width: 0;
	min-height: 0;
	display: flex;
	flex-direction: column;
}

.inline-model-picker {
	min-width: 12rem;
	max-width: 18rem;
}

.system-prompt-body {
	display: flex;
	flex-direction: column;
	gap: var(--space-sm);
}

.threads-drawer {
	display: flex;
	min-height: 0;
}

.threads-drawer-backdrop {
	display: none;
}

.threads-backdrop-fade-enter-active,
.threads-backdrop-fade-leave-active {
	transition: opacity 0.22s ease;
}

.threads-backdrop-fade-enter-from,
.threads-backdrop-fade-leave-to {
	opacity: 0;
}

.threads-drawer-enter-active,
.threads-drawer-leave-active {
	transition: transform 0.22s ease;
}

.threads-drawer-enter-from,
.threads-drawer-leave-to {
	transform: translateX(100%);
}

.threads-slide-enter-active,
.threads-slide-leave-active {
	transition: opacity 0.18s ease, transform 0.18s ease;
}

.threads-slide-enter-from,
.threads-slide-leave-to {
	opacity: 0;
	transform: translateX(-0.75rem);
}

@media (max-width: 768px) {
	.chat-workspace-body {
		flex-direction: column;
	}

	.threads-drawer-backdrop {
		display: block;
		position: fixed;
		inset: 0;
		z-index: 59;
		background: rgba(0, 0, 0, 0.45);
	}

	.threads-drawer {
		position: fixed;
		inset-block: 0;
		right: 0;
		z-index: 60;
	}

	.inline-model-picker {
		display: none;
	}
}
</style>
