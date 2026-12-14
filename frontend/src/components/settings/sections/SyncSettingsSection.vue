<script setup lang="ts">
import { ref, watch, type DeepReadonly } from 'vue';
import type { SyncConfig } from '@core/config/app-config.js';
import type { SyncRunResult } from '@core/sync/SyncEngine.js';
import UiBadge from '@/components/ui/UiBadge.vue';
import UiBanner from '@/components/ui/UiBanner.vue';
import UiButton from '@/components/ui/UiButton.vue';
import UiCard from '@/components/ui/UiCard.vue';
import UiHeading from '@/components/ui/UiHeading.vue';
import UiInput from '@/components/ui/UiInput.vue';

const props = withDefaults(
	defineProps<{
		syncConfig?: SyncConfig;
		hasServerKey?: boolean;
		hasEncryptionKey?: boolean;
		saving?: boolean;
		syncing?: boolean;
		error?: string | null;
		lastResult?: DeepReadonly<SyncRunResult> | null;
		lastSyncedAt?: string | null;
		generatedKey?: string;
	}>(),
	{
		syncConfig: undefined,
		hasServerKey: false,
		hasEncryptionKey: false,
		saving: false,
		syncing: false,
		error: null,
		lastResult: null,
		lastSyncedAt: null,
		generatedKey: '',
	},
);

const emit = defineEmits<{
	save: [
		payload: {
			enabled: boolean;
			serverUrl: string;
			storeId: string;
			deviceId: string;
			serverKey?: string;
			encryptionKey?: string;
		},
	];
	syncNow: [];
	generateKey: [];
}>();

const enabled = ref(props.syncConfig?.enabled ?? false);
const serverUrl = ref(props.syncConfig?.serverUrl ?? 'http://localhost:3200');
const storeId = ref(props.syncConfig?.storeId ?? 'default');
const deviceId = ref(props.syncConfig?.deviceId ?? crypto.randomUUID());
const serverKey = ref('');
const encryptionKey = ref('');

watch(
	() => props.syncConfig,
	(cfg) => {
		if (!cfg) return;
		enabled.value = cfg.enabled;
		serverUrl.value = cfg.serverUrl;
		storeId.value = cfg.storeId;
		deviceId.value = cfg.deviceId;
	},
);

watch(
	() => props.generatedKey,
	(key) => {
		if (key) {
			encryptionKey.value = key;
		}
	},
);

function handleSave(): void {
	emit('save', {
		enabled: enabled.value,
		serverUrl: serverUrl.value,
		storeId: storeId.value,
		deviceId: deviceId.value,
		...(serverKey.value.trim() ? { serverKey: serverKey.value.trim() } : {}),
		...(encryptionKey.value.trim() ? { encryptionKey: encryptionKey.value.trim() } : {}),
	});
	serverKey.value = '';
}
</script>

<template>
	<div class="sync-section">
		<UiCard padding="md" class="sync-card">
			<div class="header-row">
				<UiHeading
					:level="2"
					subtitle="End-to-end encrypted multi-device sync. Requires a sync-server setup."
				>
					Multi-Device Sync
				</UiHeading>
				<UiBadge :variant="enabled ? 'accent' : 'default'">
					{{ enabled ? 'Enabled' : 'Disabled' }}
				</UiBadge>
			</div>

			<UiBanner v-if="error" variant="error" :message="error" />

			<div class="field-grid">
				<UiInput
					v-model="serverUrl"
					label="Sync Server URL"
					placeholder="http://localhost:3200"
				/>
				<UiInput
					v-model="storeId"
					label="Store ID"
					placeholder="default"
				/>
				<UiInput
					v-model="deviceId"
					label="Device ID"
					placeholder="my-laptop"
				/>
				<UiInput
					v-model="serverKey"
					type="password"
					:label="hasServerKey ? 'Server Key (saved)' : 'Server Key'"
					placeholder="SYNC_SERVER_KEY"
				/>
			</div>

			<div class="key-row">
				<UiInput
					v-model="encryptionKey"
					type="password"
					:label="hasEncryptionKey ? 'Encryption Key (saved)' : 'Shared 256-bit Encryption Key'"
					placeholder="Base64 32-byte key shared across devices"
					class="key-input"
				/>
				<UiButton
					variant="secondary"
					size="sm"
					icon="plus"
					label="Generate Key"
					@click="emit('generateKey')"
				/>
			</div>

			<div class="actions-row">
				<UiButton
					variant="secondary"
					size="sm"
					:label="enabled ? 'Disable Sync' : 'Enable Sync'"
					@click="enabled = !enabled"
				/>
				<UiButton
					variant="primary"
					size="sm"
					icon="save"
					label="Save Sync Settings"
					:loading="saving"
					@click="handleSave"
				/>
				<UiButton
					variant="secondary"
					size="sm"
					icon="reset"
					label="Sync Now"
					:disabled="!syncConfig?.enabled"
					:loading="syncing"
					@click="emit('syncNow')"
				/>
			</div>

			<div v-if="lastResult" class="sync-status">
				<span>
					Last sync: pulled {{ lastResult.pulled }}, pushed {{ lastResult.pushed }},
					deleted {{ lastResult.deletedLocally }}, conflicts {{ lastResult.conflicts.length }}
				</span>
				<span v-if="lastSyncedAt" class="sync-time">({{ lastSyncedAt }})</span>
			</div>
		</UiCard>
	</div>
</template>

<style scoped>
.sync-section {
	display: flex;
	flex-direction: column;
	gap: var(--space-md);
}

.sync-card {
	display: flex;
	flex-direction: column;
	gap: var(--space-md);
}

.header-row {
	display: flex;
	align-items: flex-start;
	justify-content: space-between;
	gap: var(--space-sm);
}

.field-grid {
	display: grid;
	grid-template-columns: repeat(auto-fit, minmax(14rem, 1fr));
	gap: var(--space-sm);
}

.key-row {
	display: flex;
	align-items: flex-end;
	gap: var(--space-sm);
}

.key-input {
	flex: 1 1 auto;
}

.actions-row {
	display: flex;
	flex-wrap: wrap;
	gap: var(--space-sm);
}

.sync-status {
	font-size: 0.85rem;
	color: var(--text);
	opacity: 0.85;
	display: flex;
	flex-wrap: wrap;
	gap: 0.35rem;
}

.sync-time {
	opacity: 0.7;
}
</style>
