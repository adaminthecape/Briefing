<script setup lang="ts">
import { ref, type DeepReadonly } from 'vue';
import AppIcon from '@/components/common/AppIcon.vue';
import MarkdownViewer from '@/components/common/MarkdownViewer.vue';
import UiButton from '@/components/ui/UiButton.vue';
import type { ChatMessageItem } from '@/state/chatState.js';

defineProps<{
	message: DeepReadonly<ChatMessageItem>;
}>();

const showReasoning = ref(false);
</script>

<template>
	<article class="chat-message" :class="[message.role, { streaming: message.streaming }]">
		<header class="message-meta">
			<span class="message-role">{{ message.role === 'user' ? 'You' : 'Assistant' }}</span>
			<span v-if="message.createdAt" class="message-time">{{ message.createdAt }}</span>
		</header>

		<div v-if="message.reasoning" class="reasoning-block">
			<UiButton
				variant="ghost"
				size="xs"
				:icon="showReasoning ? 'chevron-down' : 'chevron-right'"
				label="Reasoning"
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
			<template v-if="message.role === 'user'">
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
}

.message-role {
	font-weight: 600;
	color: var(--text-h);
}

.message-time {
	opacity: 0.7;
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
