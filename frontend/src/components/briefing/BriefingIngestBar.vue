<script setup lang="ts">
import { computed, ref } from 'vue';
import type { BriefingListItem } from '@core/briefing/index.js';
import type { ExtractionStatus } from '@/state/briefingState.js';
import UiBanner from '@/components/ui/UiBanner.vue';
import UiButton from '@/components/ui/UiButton.vue';
import UiCard from '@/components/ui/UiCard.vue';
import UiInput from '@/components/ui/UiInput.vue';
import UiModal from '@/components/ui/UiModal.vue';
import UiProgressBar from '@/components/ui/UiProgressBar.vue';
import UiSelect from '@/components/ui/UiSelect.vue';

const props = defineProps<{
	articles: readonly BriefingListItem[];
	activeArticleId: string | null;
	extractionStatus: ExtractionStatus;
	extractionError: string | null;
	isTauri: boolean;
}>();

const emit = defineEmits<{
	ingest: [input: string];
	selectArticle: [id: string];
	deleteArticle: [id: string];
}>();

const urlOrText = ref('');
const infoModalOpen = ref(false);

const isLoading = computed(
	() => props.extractionStatus === 'fetching' || props.extractionStatus === 'extracting',
);

const modeTitle = computed(() =>
	props.isTauri ? 'Local Desktop Mode' : 'Browser Mode',
);

function handleSubmit(): void {
	if (isLoading.value || !urlOrText.value.trim()) return;
	emit('ingest', urlOrText.value);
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
	<div class="ingest-section">
		<UiCard class="ingest-card" padding="sm">
			<form class="ingest-form" @submit.prevent="handleSubmit">
				<div class="ingest-row">
					<div class="ingest-input-wrap">
						<UiInput
							v-model="urlOrText"
							placeholder="Paste any article URL or text..."
							:disabled="isLoading"
						/>
					</div>
					<div class="ingest-actions">
						<UiButton
							type="submit"
							variant="primary"
							icon="generate"
							:loading="isLoading"
							:disabled="isLoading || !urlOrText.trim()"
						>
							Summarize
						</UiButton>
						<UiButton
							type="button"
							variant="ghost"
							size="sm"
							:icon="isTauri ? 'file' : 'database'"
							:aria-label="modeTitle"
							@click="infoModalOpen = true"
						/>
					</div>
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
		</UiCard>

		<UiCard v-if="articles.length > 0" class="library-card" padding="sm">
			<div class="library-row">
				<span class="library-label">Library ({{ articles.length }})</span>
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
		</UiCard>

		<UiModal
			:open="infoModalOpen"
			:title="modeTitle"
			max-width="420px"
			@close="infoModalOpen = false"
		>
			<p v-if="isTauri" class="mode-info-text">
				Running locally on desktop. Article URLs are fetched directly from your device without any
				external proxy, and your briefings and summaries are stored in your local workspace folder.
			</p>
			<p v-else class="mode-info-text">
				Running in the browser. Article URLs are fetched through a stateless proxy with nothing
				stored on the server, and your briefings and summaries are saved locally in your browser's
				IndexedDB storage.
			</p>
			<template #footer>
				<UiButton variant="primary" size="sm" @click="infoModalOpen = false">
					Got it
				</UiButton>
			</template>
		</UiModal>
	</div>
</template>

<style scoped>
.ingest-section {
	display: flex;
	flex-direction: column;
	gap: var(--space-sm);
}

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
	gap: var(--space-sm);
	align-items: center;
}

.ingest-input-wrap {
	flex: 1 1 240px;
}

.ingest-actions {
	display: flex;
	align-items: center;
	gap: var(--space-xs);
	flex-shrink: 0;
}

.library-row {
	display: flex;
	align-items: center;
	gap: var(--space-sm);
	min-width: 0;
}

.library-label {
	font-size: 0.82rem;
	font-weight: 600;
	color: var(--text-h);
	white-space: nowrap;
	flex-shrink: 0;
}

.library-select-wrap {
	flex: 1 1 auto;
	min-width: 0;
}

.mode-info-text {
	margin: 0;
	font-size: 0.9rem;
	line-height: 1.55;
	color: var(--text);
}
</style>
