<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
import { stopSpeaking } from '@/services/tts.js';
import {
	clearInterviewError,
	finishInterview,
	requestHint,
	retryLastMessage,
	setAutoSpeak,
	skipToNextQuestion,
	submitAnswer,
	useInterviewState,
} from '@/state/interviewState.js';
import { navigateTo } from '@/state/navigationState.js';
import AppIcon from '@/components/common/AppIcon.vue';
import MarkdownViewer from '@/components/common/MarkdownViewer.vue';
import VoiceTextInput from '@/components/speech/VoiceTextInput.vue';
import UiBadge from '@/components/ui/UiBadge.vue';
import UiBanner from '@/components/ui/UiBanner.vue';
import UiButton from '@/components/ui/UiButton.vue';
import UiCard from '@/components/ui/UiCard.vue';
import UiPageHeader from '@/components/ui/UiPageHeader.vue';
import UiProgressBar from '@/components/ui/UiProgressBar.vue';

const { state } = useInterviewState();

const draftAnswer = ref('');
const feedRef = ref<HTMLElement | null>(null);
const elapsedSeconds = ref(0);
let timerId: ReturnType<typeof setInterval> | null = null;

const session = computed(() => state.activeSession);
const hasCandidateTurn = computed(
	() => session.value?.turns.some((t) => t.role === 'candidate') ?? false,
);
const canSkipQuestion = computed(
	() =>
		Boolean(session.value) &&
		session.value!.status === 'in_progress' &&
		session.value!.currentQuestionIndex < session.value!.targetQuestions - 1,
);

const progressPercent = computed(() => {
	if (!session.value) return 0;
	const current = Math.min(session.value.currentQuestionIndex + 1, session.value.targetQuestions);
	return Math.round((current / session.value.targetQuestions) * 100);
});

const formattedElapsed = computed(() => {
	const mins = Math.floor(elapsedSeconds.value / 60);
	const secs = elapsedSeconds.value % 60;
	return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
});

async function handleSubmit(): Promise<void> {
	const text = draftAnswer.value.trim();
	if (!text || state.submitting) return;
	draftAnswer.value = '';
	await submitAnswer(text);
}

function handleKeydown(event: KeyboardEvent): void {
	if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
		event.preventDefault();
		void handleSubmit();
	}
}

async function scrollFeedToBottom(): Promise<void> {
	await nextTick();
	if (feedRef.value) {
		feedRef.value.scrollTop = feedRef.value.scrollHeight;
	}
}

watch(
	() => [session.value?.id, session.value?.turns.length, state.streamingReply, state.submitting],
	() => {
		void scrollFeedToBottom();
	},
	{ immediate: true },
);

onMounted(() => {
	void scrollFeedToBottom();
	timerId = setInterval(() => {
		if (session.value?.status === 'in_progress') {
			elapsedSeconds.value += 1;
		}
	}, 1000);
});

onUnmounted(() => {
	if (timerId !== null) clearInterval(timerId);
	stopSpeaking();
});
</script>

<template>
	<main class="interview-view">
		<UiPageHeader
			:title="session ? session.templateName : 'Mock Interview'"
			:subtitle="session ? `${session.role} (${session.seniority})` : 'No active session'"
			show-back
			@back="navigateTo('home')"
		>
			<template v-if="session" #actions>
				<UiButton
					variant="ghost"
					size="sm"
					:icon="state.autoSpeak ? 'volume-high' : 'volume-mute'"
					@click="setAutoSpeak(!state.autoSpeak)"
				>
					{{ state.autoSpeak ? 'Voice On' : 'Voice Off' }}
				</UiButton>
				<UiButton
					variant="secondary"
					size="sm"
					icon="check"
					:disabled="state.submitting"
					@click="void finishInterview()"
				>
					Finish & Score
				</UiButton>
			</template>
		</UiPageHeader>

		<UiCard v-if="!session" padding="lg">
			<p class="empty-copy">No interview is currently active. Return Home to start one.</p>
			<UiButton variant="primary" size="sm" @click="navigateTo('home')">
				Back to Templates
			</UiButton>
		</UiCard>

		<template v-else>
			<UiCard padding="sm" class="status-strip">
				<div class="status-meta">
					<span class="progress-label">
						Question {{ Math.min(session.currentQuestionIndex + 1, session.targetQuestions) }}
						of {{ session.targetQuestions }}
					</span>
					<div class="status-badges">
						<UiBadge variant="accent">{{ session.currentStage }}</UiBadge>
						<UiBadge>{{ formattedElapsed }}</UiBadge>
					</div>
				</div>
				<UiProgressBar :value="progressPercent" label="Interview progress" />
			</UiCard>

			<UiBanner
				v-if="state.error"
				variant="error"
				:message="state.error"
				dismissible
				@dismiss="clearInterviewError"
			/>

			<div ref="feedRef" class="transcript-feed" role="log" aria-live="polite">
				<article
					v-for="turn in session.turns"
					:key="turn.id"
					class="turn-card"
					:class="turn.role"
				>
					<div class="turn-header">
						<UiBadge
							v-if="turn.role === 'hint'"
							variant="accent"
							class="turn-hint-badge"
						>
							<AppIcon name="bullseye" />
							<span>Hint</span>
						</UiBadge>
						<UiBadge v-else :variant="turn.role === 'interviewer' ? 'accent' : 'default'">
							{{ turn.role === 'interviewer' ? 'Interviewer' : 'You' }}
						</UiBadge>
						<span class="turn-meta">Q{{ turn.questionIndex + 1 }} · {{ turn.stage }}</span>
					</div>
					<MarkdownViewer :content="turn.content" />
				</article>

				<article v-if="state.streamingReply" class="turn-card interviewer">
					<div class="turn-header">
						<UiBadge variant="accent">Interviewer</UiBadge>
						<span class="turn-meta">Responding…</span>
					</div>
					<MarkdownViewer :content="state.streamingReply" />
				</article>

				<article
					v-else-if="state.submitting"
					class="turn-card interviewer"
					aria-live="polite"
				>
					<div class="turn-header">
						<UiBadge variant="accent">Interviewer</UiBadge>
						<span class="turn-meta">Thinking…</span>
					</div>
					<div class="typing-indicator" aria-label="Generating response">
						<span class="dot" />
						<span class="dot" />
						<span class="dot" />
					</div>
				</article>
			</div>

			<UiCard padding="md" class="composer-card">
				<VoiceTextInput
					v-model="draftAnswer"
					voice
					placeholder="Speak using the mic or type your answer… (Ctrl+Enter to submit)"
					:rows="3"
					:disabled="state.submitting"
					@keydown="handleKeydown"
				/>
				<div class="composer-actions">
					<div class="composer-left-actions">
						<UiButton
							variant="ghost"
							size="sm"
							icon="bullseye"
							:disabled="state.submitting"
							@click="void requestHint()"
						>
							Hint
						</UiButton>
						<UiButton
							v-if="hasCandidateTurn"
							variant="ghost"
							size="sm"
							icon="reset"
							:disabled="state.submitting"
							@click="void retryLastMessage()"
						>
							Retry
						</UiButton>
						<UiButton
							v-if="canSkipQuestion"
							variant="ghost"
							size="sm"
							icon="chevron-right"
							:disabled="state.submitting"
							@click="void skipToNextQuestion()"
						>
							Skip
						</UiButton>
					</div>
					<UiButton
						variant="primary"
						size="sm"
						icon="send"
						:disabled="!draftAnswer.trim() || state.submitting"
						:loading="state.submitting"
						@click="void handleSubmit()"
					>
						Answer
					</UiButton>
				</div>
			</UiCard>
		</template>
	</main>
</template>

<style scoped>
.interview-view {
	display: flex;
	flex-direction: column;
	gap: var(--space-md);
	padding: 0 var(--space-lg) var(--space-lg);
	max-width: 920px;
	width: 100%;
	flex: 1 1 auto;
	min-height: 0;
	overflow: hidden;
	margin: 0 auto;
	box-sizing: border-box;
}

.status-strip {
	display: flex;
	flex-direction: column;
	gap: var(--space-xs);
	flex-shrink: 0;
}

.status-meta {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: var(--space-sm);
}

.progress-label {
	font-weight: 600;
	color: var(--text-h);
	font-size: 0.9rem;
}

.status-badges {
	display: flex;
	gap: var(--space-xs);
}

.transcript-feed {
	flex: 1 1 0;
	min-height: 0;
	overflow-y: auto;
	display: flex;
	flex-direction: column;
	gap: var(--space-sm);
	padding: var(--space-sm);
	border: 1px solid var(--border);
	border-radius: var(--radius-md);
	background: var(--code-bg);
}

.turn-card {
	display: flex;
	flex-direction: column;
	gap: 0.35rem;
	padding: var(--space-md);
	border-radius: var(--radius-md);
	border: 1px solid var(--border);
	background: var(--bg);
	box-shadow: none;
	flex-shrink: 0;
}

.turn-card.candidate {
	border-color: var(--accent-border);
	background: var(--accent-bg);
}

.turn-card.hint {
	border-style: dashed;
	border-color: var(--accent-border);
	border-left: 3px solid var(--accent);
	background: color-mix(in srgb, var(--accent) 10%, var(--code-bg));
}

.turn-hint-badge {
	display: inline-flex;
	align-items: center;
	gap: 0.3rem;
}

.turn-header {
	display: flex;
	align-items: center;
	justify-content: space-between;
	margin-bottom: var(--space-xs);
}

.turn-meta {
	font-size: 0.78rem;
	color: var(--text);
	opacity: 0.75;
}

.composer-card {
	display: flex;
	flex-direction: column;
	gap: var(--space-sm);
	flex-shrink: 0;
}

.composer-actions {
	display: flex;
	justify-content: space-between;
	align-items: center;
}

.composer-left-actions {
	display: flex;
	align-items: center;
	gap: var(--space-xs);
}

.typing-indicator {
	display: inline-flex;
	align-items: center;
	gap: 0.35rem;
	padding: 0.25rem 0;
}

.typing-indicator .dot {
	width: 0.45rem;
	height: 0.45rem;
	border-radius: 999px;
	background: var(--accent);
	opacity: 0.45;
	animation: pulse-dot 1.2s infinite ease-in-out;
}

.typing-indicator .dot:nth-child(2) {
	animation-delay: 0.2s;
}

.typing-indicator .dot:nth-child(3) {
	animation-delay: 0.4s;
}

@keyframes pulse-dot {
	0%,
	80%,
	100% {
		opacity: 0.35;
		transform: scale(0.85);
	}
	40% {
		opacity: 1;
		transform: scale(1.1);
	}
}

.empty-copy {
	margin: 0 0 var(--space-md);
	color: var(--text);
}
</style>
