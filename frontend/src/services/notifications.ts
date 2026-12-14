import type {
	NotificationMessage,
	NotificationPlatform,
	NotificationPlatformAdapter,
	NotificationSettingsState,
	ScheduledReminderPayload,
} from '@core/ports.js';

export type {
	NotificationMessage,
	NotificationPlatform,
	NotificationPlatformAdapter,
	NotificationSettingsState,
	ScheduledReminderPayload,
};

const BROWSER_POLL_INTERVAL_MS = 15_000;

function reminderTargetTimestamp(reminder: ScheduledReminderPayload): string | null {
	if (reminder.status === 'active') {
		return reminder.dueAt;
	}
	if (reminder.status === 'snoozed') {
		return reminder.snoozedUntil;
	}
	return null;
}

function reminderFiredKey(reminder: ScheduledReminderPayload, ts: string): string {
	return `${reminder.id}:${ts}`;
}

/**
 * In-browser notification adapter using a local timer and the Web Notification API.
 */
export class BrowserNotificationAdapter implements NotificationPlatformAdapter {
	readonly platform = 'browser' as const;
	private reminders: ScheduledReminderPayload[] = [];
	private firedKeys = new Set<string>();
	private enabled = true;
	private timerId: ReturnType<typeof setInterval> | null = null;
	private listener: ((reminder: ScheduledReminderPayload) => void) | null = null;

	async applySettings(settings: NotificationSettingsState): Promise<void> {
		this.enabled = settings.enabled;
		if (
			this.enabled &&
			typeof Notification !== 'undefined' &&
			Notification.permission === 'default'
		) {
			try {
				await Notification.requestPermission();
			} catch {
				// Ignore permission prompt errors in restricted browser contexts.
			}
		}
		if (this.enabled) {
			this.checkDueReminders();
		}
	}

	async syncReminders(reminders: ScheduledReminderPayload[]): Promise<void> {
		this.reminders = [...reminders];
		const activeKeys = new Set<string>();
		for (const reminder of reminders) {
			const ts = reminderTargetTimestamp(reminder);
			if (ts) {
				activeKeys.add(reminderFiredKey(reminder, ts));
			}
		}
		for (const key of this.firedKeys) {
			if (!activeKeys.has(key)) {
				this.firedKeys.delete(key);
			}
		}
		this.checkDueReminders();
	}

	async subscribe(onFired: (reminder: ScheduledReminderPayload) => void): Promise<() => void> {
		this.dispose();
		this.listener = onFired;
		this.timerId = setInterval(() => this.checkDueReminders(), BROWSER_POLL_INTERVAL_MS);
		this.checkDueReminders();
		return () => this.dispose();
	}

	dispose(): void {
		if (this.timerId !== null) {
			clearInterval(this.timerId);
			this.timerId = null;
		}
		this.listener = null;
	}

	private checkDueReminders(): void {
		if (!this.enabled || !this.listener) {
			return;
		}
		const now = Date.now();
		for (const reminder of this.reminders) {
			const ts = reminderTargetTimestamp(reminder);
			if (!ts) {
				continue;
			}
			const dueMs = Date.parse(ts);
			if (Number.isNaN(dueMs) || dueMs > now) {
				continue;
			}
			const key = reminderFiredKey(reminder, ts);
			if (this.firedKeys.has(key)) {
				continue;
			}
			this.firedKeys.add(key);
			this.showWebNotification(reminder);
			this.listener(reminder);
		}
	}

	async notify(message: NotificationMessage): Promise<void> {
		if (!this.enabled || typeof Notification === 'undefined' || Notification.permission !== 'granted') {
			return;
		}
		try {
			new Notification(message.title, {
				body: message.body,
				...(message.tag ? { tag: message.tag } : {}),
			});
		} catch {
			// Ignore Web Notification failures in restricted contexts.
		}
	}

	private showWebNotification(reminder: ScheduledReminderPayload): void {
		void this.notify({
			title: reminder.title?.trim() || 'Reminder',
			body: reminder.text,
			tag: reminder.tag ?? reminder.id,
		});
	}
}

/**
 * Intermediary that routes notification settings, reminder scheduling, and fired events
 * to the active platform implementation (defaults to BrowserNotificationAdapter; host
 * runtimes such as Tauri register their native adapter via `useAdapter`).
 */
export class NotificationRouter {
	private adapter: NotificationPlatformAdapter;
	private activeListener: ((reminder: ScheduledReminderPayload) => void) | null = null;
	private latestSettings: NotificationSettingsState | null = null;
	private latestReminders: ScheduledReminderPayload[] | null = null;

	constructor(initialAdapter: NotificationPlatformAdapter = new BrowserNotificationAdapter()) {
		this.adapter = initialAdapter;
	}

	get platform(): NotificationPlatform {
		return this.adapter.platform;
	}

	/** Swaps the active platform adapter (e.g. registering TauriNotificationAdapter at startup). */
	async useAdapter(nextAdapter: NotificationPlatformAdapter): Promise<void> {
		if (this.adapter === nextAdapter) {
			return;
		}
		this.adapter.dispose();
		this.adapter = nextAdapter;
		if (this.activeListener) {
			await this.adapter.subscribe(this.activeListener);
		}
		if (this.latestSettings) {
			await this.adapter.applySettings(this.latestSettings);
		}
		if (this.latestReminders) {
			await this.adapter.syncReminders(this.latestReminders);
		}
	}

	async applySettings(settings: NotificationSettingsState): Promise<void> {
		this.latestSettings = settings;
		await this.adapter.applySettings(settings);
	}

	async syncReminders(reminders: ScheduledReminderPayload[]): Promise<void> {
		this.latestReminders = [...reminders];
		await this.adapter.syncReminders(reminders);
	}

	async subscribe(onFired: (reminder: ScheduledReminderPayload) => void): Promise<() => void> {
		this.activeListener = onFired;
		const unsub = await this.adapter.subscribe(onFired);
		return () => {
			this.activeListener = null;
			unsub();
		};
	}

	dispose(): void {
		this.activeListener = null;
		this.adapter.dispose();
	}
}

let defaultRouter: NotificationRouter | null = null;

/** Returns the singleton NotificationRouter for the current runtime. */
export function getNotificationRouter(): NotificationRouter {
	if (!defaultRouter) {
		defaultRouter = new NotificationRouter();
	}
	return defaultRouter;
}
