<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue';
import { isAnyTtsSupported, speakWithVoice, stopSpeaking } from '@/services/tts.js';
import type { VoicePickerOption } from '@/state/voiceState.js';
import AppIcon from '@/components/common/AppIcon.vue';
import UiButton from '@/components/ui/UiButton.vue';

const VOICE_TEST_SAMPLE = 'Hello! This is a preview of your selected voice.';

const props = withDefaults(
	defineProps<{
		selectedVoice: string;
		options: readonly VoicePickerOption[];
		disabled?: boolean;
	}>(),
	{
		disabled: false,
	},
);

const emit = defineEmits<{
	selectVoice: [voiceId: string];
	openEasyVoiceSetup: [];
}>();

const open = ref(false);
const testing = ref(false);
const rootRef = ref<HTMLElement | null>(null);
const ttsSupported = isAnyTtsSupported();

const selectedLabel = computed(() => {
	const match = props.options.find((opt) => opt.id === props.selectedVoice);
	return match?.label ?? (props.selectedVoice || 'Select voice...');
});

const groupedOptions = computed(() => {
	const groups = new Map<string, VoicePickerOption[]>();
	for (const opt of props.options) {
		const list = groups.get(opt.group) ?? [];
		list.push(opt);
		groups.set(opt.group, list);
	}
	return [...groups.entries()];
});

function toggleOpen(): void {
	if (props.disabled || props.options.length === 0) {
		return;
	}
	open.value = !open.value;
}

function close(): void {
	open.value = false;
}

function handleSelect(voiceId: string): void {
	if (props.disabled) {
		return;
	}
	if (voiceId !== props.selectedVoice) {
		emit('selectVoice', voiceId);
	}
	close();
}

function handlePointerDown(event: PointerEvent): void {
	if (!open.value) {
		return;
	}
	const target = event.target;
	if (target instanceof Node && rootRef.value && !rootRef.value.contains(target)) {
		close();
	}
}

function handleKeydown(event: KeyboardEvent): void {
	if (open.value && event.key === 'Escape') {
		close();
	}
}

async function handleTestVoice(): Promise<void> {
	if (testing.value) {
		stopSpeaking();
		testing.value = false;
		return;
	}
	if (props.disabled || !props.selectedVoice || !ttsSupported) {
		return;
	}
	try {
		await speakWithVoice(VOICE_TEST_SAMPLE, props.selectedVoice, {
			onStart: () => {
				testing.value = true;
			},
			onEnd: () => {
				testing.value = false;
			},
		});
	} catch {
		testing.value = false;
	}
}

onMounted(() => {
	document.addEventListener('pointerdown', handlePointerDown);
	window.addEventListener('keydown', handleKeydown);
});

onUnmounted(() => {
	if (testing.value) {
		stopSpeaking();
	}
	document.removeEventListener('pointerdown', handlePointerDown);
	window.removeEventListener('keydown', handleKeydown);
});
</script>

<template>
	<div ref="rootRef" class="sidebar-voice-picker" aria-label="Default voice model selection">
		<div class="voice-picker-row">
			<UiButton
				variant="secondary"
				size="xs"
				align="start"
				block
				class="voice-picker-trigger"
				:disabled="disabled || options.length === 0"
				:aria-expanded="open"
				aria-haspopup="listbox"
				aria-label="Default voice model selection"
				@click="toggleOpen"
			>
				<AppIcon name="volume-high" class="trigger-icon" />
				<span class="trigger-value">
					<span class="trigger-prefix">Voice</span>
					<span class="trigger-sep" aria-hidden="true">/</span>
					<span class="trigger-voice">{{ selectedLabel }}</span>
				</span>
				<AppIcon
					:name="open ? 'chevron-down' : 'chevron-up'"
					class="trigger-chevron"
				/>
			</UiButton>

			<UiButton
				variant="ghost"
				size="xs"
				class="voice-test-btn"
				:disabled="disabled || !selectedVoice || !ttsSupported"
				:tooltip="testing ? 'Stop voice test' : 'Test selected voice'"
				tooltip-position="top"
				:aria-label="testing ? 'Stop voice test' : 'Test selected voice'"
				@click="void handleTestVoice()"
			>
				<AppIcon :name="testing ? 'stop' : 'play'" />
			</UiButton>

			<UiButton
				variant="ghost"
				size="xs"
				class="easy-setup-btn"
				:disabled="disabled"
				tooltip="Easy Voice Setup"
				tooltip-position="top"
				aria-label="Easy Voice Setup"
				@click="emit('openEasyVoiceSetup')"
			>
				<AppIcon name="generate" />
			</UiButton>
		</div>

		<div
			v-if="open"
			class="voice-picker-panel"
			role="listbox"
			aria-label="Default voice model selection"
		>
			<div v-for="[groupName, items] in groupedOptions" :key="groupName" class="voice-group">
				<div class="voice-group-label">{{ groupName }}</div>
				<button
					v-for="item in items"
					:key="item.id"
					type="button"
					role="option"
					:aria-selected="item.id === selectedVoice"
					class="voice-option-btn"
					:class="{ selected: item.id === selectedVoice }"
					@click="handleSelect(item.id)"
				>
					<span class="voice-option-name">{{ item.label }}</span>
					<AppIcon v-if="item.id === selectedVoice" name="check" class="voice-check" />
				</button>
			</div>
		</div>
	</div>
</template>

<style scoped>
.sidebar-voice-picker {
	position: relative;
	width: 100%;
	min-width: 0;
	margin-bottom: 0.35rem;
}

.voice-picker-row {
	display: flex;
	align-items: center;
	gap: var(--space-xs);
	min-width: 0;
}

.voice-picker-trigger {
	flex: 1;
	min-width: 0;
	padding: 0.3rem 0.45rem;
}

.voice-picker-trigger :deep(.ui-btn-label) {
	display: flex;
	align-items: center;
	gap: var(--space-xs);
	width: 100%;
	min-width: 0;
}

.trigger-icon {
	font-size: 0.75rem;
	color: var(--accent);
	flex-shrink: 0;
}

.trigger-value {
	display: flex;
	align-items: center;
	gap: 0.25rem;
	flex: 1;
	min-width: 0;
	overflow: hidden;
	font-size: 0.78rem;
}

.trigger-prefix {
	color: var(--text);
	opacity: 0.8;
	flex-shrink: 0;
}

.trigger-sep {
	color: var(--text);
	opacity: 0.5;
	flex-shrink: 0;
}

.trigger-voice {
	color: var(--text-h);
	font-weight: 500;
	flex: 1;
	min-width: 0;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.trigger-chevron {
	font-size: 0.65rem;
	color: var(--text);
	opacity: 0.75;
	flex-shrink: 0;
	margin-left: auto;
}

.voice-test-btn,
.easy-setup-btn {
	width: 1.65rem;
	height: 1.65rem;
	padding: 0;
	flex-shrink: 0;
}

.voice-picker-panel {
	position: absolute;
	left: 0;
	right: 0;
	bottom: calc(100% + 0.35rem);
	z-index: 60;
	max-height: 15rem;
	overflow-y: auto;
	padding: var(--space-xs);
	border: 1px solid var(--border);
	border-radius: var(--radius-md);
	background: var(--code-bg);
	box-shadow: var(--shadow);
	display: flex;
	flex-direction: column;
	gap: 0.35rem;
}

.voice-group {
	display: flex;
	flex-direction: column;
	gap: 0.1rem;
}

.voice-group-label {
	padding: 0.2rem 0.4rem;
	font-size: 0.7rem;
	font-weight: 600;
	text-transform: uppercase;
	letter-spacing: 0.04em;
	color: var(--text);
	opacity: 0.65;
}

.voice-option-btn {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 0.35rem;
	width: 100%;
	padding: 0.3rem 0.45rem;
	border: none;
	border-radius: var(--radius-sm);
	background: transparent;
	color: var(--text);
	font: inherit;
	font-size: 0.76rem;
	text-align: left;
	cursor: pointer;
}

.voice-option-btn:hover {
	background: var(--accent-bg);
}

.voice-option-btn.selected {
	background: var(--accent-bg);
	color: var(--accent);
	font-weight: 600;
}

.voice-option-name {
	min-width: 0;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.voice-check {
	font-size: 0.7rem;
	flex-shrink: 0;
}
</style>
