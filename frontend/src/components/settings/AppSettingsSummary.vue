<script setup lang="ts">
import type { AppConfig } from '@core/config/app-config.js';
import UiCard from '@/components/ui/UiCard.vue';
import UiHeading from '@/components/ui/UiHeading.vue';

defineProps<{
	settings: AppConfig | null;
}>();
</script>

<template>
	<UiCard padding="md" class="settings-summary" aria-labelledby="settings-summary-heading">
		<UiHeading id="settings-summary-heading" :level="2">App Settings File</UiHeading>

		<p v-if="!settings" class="empty-note">
			No <code>settings.json</code> file found yet.
		</p>

		<div v-else class="summary-content">
			<dl class="summary-grid">
				<div>
					<dt>Selected Integration</dt>
					<dd><code>{{ settings.selected_integration ?? 'none' }}</code></dd>
				</div>
				<div>
					<dt>Thinking</dt>
					<dd><code>{{ String(settings.thinking ?? 'default') }}</code></dd>
				</div>
				<div>
					<dt>Speech Enabled</dt>
					<dd><code>{{ String(settings.speech_enabled ?? false) }}</code></dd>
				</div>
				<div>
					<dt>STT Model</dt>
					<dd><code>{{ settings.stt_model ?? 'auto' }}</code></dd>
				</div>
			</dl>
		</div>
	</UiCard>
</template>

<style scoped>
.settings-summary {
	display: flex;
	flex-direction: column;
	gap: var(--space-md);
	min-width: 0;
}

.summary-grid code {
	display: inline-block;
	padding: 0.15rem 0.45rem;
	border: 1px solid var(--border);
	border-radius: var(--radius-sm);
	background: var(--bg);
	font-family: var(--mono);
	font-size: 0.84rem;
	color: var(--text-h);
}

.empty-note {
	margin: 0;
	font-size: 0.9rem;
}

.summary-content {
	display: flex;
	flex-direction: column;
	gap: 0.85rem;
	min-width: 0;
}

.summary-grid {
	display: grid;
	grid-template-columns: repeat(auto-fit, minmax(min(180px, 100%), 1fr));
	gap: 0.75rem;
	margin: 0;
}

.summary-grid dt {
	font-size: 0.8rem;
	margin-bottom: 0.2rem;
}

.summary-grid dd {
	margin: 0;
	overflow-wrap: anywhere;
}

.raw-json summary {
	cursor: pointer;
	font-size: 0.85rem;
	color: var(--text-h);
}

.raw-json pre {
	margin: 0.5rem 0 0;
	padding: 0.75rem;
	border-radius: var(--radius-md);
	background: var(--code-bg);
	color: var(--text-h);
	font-family: var(--mono);
	font-size: 0.8rem;
	overflow-x: auto;
}
</style>
