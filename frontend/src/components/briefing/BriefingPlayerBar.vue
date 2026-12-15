<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue';
import { WEBSPEECH_VOICE_ID, type PlaybackStatus } from '@/services/briefingPlayer.js';
import { KOKORO_VOICES } from '@/services/browserTts.js';
import { isConstrainedDevice } from '@/services/platform.js';
import { isTtsSupported as isWebSpeechSupported } from '@/services/tts.js';
import type { BriefingMode } from '@/state/briefingState.js';
import UiBadge from '@/components/ui/UiBadge.vue';
import UiButton from '@/components/ui/UiButton.vue';
import UiCard from '@/components/ui/UiCard.vue';
import UiProgressBar from '@/components/ui/UiProgressBar.vue';
import UiSelect from '@/components/ui/UiSelect.vue';

const props = defineProps<{
	title: string;
	mode: BriefingMode;
	playbackStatus: PlaybackStatus;
	playbackRate: number;
	selectedVoice: string;
	ttsBusy: boolean;
	ttsStatusLabel: string | null;
	ttsProgress: number | null;
	activeSectionIndex: number;
	totalSections: number;
	ttsSupported: boolean;
}>();

const emit = defineEmits<{
	togglePlayPause: [];
	prevSection: [];
	nextSection: [];
	stop: [];
	changeRate: [rate: number];
	changeVoice: [voiceId: string];
}>();

const SPEED_OPTIONS = ['1', '1.25', '1.5', '1.75'];
const hasWebSpeech = isWebSpeechSupported();
const isConstrained = isConstrainedDevice();

const settingsOpen = ref(false);
const settingsMenuRef = ref<HTMLElement | null>(null);

const progressPercent = computed(() => {
	if (props.totalSections <= 0) return 0;
	if (props.playbackStatus === 'idle' && props.activeSectionIndex === 0) return 0;
	return Math.round(((props.activeSectionIndex + 1) / props.totalSections) * 100);
});

const playButtonIcon = computed(() => (props.playbackStatus === 'playing' ? 'pause' : 'play'));
const playButtonLabel = computed(() => {
	if (props.playbackStatus === 'playing') return 'Pause';
	if (props.playbackStatus === 'paused') return 'Resume';
	return 'Play';
});

function handleRateChange(value: string): void {
	const parsed = Number.parseFloat(value);
	if (Number.isFinite(parsed)) {
		emit('changeRate', parsed);
	}
}

function handleVoiceChange(value: string): void {
	if (value) {
		emit('changeVoice', value);
	}
}

function toggleSettings(): void {
	settingsOpen.value = !settingsOpen.value;
}

function handlePointerDown(event: PointerEvent): void {
	if (!settingsOpen.value) return;
	const target = event.target;
	if (target instanceof Node && settingsMenuRef.value && !settingsMenuRef.value.contains(target)) {
		settingsOpen.value = false;
	}
}

function handleKeydown(event: KeyboardEvent): void {
	if (settingsOpen.value && event.key === 'Escape') {
		settingsOpen.value = false;
	}
}

onMounted(() => {
	document.addEventListener('pointerdown', handlePointerDown);
	window.addEventListener('keydown', handleKeydown);
});

onUnmounted(() => {
	document.removeEventListener('pointerdown', handlePointerDown);
	window.removeEventListener('keydown', handleKeydown);
});
</script>

<template>
	<div class="sticky-player-wrap">
		<UiCard class="player-card" padding="sm">
			<div class="player-main">
				<div class="transport-controls">
					<UiButton
						variant="ghost"
						size="sm"
						icon="backward-step"
						aria-label="Previous"
						:disabled="!ttsSupported || activeSectionIndex <= 0"
						@click="emit('prevSection')"
					/>
					<UiButton
						variant="primary"
						size="sm"
						:icon="playButtonIcon"
						:disabled="!ttsSupported"
						@click="emit('togglePlayPause')"
					>
						{{ playButtonLabel }}
					</UiButton>
					<UiButton
						variant="ghost"
						size="sm"
						icon="forward-step"
						aria-label="Next"
						:disabled="!ttsSupported || activeSectionIndex >= totalSections - 1"
						@click="emit('nextSection')"
					/>
					<UiButton
						v-if="playbackStatus !== 'idle'"
						variant="ghost"
						size="sm"
						icon="stop"
						aria-label="Stop"
						@click="emit('stop')"
					/>
				</div>

				<div class="player-meta">
					<span class="player-title">{{ title }}</span>
					<UiBadge v-if="totalSections > 1" variant="default">
						{{ activeSectionIndex + 1 }}/{{ totalSections }}
					</UiBadge>
				</div>

				<div ref="settingsMenuRef" class="player-settings-anchor">
					<UiButton
						variant="ghost"
						size="sm"
						icon="cog"
						aria-label="Audio settings"
						:aria-expanded="settingsOpen"
						:active="settingsOpen"
						@click="toggleSettings"
					/>
					<div
						v-if="settingsOpen"
						class="player-settings-popover"
						role="dialog"
						aria-label="Audio settings"
					>
						<UiSelect
							:model-value="selectedVoice"
							label="Voice"
							size="sm"
							aria-label="Voice"
							@update:model-value="handleVoiceChange"
						>
							<option v-if="isConstrained && hasWebSpeech" :value="WEBSPEECH_VOICE_ID">
								System Voice (Recommended)
							</option>
							<option v-for="voice in KOKORO_VOICES" :key="voice.id" :value="voice.id">
								{{ isConstrained ? `${voice.label} (Desktop recommended)` : voice.label }}
							</option>
							<option v-if="!isConstrained && hasWebSpeech" :value="WEBSPEECH_VOICE_ID">
								System Voice (Web Speech)
							</option>
						</UiSelect>

						<UiSelect
							:model-value="String(playbackRate)"
							label="Speed"
							size="sm"
							aria-label="Playback speed"
							@update:model-value="handleRateChange"
						>
							<option v-for="rate in SPEED_OPTIONS" :key="rate" :value="rate">
								{{ rate }}x
							</option>
						</UiSelect>
					</div>
				</div>
			</div>

			<UiProgressBar
				:value="ttsBusy ? ttsProgress : progressPercent"
				:label="ttsBusy ? (ttsStatusLabel ?? 'Preparing voice…') : 'Playback progress'"
				:inline-text="ttsBusy ? (ttsStatusLabel ?? 'Preparing voice…') : null"
				compact-inline
			/>
		</UiCard>
	</div>
</template>

<style scoped>
.sticky-player-wrap {
	position: sticky;
	top: 0;
	z-index: 10;
	background: var(--bg);
	padding-block: 0;
}

.player-card {
	display: flex;
	flex-direction: column;
	gap: var(--space-xs);
}

.player-main {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: var(--space-xs);
}

.transport-controls {
	display: flex;
	align-items: center;
	gap: 0.15rem;
	flex-shrink: 0;
}

.player-meta {
	display: flex;
	align-items: center;
	gap: var(--space-xs);
	min-width: 0;
	flex: 1 1 auto;
}

.player-title {
	font-weight: 600;
	font-size: 0.84rem;
	color: var(--text-h);
	white-space: nowrap;
	overflow: hidden;
	text-overflow: ellipsis;
}

.player-settings-anchor {
	position: relative;
	flex-shrink: 0;
}

.player-settings-popover {
	position: absolute;
	right: 0;
	top: calc(100% + var(--space-xs));
	z-index: 30;
	width: 15.5rem;
	display: flex;
	flex-direction: column;
	gap: var(--space-xs);
	padding: var(--space-sm);
	background: var(--bg);
	border: 1px solid var(--border);
	border-radius: var(--radius-md);
	box-shadow: var(--shadow);
}
</style>
