<script setup lang="ts">
import { computed } from 'vue';
import UiButton from '@/components/ui/UiButton.vue';

const props = defineProps<{
	stages: readonly string[];
	sidebarStages: readonly string[] | undefined;
	disabled?: boolean;
}>();

const emit = defineEmits<{
	'update:sidebarStages': [sidebarStages: string[] | undefined];
}>();

const isCustom = computed(() => props.sidebarStages !== undefined);

function isStageVisible(stage: string): boolean {
	if (props.sidebarStages === undefined) {
		return true;
	}
	return props.sidebarStages.includes(stage);
}

function handleToggleStage(stage: string): void {
	const current = props.sidebarStages ?? [...props.stages];
	const next = current.includes(stage)
		? current.filter((s) => s !== stage)
		: props.stages.filter((s) => s === stage || current.includes(s));

	if (next.length === props.stages.length && props.stages.every((s) => next.includes(s))) {
		emit('update:sidebarStages', undefined);
		return;
	}
	emit('update:sidebarStages', next);
}

function handleResetDefaults(): void {
	emit('update:sidebarStages', undefined);
}
</script>

<template>
	<div class="sidebar-stages-editor">
		<div class="sidebar-stages-header">
			<p class="sidebar-stages-help">
				<template v-if="isCustom">
					<template v-if="sidebarStages && sidebarStages.length === 0">
						No stages selected — tasks in this category will be hidden in the sidebar.
					</template>
					<template v-else>
						Showing tasks from selected stages in the sidebar.
					</template>
				</template>
				<template v-else>
					Showing tasks from all stages in the sidebar (default). Uncheck stages to hide
					them.
				</template>
			</p>
			<UiButton
				v-if="isCustom"
				variant="secondary"
				size="sm"
				icon="reset"
				label="Show All (Default)"
				:disabled="disabled"
				@click="handleResetDefaults"
			/>
		</div>

		<div class="stage-options">
			<label v-for="stage in stages" :key="stage" class="stage-checkbox">
				<input
					type="checkbox"
					:checked="isStageVisible(stage)"
					:disabled="disabled"
					@change="handleToggleStage(stage)"
				/>
				<code>{{ stage }}</code>
			</label>
		</div>
	</div>
</template>

<style scoped>
.sidebar-stages-editor {
	display: flex;
	flex-direction: column;
	gap: 0.75rem;
}

.sidebar-stages-header {
	display: flex;
	justify-content: space-between;
	align-items: flex-start;
	gap: 0.75rem;
	flex-wrap: wrap;
}

.sidebar-stages-help {
	margin: 0;
	font-size: 0.85rem;
	flex: 1;
	min-width: 220px;
}

.stage-options {
	display: flex;
	flex-wrap: wrap;
	gap: 0.75rem 1rem;
	padding: 0.65rem 0.85rem;
	border: 1px solid var(--border);
	border-radius: var(--radius-md);
}

.stage-checkbox {
	display: inline-flex;
	align-items: center;
	gap: 0.4rem;
	font-size: 0.85rem;
	color: var(--text-h);
	cursor: pointer;
}

.stage-checkbox code {
	font-size: 0.85rem;
}

.btn-reset {
	display: inline-flex;
	align-items: center;
	gap: 0.35rem;
	padding: 0.38rem 0.7rem;
	border-radius: var(--radius-md);
	border: 1px solid var(--border);
	background: var(--bg);
	color: var(--text-h);
	font: inherit;
	font-size: 0.84rem;
	cursor: pointer;
}

.btn-reset:hover:not(:disabled) {
	border-color: var(--accent-border);
}

.btn-reset:disabled {
	opacity: 0.45;
	cursor: default;
}
</style>
