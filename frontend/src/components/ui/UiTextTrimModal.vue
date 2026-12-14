<script setup lang="ts">
import { computed } from 'vue';
import { DEFAULT_MAX_PASTE_TOKENS, estimateTokenCount } from '@core/llm/text-trim.js';
import UiBadge from '@/components/ui/UiBadge.vue';
import UiBanner from '@/components/ui/UiBanner.vue';
import UiButton from '@/components/ui/UiButton.vue';
import UiModal from '@/components/ui/UiModal.vue';
import UiProgressBar from '@/components/ui/UiProgressBar.vue';
import UiTextarea from '@/components/ui/UiTextarea.vue';

const props = withDefaults(
	defineProps<{
		open: boolean;
		title?: string;
		description?: string;
		itemLabel?: string;
		summaryLabel?: string;
		loading: boolean;
		error: string | null;
		originalTokens: number;
		maxTokens?: number;
		summary: string;
		confirmLabel?: string;
		keepLabel?: string;
		canStop?: boolean;
	}>(),
	{
		title: 'Summarize Pasted Text',
		description: undefined,
		itemLabel: 'text',
		summaryLabel: 'Extracted Summary',
		maxTokens: DEFAULT_MAX_PASTE_TOKENS,
		confirmLabel: 'Use Summary',
		keepLabel: 'Keep Original',
		canStop: true,
	},
);

const emit = defineEmits<{
	'update:summary': [value: string];
	confirm: [];
	'keep-original': [];
	retry: [];
	stop: [];
}>();

const summaryTokens = computed(() => estimateTokenCount(props.summary));
const canConfirm = computed(() => !props.loading && !props.error && Boolean(props.summary.trim()));
const resolvedDescription = computed(
	() =>
		props.description ??
		`Your pasted ${props.itemLabel} is ~${props.originalTokens} tokens (over the ${props.maxTokens}-token limit). Summarize the key points to keep prompts fast and focused.`,
);
</script>

<template>
	<UiModal
		:open="open"
		:title="title"
		max-width="580px"
		:loading="loading"
		@close="emit('keep-original')"
	>
		<div class="ui-trim-body">
			<div class="ui-trim-status">
				<p class="ui-trim-copy">{{ resolvedDescription }}</p>
				<div class="ui-trim-badges">
					<UiBadge variant="default">Original: ~{{ originalTokens }} tokens</UiBadge>
					<UiBadge v-if="summary.trim()" variant="accent">
						Summary: ~{{ summaryTokens }} tokens
					</UiBadge>
				</div>
			</div>

			<UiProgressBar
				v-if="loading"
				:value="null"
				:label="`Summarizing ${itemLabel}`"
			/>

			<UiBanner v-if="error" variant="error" :message="error" />

			<UiTextarea
				:model-value="summary"
				:label="summaryLabel"
				:placeholder="
					loading
						? `Extracting key points from ${itemLabel}...`
						: 'Review or edit the extracted summary before confirming...'
				"
				:rows="8"
				:disabled="loading"
				@update:model-value="emit('update:summary', $event)"
			/>
		</div>

		<template #footer>
			<UiButton
				v-if="loading && canStop"
				variant="danger"
				icon="stop"
				@click="emit('stop')"
			>
				Stop
			</UiButton>
			<UiButton variant="ghost" :disabled="loading" @click="emit('keep-original')">
				{{ keepLabel }}
			</UiButton>
			<UiButton v-if="error" variant="secondary" :disabled="loading" @click="emit('retry')">
				Retry
			</UiButton>
			<UiButton
				variant="primary"
				icon="check"
				:disabled="!canConfirm"
				:loading="loading"
				@click="emit('confirm')"
			>
				{{ confirmLabel }}
			</UiButton>
		</template>
	</UiModal>
</template>

<style scoped>
.ui-trim-body {
	display: flex;
	flex-direction: column;
	gap: var(--space-md);
}

.ui-trim-status {
	display: flex;
	flex-direction: column;
	gap: var(--space-xs);
}

.ui-trim-copy {
	margin: 0;
	font-size: 0.9rem;
	line-height: 1.5;
	color: var(--text);
}

.ui-trim-badges {
	display: flex;
	flex-wrap: wrap;
	gap: var(--space-xs);
}
</style>
