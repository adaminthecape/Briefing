<script setup lang="ts">
import { onMounted } from 'vue';
import { isTauriRuntime } from '@/services/platform.js';
import { useBriefingState } from '@/state/briefingState.js';
import BriefingIngestBar from '@/components/briefing/BriefingIngestBar.vue';
import BriefingPlayerBar from '@/components/briefing/BriefingPlayerBar.vue';
import BriefingQaPane from '@/components/briefing/BriefingQaPane.vue';
import BriefingReaderPane from '@/components/briefing/BriefingReaderPane.vue';
import UiBanner from '@/components/ui/UiBanner.vue';
import UiPageHeader from '@/components/ui/UiPageHeader.vue';

const {
	state,
	isTtsSupported,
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
	resumeAfterQa,
	askQuestion,
} = useBriefingState();

const isTauri = isTauriRuntime();

onMounted(() => {
	void initBriefings();
});
</script>

<template>
	<main class="briefing-view">
		<UiPageHeader
			title="Audio Briefing &amp; Reader"
			subtitle="Paste any article URL or text for an instant spoken briefing and grounded Q&amp;A."
		/>

		<BriefingIngestBar
			:articles="state.articles"
			:active-article-id="state.activeArticleId"
			:extraction-status="state.extractionStatus"
			:extraction-error="state.extractionError"
			:is-tauri="isTauri"
			@ingest="ingestInput"
			@select-article="selectArticle"
			@delete-article="deleteArticle"
		/>

		<UiBanner
			v-if="!isTtsSupported"
			variant="warning"
			message="Text-to-speech synthesis is unavailable in this environment. You can still read briefings and ask grounded questions."
		/>

		<UiBanner
			v-if="state.ttsError"
			variant="warning"
			:message="state.ttsError"
			dismissible
			@dismiss="dismissTtsError"
		/>

		<template v-if="state.activeArticle">
			<BriefingPlayerBar
				:title="state.activeArticle.title"
				:mode="state.activeMode"
				:playback-status="state.playbackStatus"
				:playback-rate="state.playbackRate"
				:selected-voice="state.selectedVoice"
				:tts-busy="state.ttsBusy"
				:tts-status-label="state.ttsStatusLabel"
				:tts-progress="state.ttsProgress"
				:active-section-index="state.activeSectionIndex"
				:total-sections="
					state.activeMode === 'briefing'
						? 1
						: state.activeArticle.sections.length
				"
				:tts-supported="isTtsSupported"
				@toggle-play-pause="togglePlayPause"
				@prev-section="prevSection"
				@next-section="nextSection"
				@stop="stopPlayback"
				@change-rate="setPlaybackRate"
				@change-voice="setSelectedVoice"
				@change-mode="setActiveMode"
			/>

			<div class="workspace-grid">
				<BriefingReaderPane
					:article="state.activeArticle"
					:active-mode="state.activeMode"
					:active-section-index="state.activeSectionIndex"
					:playback-status="state.playbackStatus"
					:summary-status="state.summaryStatus"
					@jump-to-section="jumpToSection"
					@delete-article="deleteArticle"
				/>

				<BriefingQaPane
					:article-title="state.activeArticle.title"
					:messages="state.qaMessages"
					:loading="state.qaLoading"
					:error="state.qaError"
					:paused-for-qa="state.pausedForQa"
					@ask="askQuestion"
					@resume-audio="resumeAfterQa"
				/>
			</div>
		</template>
	</main>
</template>

<style scoped>
.briefing-view {
	display: flex;
	flex-direction: column;
	gap: var(--space-sm);
	padding: 0 var(--space-lg) var(--space-lg);
	max-width: 1240px;
	margin: 0 auto;
	width: 100%;
	box-sizing: border-box;
}

.workspace-grid {
	display: grid;
	grid-template-columns: minmax(0, 1.55fr) minmax(300px, 1fr);
	gap: var(--space-sm);
	align-items: start;
}

@media (max-width: 1024px) {
	.workspace-grid {
		grid-template-columns: minmax(0, 1fr);
	}
}
</style>
