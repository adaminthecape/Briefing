<script setup lang="ts">
import { ref } from 'vue';
import type { Integration } from '@core/config/app-config.js';
import type { IntegrationPayload } from '@/state/integrationState.js';
import DeleteButton from '@/components/common/DeleteButton.vue';
import IntegrationForm from '@/components/settings/IntegrationForm.vue';
import UiButton from '@/components/ui/UiButton.vue';

defineProps<{
	integrations: Record<string, Integration>;
	selectedIntegrationId: string | null;
	configuredSecrets?: Record<string, boolean>;
	loading: boolean;
}>();

const emit = defineEmits<{
	select: [id: string];
	update: [id: string, payload: IntegrationPayload];
	remove: [id: string];
}>();

const editingId = ref<string | null>(null);

function startEdit(id: string): void {
	editingId.value = id;
}

function cancelEdit(): void {
	editingId.value = null;
}

function handleSave(id: string, payload: IntegrationPayload): void {
	emit('update', id, payload);
	editingId.value = null;
}

function handleRemove(id: string): void {
	if (editingId.value === id) {
		editingId.value = null;
	}
	emit('remove', id);
}
</script>

<template>
	<section class="integration-list" aria-labelledby="integrations-heading">
		<div class="section-header">
			<h2 id="integrations-heading">AI Integrations</h2>
			<p class="section-subtitle">
				Configure OpenAI-compatible providers, models, and runner limits.
			</p>
		</div>

		<p v-if="Object.keys(integrations).length === 0" class="empty-note">
			No AI integrations configured yet. Add one below to connect a model provider.
		</p>

		<ul v-else class="items">
			<li
				v-for="(integration, id) in integrations"
				:key="id"
				class="integration-item"
				:class="{ active: id === selectedIntegrationId }"
			>
				<template v-if="editingId === id">
					<div class="edit-wrapper">
						<div class="edit-header">
							<strong>Edit Integration</strong>
							<code>{{ id }}</code>
						</div>
						<IntegrationForm
							mode="edit"
							:integration-id="id"
							:initial-value="integration"
							:has-existing-key="Boolean(configuredSecrets?.[integration.api_key_ref])"
							:loading="loading"
							@save="handleSave(id, $event)"
							@cancel="cancelEdit"
						/>
					</div>
				</template>

				<template v-else>
					<div class="integration-info">
						<div class="integration-title">
							<code>{{ id }}</code>
							<strong>{{ integration.model }}</strong>
							<span v-if="id === selectedIntegrationId" class="active-badge">Active</span>
						</div>
						<dl class="integration-meta">
							<div v-if="integration.backend === 'in-browser'">
								<dt>Backend:</dt>
								<dd>In-browser (WebGPU)</dd>
							</div>
							<div v-else-if="integration.backend === 'cloud-demo'">
								<dt>Backend:</dt>
								<dd>Cloud Demo AI (Cloudflare Workers AI)</dd>
							</div>
							<template v-else>
								<div>
									<dt>Base URL:</dt>
									<dd class="mono-value">{{ integration.base_url || 'Default' }}</dd>
								</div>
								<div>
									<dt>API Key:</dt>
									<dd>
										<code>{{ integration.api_key_ref }}</code>
										<span
											v-if="configuredSecrets"
											class="secret-status"
											:class="{ configured: configuredSecrets[integration.api_key_ref] }"
										>
											{{ configuredSecrets[integration.api_key_ref] ? 'Saved' : 'Not set' }}
										</span>
									</dd>
								</div>
							</template>
							<div
								v-if="
									integration.runner?.max_iterations !== undefined ||
									integration.runner?.timeout_ms !== undefined
								"
							>
								<dt>Limits:</dt>
								<dd class="mono-value">
									<span v-if="integration.runner?.max_iterations !== undefined">
										Max steps: {{ integration.runner.max_iterations }}
									</span>
									<span
										v-if="
											integration.runner?.max_iterations !== undefined &&
											integration.runner?.timeout_ms !== undefined
										"
									>
										·
									</span>
									<span v-if="integration.runner?.timeout_ms !== undefined">
										Timeout: {{ integration.runner.timeout_ms }} ms
									</span>
								</dd>
							</div>
						</dl>
					</div>

					<div class="integration-actions">
						<UiButton
							variant="primary"
							size="sm"
							:label="id === selectedIntegrationId ? 'Selected' : 'Select'"
							:disabled="loading || id === selectedIntegrationId"
							@click="emit('select', id)"
						/>
						<UiButton
							variant="secondary"
							size="sm"
							label="Edit"
							:disabled="loading"
							@click="startEdit(id)"
						/>
						<DeleteButton
							label="Remove"
							confirm-title="Remove Integration"
							:confirm-message="`Remove integration &quot;${id}&quot;? This action cannot be undone.`"
							confirm-label="Remove"
							:disabled="loading"
							@confirm="handleRemove(id)"
						/>
					</div>
				</template>
			</li>
		</ul>
	</section>
</template>

<style scoped>
.integration-list {
	display: flex;
	flex-direction: column;
	gap: 0.75rem;
	text-align: left;
}

.section-header h2 {
	margin: 0;
	font-size: 1.1rem;
}

.section-subtitle {
	margin: 0.2rem 0 0;
	font-size: 0.85rem;
}

.empty-note {
	margin: 0;
	font-size: 0.9rem;
}

.items {
	list-style: none;
	margin: 0;
	padding: 0;
	display: flex;
	flex-direction: column;
	gap: 0.65rem;
}

.integration-item {
	display: flex;
	flex-wrap: wrap;
	justify-content: space-between;
	align-items: flex-start;
	gap: 1rem;
	padding: 0.85rem 1rem;
	border: 1px solid var(--border);
	border-radius: var(--radius-md);
}

.integration-item.active {
	border-color: var(--accent-border);
	background: var(--accent-bg);
}

.edit-wrapper {
	width: 100%;
	display: flex;
	flex-direction: column;
	gap: 0.75rem;
}

.edit-header {
	display: flex;
	align-items: center;
	gap: 0.5rem;
	color: var(--text-h);
}

.integration-info {
	display: flex;
	flex-direction: column;
	gap: 0.35rem;
	flex: 1 1 200px;
	min-width: 0;
}

.integration-title {
	display: flex;
	align-items: center;
	flex-wrap: wrap;
	gap: 0.5rem;
	color: var(--text-h);
}

.active-badge {
	font-size: 0.75rem;
	font-weight: 600;
	padding: 0.1rem 0.45rem;
	border-radius: var(--radius-pill);
	background: var(--accent);
	color: var(--bg);
}

.secret-status {
	margin-left: 0.45rem;
	font-size: 0.75rem;
	opacity: 0.75;
}

.secret-status.configured {
	color: var(--accent);
	opacity: 1;
	font-weight: 500;
}

.integration-meta {
	display: flex;
	flex-direction: column;
	gap: 0.2rem;
	margin: 0;
	font-size: 0.84rem;
}

.integration-meta > div {
	display: flex;
	align-items: baseline;
	flex-wrap: wrap;
	gap: 0.4rem;
}

.integration-meta dt {
	font-weight: 500;
}

.integration-meta dd {
	margin: 0;
	word-break: break-all;
}

.mono-value {
	font-family: var(--mono);
}

.integration-actions {
	display: flex;
	flex-wrap: wrap;
	gap: 0.5rem;
	flex-shrink: 0;
}

button {
	padding: 0.4rem 0.75rem;
	border-radius: var(--radius-md);
	border: 1px solid var(--border);
	background: var(--bg);
	color: var(--text-h);
	cursor: pointer;
	font: inherit;
	font-size: 0.85rem;
}

button:hover:not(:disabled) {
	border-color: var(--accent-border);
}

button:disabled {
	opacity: 0.55;
	cursor: default;
}

.btn-select {
	border-color: var(--accent-border);
}
</style>
