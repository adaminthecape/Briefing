<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import type { BriefingRecord } from '@core/briefing/index.js';
import type { PlaybackStatus } from '@/services/briefingPlayer.js';
import type { BriefingMode, SummaryStatus } from '@/state/briefingState.js';
import UiBadge from '@/components/ui/UiBadge.vue';
import UiButton from '@/components/ui/UiButton.vue';
import UiCard from '@/components/ui/UiCard.vue';
import UiHeading from '@/components/ui/UiHeading.vue';
import UiTabs, { type UiTabItem } from '@/components/ui/UiTabs.vue';

const props = defineProps<{
	article: BriefingRecord;
	activeMode: BriefingMode;
	activeSectionIndex: number;
	playbackStatus: PlaybackStatus;
	summaryStatus: SummaryStatus;
}>();

const emit = defineEmits<{
	jumpToSection: [index: number];
	deleteArticle: [id: string];
}>();

const activeTab = ref<'briefing' | 'read-along'>('briefing');

const tabItems = computed<UiTabItem[]>(() => [
	{ id: 'briefing', label: 'Briefing', icon: 'generate' },
	{
		id: 'read-along',
		label: 'Read-Along',
		icon: 'file',
		badge: props.article.sections.length,
	},
]);

watch(
	() => props.activeMode,
	(mode) => {
		if (mode === 'full') {
			activeTab.value = 'read-along';
		}
	},
);

const listenTimeLabel = computed(() => {
	const secs = props.article.summary.estimatedListenSeconds;
	if (secs < 60) return `~${secs}s briefing`;
	return `~${Math.round(secs / 60)}m briefing`;
});

const summaryBadgeLabel = computed(() => {
	if (props.summaryStatus === 'generating') return 'Refining with AI...';
	return props.article.summary.source === 'ai' ? 'AI Summary' : 'Instant Extractive';
});

function handleChapterClick(index: number): void {
	activeTab.value = 'read-along';
	emit('jumpToSection', index);
}
</script>

<template>
	<UiCard class="reader-card" padding="sm">
		<div class="reader-header">
			<div class="reader-title-block">
				<UiHeading :level="2" :subtitle="article.byline || article.siteName || article.sourceUrl">
					{{ article.title }}
				</UiHeading>
				<div class="reader-badges">
					<UiBadge variant="accent">{{ summaryBadgeLabel }}</UiBadge>
					<UiBadge>{{ listenTimeLabel }}</UiBadge>
					<UiBadge>{{ article.wordCount.toLocaleString() }} words</UiBadge>
				</div>
			</div>
			<UiButton
				variant="ghost"
				size="sm"
				icon="trash"
				aria-label="Remove briefing"
				@click="emit('deleteArticle', article.id)"
			/>
		</div>

		<UiTabs
			v-model="activeTab"
			:items="tabItems"
			aria-label="Article view mode"
		/>

		<div v-if="activeTab === 'briefing'" class="briefing-content">
			<section class="summary-block">
				<UiHeading :level="3">Executive Summary</UiHeading>
				<p class="summary-headline">{{ article.summary.headline }}</p>
				<p class="summary-body">{{ article.summary.summary }}</p>
			</section>

			<section class="takeaways-block">
				<UiHeading :level="3">Key Takeaways</UiHeading>
				<ul class="takeaways-list">
					<li v-for="(item, idx) in article.summary.takeaways" :key="idx">
						{{ item }}
					</li>
				</ul>
			</section>

			<section class="chapters-block">
				<UiHeading :level="3">Chapters (click to jump &amp; listen)</UiHeading>
				<div class="chapters-list">
					<UiButton
						v-for="section in article.sections"
						:key="section.id"
						variant="secondary"
						size="sm"
						align="start"
						layout="between"
						@click="handleChapterClick(section.index)"
					>
						<span>{{ section.heading || `Section ${section.index + 1}` }}</span>
						<span class="chapter-words">{{ section.wordCount }}w</span>
					</UiButton>
				</div>
			</section>
		</div>

		<div v-else class="read-along-content">
			<div
				v-for="section in article.sections"
				:key="section.id"
				class="section-block"
				:class="{
					active:
						activeMode === 'full' &&
						section.index === activeSectionIndex &&
						playbackStatus !== 'idle',
					selected: activeMode === 'full' && section.index === activeSectionIndex,
				}"
				role="button"
				tabindex="0"
				@click="emit('jumpToSection', section.index)"
				@keydown.enter.prevent="emit('jumpToSection', section.index)"
				@keydown.space.prevent="emit('jumpToSection', section.index)"
			>
				<div class="section-meta">
					<span class="section-label">
						{{ section.heading || `Section ${section.index + 1}` }}
					</span>
					<UiBadge
						v-if="activeMode === 'full' && section.index === activeSectionIndex && playbackStatus === 'playing'"
						variant="accent"
					>
						Speaking
					</UiBadge>
				</div>
				<p class="section-text">{{ section.text }}</p>
			</div>
		</div>
	</UiCard>
</template>

<style scoped>
.reader-card {
	display: flex;
	flex-direction: column;
	gap: var(--space-md);
}

.reader-header {
	display: flex;
	justify-content: space-between;
	align-items: flex-start;
	gap: var(--space-sm);
}

.reader-title-block {
	display: flex;
	flex-direction: column;
	gap: var(--space-xs);
}

.reader-badges {
	display: flex;
	flex-wrap: wrap;
	gap: var(--space-xs);
}

.briefing-content {
	display: flex;
	flex-direction: column;
	gap: var(--space-md);
}

.summary-headline {
	font-weight: 600;
	color: var(--text-h);
	margin: var(--space-xs) 0;
}

.summary-body {
	margin: 0;
	line-height: 1.65;
	color: var(--text);
}

.takeaways-list {
	margin: var(--space-xs) 0 0;
	padding-left: 1.25rem;
	display: flex;
	flex-direction: column;
	gap: var(--space-xs);
	line-height: 1.55;
}

.chapters-list {
	display: flex;
	flex-direction: column;
	gap: var(--space-xs);
	margin-top: var(--space-xs);
}

.chapter-words {
	font-size: 0.78rem;
	opacity: 0.75;
}

.read-along-content {
	display: flex;
	flex-direction: column;
	gap: var(--space-sm);
}

.section-block {
	padding: var(--space-sm) var(--space-md);
	border-radius: var(--radius-md);
	border: 1px solid var(--border);
	background: var(--bg);
	cursor: pointer;
	transition:
		background-color 0.15s ease,
		border-color 0.15s ease;
}

.section-block:hover {
	border-color: var(--accent-border);
}

.section-block.selected {
	border-color: var(--accent-border);
}

.section-block.active {
	background: var(--accent-bg);
	border-color: var(--accent);
}

.section-meta {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: var(--space-xs);
	margin-bottom: var(--space-xs);
}

.section-label {
	font-weight: 600;
	font-size: 0.9rem;
	color: var(--text-h);
}

.section-text {
	margin: 0;
	line-height: 1.65;
	color: var(--text);
	white-space: pre-wrap;
}
</style>
