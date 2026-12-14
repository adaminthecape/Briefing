<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import type { BriefingQaMessage } from '@/state/briefingState.js';
import UiBadge from '@/components/ui/UiBadge.vue';
import UiBanner from '@/components/ui/UiBanner.vue';
import UiButton from '@/components/ui/UiButton.vue';
import UiCard from '@/components/ui/UiCard.vue';
import UiHeading from '@/components/ui/UiHeading.vue';
import UiInput from '@/components/ui/UiInput.vue';

const props = defineProps<{
	articleTitle: string;
	messages: readonly BriefingQaMessage[];
	loading: boolean;
	error: string | null;
	pausedForQa: boolean;
}>();

const emit = defineEmits<{
	ask: [question: string];
	resumeAudio: [];
}>();

const questionInput = ref('');
const messagesContainer = ref<HTMLElement | null>(null);

watch(
	() => [
		props.messages.length,
		props.messages[props.messages.length - 1]?.content ?? '',
	],
	() => {
		const el = messagesContainer.value;
		if (el) {
			el.scrollTop = el.scrollHeight;
		}
	},
	{ flush: 'post' },
);

const STARTER_CHIPS = [
	'What are the main counterarguments?',
	'Explain this in 2 sentences',
	'What key evidence or numbers are cited?',
];

const availableStarters = computed(() =>
	STARTER_CHIPS.filter(
		(chip) => !props.messages.some((m) => m.role === 'user' && m.content === chip),
	),
);

function handleSend(): void {
	const trimmed = questionInput.value.trim();
	if (!trimmed || props.loading) return;
	questionInput.value = '';
	emit('ask', trimmed);
}

function handleStarterClick(prompt: string): void {
	if (props.loading) return;
	emit('ask', prompt);
}
</script>

<template>
	<UiCard class="qa-card" padding="sm">
		<div class="qa-header">
			<div class="qa-header-top">
				<UiHeading :level="3">Ask the Article</UiHeading>
				<UiButton
					v-if="pausedForQa"
					class="qa-resume-btn"
					variant="secondary"
					size="sm"
					icon="play"
					@click="emit('resumeAudio')"
				>
					Resume audio
				</UiButton>
			</div>
			<p class="qa-subtitle" :title="articleTitle">
				Grounded Q&amp;A on {{ articleTitle }}
			</p>
		</div>

		<div
			v-if="availableStarters.length > 0"
			class="starter-chips"
			aria-label="Suggested questions"
		>
			<UiButton
				v-for="chip in availableStarters"
				:key="chip"
				variant="ghost"
				size="sm"
				:disabled="loading"
				@click="handleStarterClick(chip)"
			>
				{{ chip }}
			</UiButton>
		</div>

		<UiBanner v-if="error" :message="error" variant="error" />

		<div ref="messagesContainer" class="qa-messages" role="log" aria-live="polite">
			<p v-if="messages.length === 0" class="qa-empty">
				Ask a follow-up question—your AI assistant answers directly from the article content.
			</p>
			<div
				v-for="msg in messages"
				:key="msg.id"
				class="qa-message"
				:class="`role-${msg.role}`"
			>
				<div class="qa-role-row">
					<span class="qa-role">{{ msg.role === 'user' ? 'You' : 'Briefing AI' }}</span>
					<div v-if="msg.toolNames && msg.toolNames.length > 0" class="qa-tools">
						<UiBadge v-for="tool in msg.toolNames" :key="tool" variant="default">
							{{ tool }}
						</UiBadge>
					</div>
				</div>
				<p class="qa-body">{{ msg.content || (loading ? 'Thinking...' : '') }}</p>
			</div>
		</div>

		<form class="qa-composer" @submit.prevent="handleSend">
			<div class="qa-input-wrap">
				<UiInput
					v-model="questionInput"
					placeholder="Ask anything about this article..."
					:disabled="loading"
				/>
			</div>
			<UiButton
				type="submit"
				variant="primary"
				icon="send"
				:loading="loading"
				:disabled="loading || !questionInput.trim()"
			>
				Ask
			</UiButton>
		</form>
	</UiCard>
</template>

<style scoped>
.qa-card {
	display: flex;
	flex-direction: column;
	gap: var(--space-sm);
}

.qa-header {
	display: flex;
	flex-direction: column;
	gap: 0.15rem;
	min-width: 0;
}

.qa-header-top {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: var(--space-xs);
}

.qa-resume-btn {
	flex-shrink: 0;
	white-space: nowrap;
}

.qa-subtitle {
	margin: 0;
	font-size: 0.84rem;
	color: var(--text);
	opacity: 0.85;
	white-space: nowrap;
	overflow: hidden;
	text-overflow: ellipsis;
}

.starter-chips {
	display: flex;
	flex-wrap: wrap;
	gap: var(--space-xs);
}

.qa-messages {
	display: flex;
	flex-direction: column;
	gap: var(--space-sm);
	max-height: 26rem;
	overflow-y: auto;
	padding: var(--space-xs) 0;
}

.qa-empty {
	margin: 0;
	font-size: 0.88rem;
	color: var(--text);
	opacity: 0.8;
	line-height: 1.5;
}

.qa-message {
	padding: var(--space-sm);
	border-radius: var(--radius-md);
	border: 1px solid var(--border);
	background: var(--bg);
}

.qa-message.role-assistant {
	background: var(--code-bg);
}

.qa-role-row {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	justify-content: space-between;
	gap: var(--space-xs);
	margin-bottom: var(--space-xs);
}

.qa-role {
	font-size: 0.78rem;
	font-weight: 700;
	color: var(--text-h);
}

.qa-tools {
	display: flex;
	flex-wrap: wrap;
	gap: var(--space-xs);
}

.qa-body {
	margin: 0;
	font-size: 0.9rem;
	line-height: 1.55;
	white-space: pre-wrap;
	color: var(--text);
}

.qa-composer {
	display: flex;
	align-items: center;
	gap: var(--space-xs);
}

.qa-input-wrap {
	flex: 1 1 auto;
}
</style>
