<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from 'vue';
import AppIcon from '@/components/common/AppIcon.vue';
import UiBadge from '@/components/ui/UiBadge.vue';
import UiButton from '@/components/ui/UiButton.vue';
import UiCard from '@/components/ui/UiCard.vue';
import UiHeading from '@/components/ui/UiHeading.vue';
import UiModal from '@/components/ui/UiModal.vue';
import { speakWithVoice, stopSpeaking } from '@/services/tts.js';
import { WEBSPEECH_VOICE_ID, type VoicePickerOption } from '@/state/voiceState.js';

const VOICE_PREVIEW_TEXT = 'Hello! Here is a quick preview of how your briefings and replies will sound.';

interface FriendlyVoiceMeta {
	shortName: string;
	tag: string;
	description: string;
	recommended?: boolean;
}

const FRIENDLY_VOICE_META: Record<string, FriendlyVoiceMeta> = {
	[WEBSPEECH_VOICE_ID]: {
		shortName: 'Built-in Browser Voice',
		tag: 'Zero Download',
		description: 'Uses your device’s built-in speech engine for instant playback with no download.',
	},
	af_heart: {
		shortName: 'Heart',
		tag: 'US Female',
		description: 'Warm, expressive, and clear—great all-around choice.',
		recommended: true,
	},
	af_bella: {
		shortName: 'Bella',
		tag: 'US Female',
		description: 'Bright and articulate with natural pacing for daily briefings.',
	},
	af_nicole: {
		shortName: 'Nicole',
		tag: 'US Female',
		description: 'Calm, smooth tone suited for relaxed listening.',
	},
	af_sarah: {
		shortName: 'Sarah',
		tag: 'US Female',
		description: 'Crisp and steady delivery for news and technical reads.',
	},
	af_sky: {
		shortName: 'Sky',
		tag: 'US Female',
		description: 'Light, conversational voice with an upbeat feel.',
	},
	am_adam: {
		shortName: 'Adam',
		tag: 'US Male',
		description: 'Deep, grounded narration ideal for focused listening.',
	},
	am_michael: {
		shortName: 'Michael',
		tag: 'US Male',
		description: 'Clear, balanced tone for articles and Q&A replies.',
	},
	bf_emma: {
		shortName: 'Emma',
		tag: 'UK Female',
		description: 'Polished British voice with crisp pronunciation.',
	},
	bf_isabella: {
		shortName: 'Isabella',
		tag: 'UK Female',
		description: 'Gentle, refined British delivery for longer reads.',
	},
	bm_george: {
		shortName: 'George',
		tag: 'UK Male',
		description: 'Classic British narrator tone, steady and easy to follow.',
	},
	bm_lewis: {
		shortName: 'Lewis',
		tag: 'UK Male',
		description: 'Natural, conversational British voice.',
	},
};

const props = defineProps<{
	open: boolean;
	selectedVoice: string;
	options: readonly VoicePickerOption[];
	ttsSupported: boolean;
}>();

const emit = defineEmits<{
	close: [];
	selectVoice: [voiceId: string];
	openAdvancedTest: [];
}>();

const previewingVoiceId = ref<string | null>(null);

function describeVoice(opt: VoicePickerOption): FriendlyVoiceMeta {
	return (
		FRIENDLY_VOICE_META[opt.id] ?? {
			shortName: opt.label,
			tag: opt.group,
			description: 'Available voice option.',
		}
	);
}

const activeOption = computed(
	() => props.options.find((opt) => opt.id === props.selectedVoice) ?? props.options[0] ?? null,
);

const activeMeta = computed(() =>
	activeOption.value
		? describeVoice(activeOption.value)
		: {
				shortName: props.selectedVoice || 'Default Voice',
				tag: 'Voice',
				description: 'Selected voice for briefings and read-aloud.',
			},
);

const isNeuralActive = computed(() => props.selectedVoice !== WEBSPEECH_VOICE_ID);

async function handlePreview(voiceId: string): Promise<void> {
	if (previewingVoiceId.value === voiceId) {
		stopSpeaking();
		previewingVoiceId.value = null;
		return;
	}
	if (!props.ttsSupported) {
		return;
	}
	previewingVoiceId.value = voiceId;
	try {
		await speakWithVoice(VOICE_PREVIEW_TEXT, voiceId, {
			onStart: () => {
				previewingVoiceId.value = voiceId;
			},
			onEnd: () => {
				if (previewingVoiceId.value === voiceId) {
					previewingVoiceId.value = null;
				}
			},
		});
	} catch {
		if (previewingVoiceId.value === voiceId) {
			previewingVoiceId.value = null;
		}
	}
}

function handleChooseVoice(voiceId: string): void {
	if (voiceId !== props.selectedVoice) {
		emit('selectVoice', voiceId);
	}
}

function handleOpenAdvanced(): void {
	stopSpeaking();
	previewingVoiceId.value = null;
	emit('openAdvancedTest');
	emit('close');
}

watch(
	() => props.open,
	(isOpen) => {
		if (!isOpen && previewingVoiceId.value) {
			stopSpeaking();
			previewingVoiceId.value = null;
		}
	},
);

onUnmounted(() => {
	if (previewingVoiceId.value) {
		stopSpeaking();
	}
});
</script>

<template>
	<UiModal :open="open" title="Easy Voice Setup" max-width="640px" @close="emit('close')">
		<div class="easy-voice-body">
			<UiCard padding="md" accent-color="var(--accent)" class="summary-card">
				<div class="card-header-row">
					<div class="card-title-group">
						<AppIcon name="volume-high" class="accent-icon" />
						<UiHeading :level="3">Currently Active</UiHeading>
					</div>
					<UiBadge :variant="isNeuralActive ? 'accent' : 'default'">
						{{ isNeuralActive ? 'Natural Neural Voice' : 'Built-in Browser Voice' }}
					</UiBadge>
				</div>

				<div class="current-voice-row">
					<div class="current-voice-info">
						<strong class="current-voice-name">{{ activeMeta.shortName }}</strong>
						<UiBadge variant="default">{{ activeMeta.tag }}</UiBadge>
					</div>
					<UiButton
						v-if="activeOption"
						variant="secondary"
						size="xs"
						:icon="previewingVoiceId === activeOption.id ? 'stop' : 'play'"
						:disabled="!ttsSupported"
						@click="void handlePreview(activeOption.id)"
					>
						{{ previewingVoiceId === activeOption.id ? 'Stop' : 'Preview' }}
					</UiButton>
				</div>
				<p class="card-copy">{{ activeMeta.description }}</p>
			</UiCard>

			<UiCard padding="md" class="voices-card">
				<div class="card-header-row">
					<div class="card-title-group">
						<AppIcon name="generate" class="accent-icon" />
						<UiHeading :level="3">Choose a Voice</UiHeading>
					</div>
				</div>
				<p class="card-copy">
					Pick how your briefings and chat replies sound. Natural neural voices run
					privately on your device (downloaded once and cached), or choose the built-in
					browser voice for instant playback with no download.
				</p>

				<div class="voice-list">
					<div
						v-for="opt in options"
						:key="opt.id"
						class="voice-row"
						:class="{ active: opt.id === selectedVoice }"
					>
						<div class="voice-row-main">
							<div class="voice-row-title">
								<span class="voice-name">{{ describeVoice(opt).shortName }}</span>
								<UiBadge variant="default">{{ describeVoice(opt).tag }}</UiBadge>
								<UiBadge v-if="describeVoice(opt).recommended" variant="accent">
									Recommended
								</UiBadge>
							</div>
							<p class="voice-desc">{{ describeVoice(opt).description }}</p>
						</div>

						<div class="voice-row-actions">
							<UiButton
								variant="ghost"
								size="xs"
								:icon="previewingVoiceId === opt.id ? 'stop' : 'play'"
								:disabled="!ttsSupported"
								:tooltip="previewingVoiceId === opt.id ? 'Stop preview' : 'Preview voice'"
								:aria-label="previewingVoiceId === opt.id ? 'Stop preview' : `Preview ${describeVoice(opt).shortName}`"
								@click="void handlePreview(opt.id)"
							/>
							<UiBadge v-if="opt.id === selectedVoice" variant="accent">Active</UiBadge>
							<UiButton
								v-else
								variant="secondary"
								size="xs"
								@click="handleChooseVoice(opt.id)"
							>
								Use Voice
							</UiButton>
						</div>
					</div>
				</div>
			</UiCard>
		</div>

		<template #footer>
			<div class="modal-footer-row">
				<UiButton variant="ghost" size="sm" @click="handleOpenAdvanced">
					Advanced Voice Test
				</UiButton>
				<UiButton variant="primary" size="sm" @click="emit('close')">Done</UiButton>
			</div>
		</template>
	</UiModal>
</template>

<style scoped>
.easy-voice-body {
	display: flex;
	flex-direction: column;
	gap: var(--space-md);
}

.summary-card,
.voices-card {
	box-shadow: none;
}

.card-header-row {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: var(--space-sm);
	margin-bottom: var(--space-xs);
}

.card-title-group {
	display: flex;
	align-items: center;
	gap: var(--space-xs);
}

.accent-icon {
	color: var(--accent);
}

.current-voice-row {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: var(--space-sm);
	flex-wrap: wrap;
	margin: var(--space-xs) 0;
}

.current-voice-info {
	display: flex;
	align-items: center;
	gap: var(--space-xs);
	flex-wrap: wrap;
}

.current-voice-name {
	font-size: 1rem;
	color: var(--text-h);
}

.card-copy {
	margin: 0;
	font-size: 0.875rem;
	line-height: 1.5;
	color: var(--text);
}

.voice-list {
	display: flex;
	flex-direction: column;
	gap: var(--space-xs);
	margin-top: var(--space-sm);
	max-height: 18rem;
	overflow-y: auto;
	padding-right: 0.15rem;
}

.voice-row {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: var(--space-sm);
	padding: var(--space-sm);
	border: 1px solid var(--border);
	border-radius: var(--radius-md);
	background: var(--bg);
}

.voice-row.active {
	border-color: var(--accent-border);
	background: var(--accent-bg);
}

.voice-row-main {
	min-width: 0;
	flex: 1;
}

.voice-row-title {
	display: flex;
	align-items: center;
	gap: var(--space-xs);
	flex-wrap: wrap;
}

.voice-name {
	font-weight: 600;
	font-size: 0.9rem;
	color: var(--text-h);
}

.voice-desc {
	margin: 0.2rem 0 0;
	font-size: 0.8rem;
	line-height: 1.4;
	color: var(--text);
	opacity: 0.85;
}

.voice-row-actions {
	display: flex;
	align-items: center;
	gap: var(--space-xs);
	flex-shrink: 0;
}

.modal-footer-row {
	display: flex;
	align-items: center;
	justify-content: space-between;
	width: 100%;
	gap: var(--space-sm);
}
</style>
