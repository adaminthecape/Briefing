import { reactive, readonly } from 'vue';
import type { SyncConfig } from '@core/config/app-config.js';
import { generateSyncKeyBase64 } from '@core/sync/crypto.js';
import type { SyncRunResult } from '@core/sync/SyncEngine.js';
import { getAppService } from '@/services/tauriApp.js';
import { toErrorMessage } from '@/state/asyncState.js';
import { emptyAppConfig, saveAppSettings, useSettingsState } from '@/state/settingsState.js';

export const DEFAULT_SYNC_SERVER_KEY_REF = 'SYNC_SERVER_KEY';
export const DEFAULT_SYNC_ENCRYPTION_KEY_REF = 'SYNC_ENCRYPTION_KEY';

export interface SaveSyncInput {
	enabled: boolean;
	serverUrl: string;
	storeId: string;
	deviceId: string;
	serverKey?: string;
	encryptionKey?: string;
}

export interface SyncUiState {
	syncing: boolean;
	saving: boolean;
	error: string | null;
	lastResult: SyncRunResult | null;
	lastSyncedAt: string | null;
	hasServerKey: boolean;
	hasEncryptionKey: boolean;
}

const state = reactive<SyncUiState>({
	syncing: false,
	saving: false,
	error: null,
	lastResult: null,
	lastSyncedAt: null,
	hasServerKey: false,
	hasEncryptionKey: false,
});

export async function refreshSyncSecrets(): Promise<void> {
	try {
		const service = await getAppService();
		const cfg = await service.getAppConfig();
		const serverRef = cfg.sync?.serverKeyRef ?? DEFAULT_SYNC_SERVER_KEY_REF;
		const encRef = cfg.sync?.encryptionKeyRef ?? DEFAULT_SYNC_ENCRYPTION_KEY_REF;
		const [hasServer, hasEnc] = await Promise.all([
			service.hasSecret(serverRef),
			service.hasSecret(encRef),
		]);
		state.hasServerKey = hasServer;
		state.hasEncryptionKey = hasEnc;
	} catch {
		// Ignore secret probe failures before initialization.
	}
}

export async function saveSyncConfig(input: SaveSyncInput): Promise<boolean> {
	state.saving = true;
	state.error = null;
	try {
		const service = await getAppService();
		const { settings } = useSettingsState();
		const current = settings.value ?? emptyAppConfig();
		const serverKeyRef = current.sync?.serverKeyRef ?? DEFAULT_SYNC_SERVER_KEY_REF;
		const encryptionKeyRef = current.sync?.encryptionKeyRef ?? DEFAULT_SYNC_ENCRYPTION_KEY_REF;

		if (input.serverKey?.trim()) {
			await service.setSecret(serverKeyRef, input.serverKey.trim());
		}
		if (input.encryptionKey?.trim()) {
			await service.setSecret(encryptionKeyRef, input.encryptionKey.trim());
		}

		const nextSync: SyncConfig = {
			enabled: input.enabled,
			serverUrl: input.serverUrl.trim(),
			storeId: input.storeId.trim() || 'default',
			deviceId: input.deviceId.trim() || crypto.randomUUID(),
			serverKeyRef,
			encryptionKeyRef,
		};

		const ok = await saveAppSettings({
			...current,
			sync: nextSync,
		});
		await refreshSyncSecrets();
		return ok;
	} catch (err) {
		state.error = toErrorMessage(err);
		return false;
	} finally {
		state.saving = false;
	}
}

export async function runSyncNow(): Promise<SyncRunResult | null> {
	state.syncing = true;
	state.error = null;
	try {
		const service = await getAppService();
		const result = await service.syncNow();
		state.lastResult = result;
		state.lastSyncedAt = new Date().toISOString();
		return result;
	} catch (err) {
		state.error = toErrorMessage(err);
		return null;
	} finally {
		state.syncing = false;
	}
}

export function generateNewEncryptionKey(): string {
	return generateSyncKeyBase64();
}

export function useSyncState() {
	return {
		state: readonly(state),
		refreshSyncSecrets,
		saveSyncConfig,
		runSyncNow,
		generateNewEncryptionKey,
	};
}
