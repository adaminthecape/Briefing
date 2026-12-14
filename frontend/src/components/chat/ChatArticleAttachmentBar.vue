<script setup lang="ts">
import { computed } from 'vue';
import type { BriefingListItem } from '@core/briefing/index.js';
import type { AttachedChatArticle } from '@core/chat/index.js';
import { estimateTokenCount } from '@core/llm/text-trim.js';
import AppIcon from '@/components/common/AppIcon.vue';
import UiBadge from '@/components/ui/UiBadge.vue';
import UiButton from '@/components/ui/UiButton.vue';
import UiSelect from '@/components/ui/UiSelect.vue';

const props = withDefaults(
	defineProps<{
		articles: readonly BriefingListItem[];
		attachedArticle: AttachedChatArticle | null;
		selectedArticleId?: string;
		disabled?: boolean;
	}>(),
	{
		selectedArticleId: undefined,
		disabled: false,
	},
);

const emit = defineEmits<{
	selectArticle: [articleId: string];
	detach: [];
}>();

const isArchivedAttached = computed(() => {
	if (!props.attachedArticle) return false;
	return !props.articles.some((a) => a.id === props.attachedArticle!.id);
});

const attachedTokens = computed(() =>
	props.attachedArticle ? estimateTokenCount(props.attachedArticle.contextText) : 0,
);

function handleSelectChange(value: string): void {
	emit('selectArticle', value);
}
</script>

<template>
	<div class="chat-attach-bar">
		<div class="chat-attach-label">
			<AppIcon name="file" />
			<span>Attach article</span>
		</div>

		<div class="chat-attach-select-wrap">
			<UiSelect
				:model-value="selectedArticleId ?? attachedArticle?.id ?? ''"
				size="sm"
				:disabled="disabled"
				aria-label="Attach article to chat"
				@update:model-value="handleSelectChange"
			>
				<option value="">None (general chat)</option>
				<option v-if="isArchivedAttached && attachedArticle" :value="attachedArticle.id">
					{{ attachedArticle.title }} (archived)
				</option>
				<option v-for="item in articles" :key="item.id" :value="item.id">
					{{ item.title }}
				</option>
			</UiSelect>
		</div>

		<div v-if="attachedArticle" class="chat-attach-meta">
			<UiBadge variant="accent">
				{{ attachedArticle.isSummarized ? 'Summarized' : 'Full' }} · ~{{ attachedTokens }} tok
			</UiBadge>
			<UiButton
				variant="ghost"
				size="xs"
				icon="close"
				aria-label="Detach article"
				tooltip="Detach article from this chat"
				:disabled="disabled"
				@click="emit('detach')"
			/>
		</div>
	</div>
</template>

<style scoped>
.chat-attach-bar {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: var(--space-xs);
	padding: var(--space-xs) var(--space-sm);
	border: 1px solid var(--border);
	border-radius: var(--radius-md);
	background: var(--code-bg);
}

.chat-attach-label {
	display: inline-flex;
	align-items: center;
	gap: var(--space-xs);
	font-size: 0.78rem;
	font-weight: 600;
	color: var(--text-h);
	white-space: nowrap;
}

.chat-attach-select-wrap {
	flex: 1 1 12rem;
	min-width: 0;
}

.chat-attach-meta {
	display: inline-flex;
	align-items: center;
	gap: var(--space-xs);
	flex-shrink: 0;
}
</style>
