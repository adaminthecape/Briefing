<script setup lang="ts">
import { computed, onUnmounted, ref, type DeepReadonly } from 'vue';
import AppIcon from '@/components/common/AppIcon.vue';
import MarkdownViewer from '@/components/common/MarkdownViewer.vue';
import UiBadge from '@/components/ui/UiBadge.vue';
import UiButton from '@/components/ui/UiButton.vue';
import UiTextarea from '@/components/ui/UiTextarea.vue';
import { isAnyTtsSupported, speakWithVoice, stopSpeaking } from '@/services/tts.js';
import type { ChatMessageItem } from '@/state/chatState.js';
import { useVoiceState } from '@/state/voiceState.js';

const props = withDefaults(
	defineProps<{
		message: DeepReadonly<ChatMessageItem>;
		canEdit?: boolean;
		canRegenerate?: boolean;
		showCopy?: boolean;
		showSpeak?: boolean;
		disabled?: boolean;
	}>(),
	{
		canEdit: false,
		canRegenerate: false,
		showCopy: true,
		showSpeak: true,
		disabled: false,
	},
);

const emit = defineEmits<{
	edit: [id: string, text: string];
	regenerate: [id: string];
}>();

const { selectedVoice } = useVoiceState();
const showReasoning = ref(false);
const copied = ref(false);
const speaking = ref(false);
const editing = ref(false);
const editDraft = ref('');
const ttsSupported = isAnyTtsSupported();

let copyTimer: number | null = null;

const formattedTime = computed(() => {
	const raw = props.message.createdAt;
	if (!raw) {
		return '';
	}
	const date = new Date(raw);
	if (Number.isNaN(date.getTime())) {
		return raw;
	}
	const now = new Date();
	const sameDay =
		date.getFullYear() === now.getFullYear() &&
		date.getMonth() === now.getMonth() &&
		date.getDate() === now.getDate();
	if (sameDay) {
		return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
	}
	return date.toLocaleDateString([], { month: 'short', day: 'numeric' }) +
		' ' +
		date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
});

async function handleCopy(): Promise<void> {
	if (!props.message.text) {
		return;
	}
	await navigator.clipboard?.writeText(props.message.text);
	copied.value = true;
	if (copyTimer !== null) {
		window.clearTimeout(copyTimer);
	}
	copyTimer = window.setTimeout(() => {
		copied.value = false;
	}, 1500);
}

async function handleToggleSpeak(): Promise<void> {
	if (speaking.value) {
		stopSpeaking();
		speaking.value = false;
		return;
	}
	if (!props.message.text) {
		return;
	}
	try {
		await speakWithVoice(props.message.text, selectedVoice.value, {
			onStart: () => {
				speaking.value = true;
			},
			onEnd: () => {
				speaking.value = false;
			},
		});
	} catch {
		speaking.value = false;
	}
}

function startEdit(): void {
	editDraft.value = props.message.text;
	editing.value = true;
}

function cancelEdit(): void {
	editing.value = false;
	editDraft.value = '';
}

function submitEdit(): void {
	const trimmed = editDraft.value.trim();
	if (!trimmed) {
		return;
	}
	editing.value = false;
	emit('edit', props.message.id, trimmed);
}

onUnmounted(() => {
	if (copyTimer !== null) {
		window.clearTimeout(copyTimer);
	}
	if (speaking.value) {
		stopSpeaking();
	}
});
</script>

<template>
	<article class="chat-message" :class="[message.role, { streaming: message.streaming }]">
		<header class="message-meta">
			<div class="message-meta-left">
				<span class="message-role">{{ message.role === 'user' ? 'You' : 'Assistant' }}</span>
				<UiBadge v-if="message.role === 'assistant' && message.model" class="message-model">
					{{ message.model }}
				</UiBadge>
				<UiBadge v-if="message.aborted" variant="accent" class="message-stopped">
					Stopped
				</UiBadge>
			</div>
			<div class="message-meta-right">
				<div v-if="!message.streaming && !editing" class="message-actions">
					<UiButton
						v-if="showCopy && message.text"
						variant="ghost"
						size="xs"
						:icon="copied ? 'check' : 'copy'"
						:aria-label="copied ? 'Copied' : 'Copy message'"
						:tooltip="copied ? 'Copied!' : 'Copy message'"
						@click="void handleCopy()"
					/>
					<UiButton
						v-if="showSpeak && message.role === 'assistant' && ttsSupported && message.text"
						variant="ghost"
						size="xs"
						:icon="speaking ? 'stop' : 'volume-high'"
						:aria-label="speaking ? 'Stop reading' : 'Read aloud'"
						:tooltip="speaking ? 'Stop reading' : 'Read aloud'"
						@click="void handleToggleSpeak()"
					/>
					<UiButton
						v-if="message.role === 'user' && canEdit && !disabled"
						variant="ghost"
						size="xs"
						icon="edit"
						aria-label="Edit message"
						tooltip="Edit & resend"
						@click="startEdit"
					/>
					<UiButton
						v-if="message.role === 'assistant' && canRegenerate && !disabled"
						variant="ghost"
						size="xs"
						icon="reset"
						aria-label="Regenerate response"
						tooltip="Regenerate from here"
						@click="emit('regenerate', message.id)"
					/>
				</div>
				<span v-if="formattedTime" class="message-time" :title="message.createdAt">{{ formattedTime }}</span>
			</div>
		</header>

		<div v-if="message.reasoning" class="reasoning-block">
			<UiButton
				variant="ghost"
				size="xs"
				:icon="showReasoning ? 'chevron-down' : 'chevron-right'"
				:label="message.streaming && !message.text ? 'Thinking...' : 'Reasoning'"
				class="reasoning-toggle"
				:aria-expanded="showReasoning"
				@click="showReasoning = !showReasoning"
			/>
			<pre v-if="showReasoning" class="reasoning-text">{{ message.reasoning }}</pre>
		</div>

		<div v-if="message.tools && message.tools.length > 0" class="tool-calls" aria-label="Tool calls">
			<span
				v-for="(tool, idx) in message.tools"
				:key="`${tool.name}-${idx}`"
				class="tool-pill"
				:class="{ ok: tool.ok, err: !tool.ok }"
				:title="tool.detail"
			>
				<AppIcon :name="tool.ok ? 'check' : 'close'" />
				<span>{{ tool.name }}</span>
			</span>
		</div>

		<div class="message-body">
			<template v-if="editing">
				<div class="edit-box">
					<UiTextarea
						v-model="editDraft"
						:rows="3"
						aria-label="Edit message"
					/>
					<div class="edit-actions">
						<UiButton
							variant="ghost"
							size="xs"
							label="Cancel"
							@click="cancelEdit"
						/>
						<UiButton
							variant="primary"
							size="xs"
							icon="send"
							label="Save & Send"
							:disabled="!editDraft.trim()"
							@click="submitEdit"
						/>
					</div>
				</div>
			</template>
			<template v-else-if="message.role === 'user'">
				<p class="user-text">{{ message.text }}</p>
			</template>
			<template v-else>
				<div v-if="message.streaming && !message.text" class="typing-indicator" aria-label="Generating response">
					<span class="dot" />
					<span class="dot" />
					<span class="dot" />
				</div>
				<template v-else>
					<MarkdownViewer :content="message.text" empty-text="" />
					<span v-if="message.streaming" class="stream-cursor" aria-hidden="true" />
				</template>
			</template>
		</div>
	</article>
</template>

<style scoped>
.chat-message {
	display: flex;
	flex-direction: column;
	gap: 0.35rem;
	padding: 0.65rem 0.85rem;
	border-radius: var(--radius-md);
	border: 1px solid var(--border);
	background: var(--bg);
	max-width: 88%;
	text-align: left;
}

.chat-message.user {
	align-self: flex-end;
	border-color: var(--accent-border);
	background: var(--accent-bg);
}

.chat-message.assistant {
	align-self: flex-start;
	width: 100%;
	max-width: 92%;
}

.message-meta {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 0.75rem;
	font-size: 0.75rem;
	color: var(--text);
	min-height: 1.5rem;
}

.message-meta-left {
	display: flex;
	align-items: center;
	gap: var(--space-xs);
	min-width: 0;
	flex-wrap: wrap;
}

.message-meta-right {
	display: flex;
	align-items: center;
	gap: var(--space-xs);
	flex-shrink: 0;
}

.message-actions {
	display: inline-flex;
	align-items: center;
	gap: 0.15rem;
	opacity: 0.65;
	transition: opacity 0.15s ease;
}

.chat-message:hover .message-actions,
.chat-message:focus-within .message-actions {
	opacity: 1;
}

.message-role {
	font-weight: 600;
	color: var(--text-h);
}

.message-model {
	font-family: var(--mono);
	font-size: 0.68rem;
}

.message-stopped {
	font-size: 0.68rem;
}

.message-time {
	opacity: 0.7;
	white-space: nowrap;
}

.edit-box {
	display: flex;
	flex-direction: column;
	gap: var(--space-xs);
	min-width: 16rem;
}

.edit-actions {
	display: flex;
	justify-content: flex-end;
	gap: var(--space-xs);
}

.reasoning-block {
	display: flex;
	flex-direction: column;
	gap: 0.3rem;
}

.reasoning-toggle.ui-btn {
	align-self: flex-start;
	display: inline-flex;
	align-items: center;
	gap: 0.3rem;
	padding: 0;
	min-height: 0;
	border: none;
	border-radius: 0;
	background: transparent;
	color: var(--text);
	opacity: 0.78;
	font: inherit;
	font-size: 0.78rem;
	font-weight: 500;
	line-height: 1.3;
	cursor: pointer;
}

.reasoning-toggle.ui-btn:hover {
	opacity: 1;
	color: var(--text-h);
	background: transparent;
}

.reasoning-text {
	margin: 0;
	padding: 0.5rem 0.65rem;
	border-radius: var(--radius-md);
	border: 1px solid var(--border);
	background: var(--code-bg);
	font-family: var(--mono);
	font-size: 0.78rem;
	line-height: 1.45;
	white-space: pre-wrap;
	word-break: break-word;
	color: var(--text);
}

.tool-calls {
	display: flex;
	flex-wrap: wrap;
	gap: 0.35rem;
}

.tool-pill {
	display: inline-flex;
	align-items: center;
	gap: 0.25rem;
	font-size: 0.72rem;
	font-family: var(--mono);
	padding: 0.1rem 0.45rem;
	border-radius: var(--radius-pill);
	border: 1px solid var(--border);
	background: var(--code-bg);
	color: var(--text-h);
}

.tool-pill.err {
	border-color: var(--danger);
	color: var(--danger);
}

.user-text {
	margin: 0;
	font-size: 0.92rem;
	line-height: 1.5;
	color: var(--text-h);
	white-space: pre-wrap;
	word-break: break-word;
}

.typing-indicator {
	display: inline-flex;
	align-items: center;
	gap: 0.3rem;
	padding: 0.25rem 0;
}

.dot {
	width: 0.4rem;
	height: 0.4rem;
	border-radius: var(--radius-pill);
	background: var(--text);
	opacity: 0.5;
	animation: pulse 1.2s infinite ease-in-out;
}

.dot:nth-child(2) {
	animation-delay: 0.2s;
}

.dot:nth-child(3) {
	animation-delay: 0.4s;
}

.stream-cursor {
	display: inline-block;
	width: 0.45rem;
	height: 0.95em;
	margin-left: 0.15rem;
	vertical-align: text-bottom;
	background: var(--accent);
	animation: blink 0.9s steps(2, start) infinite;
}

.message-model {
	max-width: 14rem;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

@media (max-width: 768px) {
	.message-model {
		display: none;
	}
}

@keyframes pulse {
	0%, 80%, 100% {
		opacity: 0.3;
		transform: scale(0.85);
	}
	40% {
		opacity: 0.95;
		transform: scale(1);
	}
}

@keyframes blink {
	to {
		visibility: hidden;
	}
}
</style>
