<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import type { BriefingListItem } from '@core/briefing/index.js';
import type { ExtractionStatus } from '@/state/briefingState.js';
import UiBadge from '@/components/ui/UiBadge.vue';
import UiBanner from '@/components/ui/UiBanner.vue';
import UiButton from '@/components/ui/UiButton.vue';
import UiCard from '@/components/ui/UiCard.vue';
import UiInput from '@/components/ui/UiInput.vue';
import UiProgressBar from '@/components/ui/UiProgressBar.vue';
import UiSelect from '@/components/ui/UiSelect.vue';
import UiTextarea from '@/components/ui/UiTextarea.vue';

const props = defineProps<{
	articles: readonly BriefingListItem[];
	activeArticleId: string | null;
	extractionStatus: ExtractionStatus;
	extractionError: string | null;
	isTauri: boolean;
}>();

const emit = defineEmits<{
	ingest: [input: string, pastedFallback?: string];
	selectArticle: [id: string];
	deleteArticle: [id: string];
}>();

const urlOrText = ref('');
const fallbackText = ref('');
const showFallback = ref(false);

const isLoading = computed(
	() => props.extractionStatus === 'fetching' || props.extractionStatus === 'extracting',
);

const privacyLabel = computed(() =>
	props.isTauri
		? 'Desktop: direct local fetch'
		: 'Web demo: stateless proxy, nothing stored',
);

watch(
	() => props.extractionStatus,
	(status) => {
		if (status === 'blocked') {
			showFallback.value = true;
		}
	},
);

function handleSubmit(): void {
	if (isLoading.value) return;
	emit('ingest', urlOrText.value, showFallback.value ? fallbackText.value : undefined);
}

function handleToggleFallback(): void {
	showFallback.value = !showFallback.value;
}

function handleLibrarySelect(id: string): void {
	if (id && id !== props.activeArticleId) {
		emit('selectArticle', id);
	}
}

function formatLibraryLabel(item: BriefingListItem): string {
	const mins = Math.max(1, Math.round(item.estimatedListenSeconds / 60));
	const suffix = item.estimatedListenSeconds < 60 ? `${item.estimatedListenSeconds}s` : `${mins}m`;
	return `${item.title} (${suffix})`;
}
</script>

<template>
	<UiCard class="ingest-card" padding="sm">
		<form class="ingest-form" @submit.prevent="handleSubmit">
			<div class="ingest-row">
				<div class="ingest-input-wrap">
					<UiInput
						v-model="urlOrText"
						placeholder="Paste any article URL or drop text..."
						:disabled="isLoading"
					/>
				</div>
				<div class="ingest-actions">
					<UiButton
						type="submit"
						variant="primary"
						icon="play"
						:loading="isLoading"
						:disabled="isLoading || (!urlOrText.trim() && !fallbackText.trim())"
					>
						Listen
					</UiButton>
					<UiButton
						type="button"
						variant="ghost"
						size="sm"
						:active="showFallback"
						@click="handleToggleFallback"
					>
						{{ showFallback ? 'Hide text box' : 'Paste text' }}
					</UiButton>
				</div>
			</div>

			<div v-if="showFallback" class="fallback-wrap">
				<UiTextarea
					v-model="fallbackText"
					label="Article text fallback (when a site blocks automated fetching or for long pastes)"
					placeholder="Paste the full article text here..."
					:rows="5"
					:disabled="isLoading"
				/>
			</div>
		</form>

		<UiProgressBar
			v-if="isLoading"
			:value="null"
			:label="extractionStatus === 'fetching' ? 'Fetching article' : 'Extracting readable text'"
		/>

		<UiBanner
			v-if="extractionError"
			:message="extractionError"
			:variant="extractionStatus === 'blocked' ? 'warning' : 'error'"
		/>

		<div class="ingest-footer">
			<div v-if="articles.length > 0" class="library-select-row">
				<span class="chips-label">Library ({{ articles.length }})</span>
				<div class="library-select-wrap">
					<UiSelect
						:model-value="activeArticleId ?? ''"
						size="sm"
						aria-label="Saved and sample briefings"
						@update:model-value="handleLibrarySelect"
					>
						<option v-if="!activeArticleId" value="" disabled>
							Choose an article…
						</option>
						<option v-for="item in articles" :key="item.id" :value="item.id">
							{{ formatLibraryLabel(item) }}
						</option>
					</UiSelect>
				</div>
			</div>

			<UiBadge variant="accent">
				{{ privacyLabel }}
			</UiBadge>
		</div>
	</UiCard>
</template>

<style scoped>
.ingest-card {
	display: flex;
	flex-direction: column;
	gap: var(--space-xs);
}

.ingest-form {
	display: flex;
	flex-direction: column;
	gap: var(--space-xs);
}

.ingest-row {
	display: flex;
	flex-wrap: wrap;
	gap: var(--space-xs);
	align-items: center;
}

.ingest-input-wrap {
	flex: 1 1 280px;
}

.ingest-actions {
	display: flex;
	align-items: center;
	gap: var(--space-xs);
}

.fallback-wrap {
	margin-top: var(--space-xs);
}

.ingest-footer {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	justify-content: space-between;
	gap: var(--space-xs);
	padding-top: var(--space-xs);
	border-top: 1px solid var(--border);
}

.library-select-row {
	display: flex;
	align-items: center;
	gap: var(--space-xs);
	flex: 1 1 240px;
	min-width: 0;
}

.library-select-wrap {
	flex: 1 1 auto;
	min-width: 0;
	max-width: 26rem;
}

.chips-label {
	font-size: 0.78rem;
	font-weight: 600;
	color: var(--text);
	white-space: nowrap;
}
</style>
