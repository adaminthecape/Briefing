import { invoke } from '@tauri-apps/api/core';
import { listen, type UnlistenFn } from '@tauri-apps/api/event';
import type {
	NotificationPlatformAdapter,
	NotificationSettingsState,
	ScheduledReminderPayload,
} from '../core/ports.js';

function detectTauriNotificationPlatform(): 'windows' | 'android' | 'desktop' {
	if (typeof navigator !== 'undefined') {
		if (/Android/i.test(navigator.userAgent)) {
			return 'android';
		}
		if (/Windows/i.test(navigator.userAgent)) {
			return 'windows';
		}
	}
	return 'desktop';
}

/**
 * Tauri-backed notification adapter for desktop (Windows/Linux/macOS) and Android.
 * Delegates scheduling and native OS notifications to the Rust backend.
 */
export class TauriNotificationAdapter implements NotificationPlatformAdapter {
	private unlisten: UnlistenFn | null = null;

	constructor(
		public readonly platform: 'windows' | 'android' | 'desktop' = detectTauriNotificationPlatform(),
	) {}

	async applySettings(settings: NotificationSettingsState): Promise<void> {
		await invoke('set_notification_settings', { settings });
	}

	async syncReminders(reminders: ScheduledReminderPayload[]): Promise<void> {
		await invoke('sync_reminders', { reminders });
	}

	async subscribe(onFired: (reminder: ScheduledReminderPayload) => void): Promise<() => void> {
		this.dispose();
		this.unlisten = await listen<ScheduledReminderPayload>('reminder:fired', (event) => {
			onFired(event.payload);
		});
		return () => this.dispose();
	}

	dispose(): void {
		if (this.unlisten) {
			this.unlisten();
			this.unlisten = null;
		}
	}
}
