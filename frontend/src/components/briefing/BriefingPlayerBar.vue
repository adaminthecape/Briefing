<script setup lang="ts">
import { computed } from 'vue';
import { WEBSPEECH_VOICE_ID, type PlaybackStatus } from '@/services/briefingPlayer.js';
import { KOKORO_VOICES } from '@/services/browserTts.js';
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
	changeMode: [mode: BriefingMode];
}>();

const SPEED_OPTIONS = ['1', '1.25', '1.5', '1.75'];
const hasWebSpeech = isWebSpeechSupported();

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
</script>

<template>
	<div class="sticky-player-wrap">
		<UiCard class="player-card" padding="sm">
			<div class="player-main">
				<div class="transport-controls">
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
						icon="arrow-left"
						aria-label="Previous section"
						:disabled="!ttsSupported || activeSectionIndex <= 0"
						@click="emit('prevSection')"
					/>
					<UiButton
						variant="ghost"
						size="sm"
						icon="arrow-up"
						aria-label="Next section"
						:disabled="!ttsSupported || activeSectionIndex >= totalSections - 1"
						@click="emit('nextSection')"
					/>
					<UiButton
						v-if="playbackStatus !== 'idle'"
						variant="ghost"
						size="sm"
						icon="stop"
						aria-label="Stop playback"
						@click="emit('stop')"
					/>
				</div>

				<div class="player-meta">
					<span class="player-title">{{ title }}</span>
					<UiBadge variant="default">
						{{
							mode === 'briefing'
								? '60s Briefing'
								: `Section ${activeSectionIndex + 1} / ${Math.max(1, totalSections)}`
						}}
					</UiBadge>
				</div>

				<div class="player-options">
					<div class="mode-switch" role="group" aria-label="Playback mode">
						<UiButton
							size="sm"
							:variant="mode === 'briefing' ? 'primary' : 'ghost'"
							:active="mode === 'briefing'"
							@click="emit('changeMode', 'briefing')"
						>
							60s Briefing
						</UiButton>
						<UiButton
							size="sm"
							:variant="mode === 'full' ? 'primary' : 'ghost'"
							:active="mode === 'full'"
							@click="emit('changeMode', 'full')"
						>
							Full Article
						</UiButton>
					</div>

					<div class="voice-select-wrap">
						<UiSelect
							:model-value="selectedVoice"
							aria-label="Voice"
							@update:model-value="handleVoiceChange"
						>
							<option v-for="voice in KOKORO_VOICES" :key="voice.id" :value="voice.id">
								{{ voice.label }}
							</option>
							<option v-if="hasWebSpeech" :value="WEBSPEECH_VOICE_ID">
								System Voice (Web Speech)
							</option>
						</UiSelect>
					</div>

					<div class="speed-select-wrap">
						<UiSelect
							:model-value="String(playbackRate)"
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
				v-if="ttsBusy"
				:value="ttsProgress"
				:label="ttsStatusLabel ?? 'Preparing voice…'"
			/>
			<UiProgressBar v-else :value="progressPercent" label="Playback progress" />
		</UiCard>
	</div>
</template>

<style scoped>
.sticky-player-wrap {
	position: sticky;
	top: 0;
	z-index: 10;
	background: var(--bg);
	padding-block: var(--space-xs);
}

.player-card {
	display: flex;
	flex-direction: column;
	gap: var(--space-xs);
}

.player-main {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	justify-content: space-between;
	gap: var(--space-sm);
}

.transport-controls {
	display: flex;
	align-items: center;
	gap: var(--space-xs);
}

.player-meta {
	display: flex;
	align-items: center;
	gap: var(--space-xs);
	min-width: 0;
	flex: 1 1 180px;
}

.player-title {
	font-weight: 600;
	font-size: 0.9rem;
	color: var(--text-h);
	white-space: nowrap;
	overflow: hidden;
	text-overflow: ellipsis;
}

.player-options {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: var(--space-xs);
}

.mode-switch {
	display: flex;
	align-items: center;
	gap: var(--space-xs);
}

.voice-select-wrap {
	min-width: 11rem;
	max-width: 15rem;
}

.speed-select-wrap {
	width: 5.25rem;
}
</style>
