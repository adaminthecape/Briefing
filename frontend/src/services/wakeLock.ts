interface WakeLockSentinelLike {
	release(): Promise<void>;
}

let sentinel: WakeLockSentinelLike | null = null;
let keepAwakeRequested = false;

async function requestLock(): Promise<void> {
	if (!keepAwakeRequested || typeof navigator === 'undefined') return;
	const wakeLock = (navigator as unknown as { wakeLock?: { request(type: 'screen'): Promise<WakeLockSentinelLike> } }).wakeLock;
	if (!wakeLock?.request) return;
	try {
		sentinel = await wakeLock.request('screen');
	} catch {
		// Wake lock may be denied on battery saver or unsupported WebViews; fail silently.
	}
}

function handleVisibilityChange(): void {
	if (typeof document !== 'undefined' && document.visibilityState === 'visible' && keepAwakeRequested) {
		void requestLock();
	}
}

/** Requests a screen wake lock for desk-mode Focus sessions. */
export async function acquireWakeLock(): Promise<void> {
	keepAwakeRequested = true;
	if (typeof document !== 'undefined') {
		document.removeEventListener('visibilitychange', handleVisibilityChange);
		document.addEventListener('visibilitychange', handleVisibilityChange);
	}
	await requestLock();
}

/** Releases the screen wake lock when leaving Focus Mode. */
export async function releaseWakeLock(): Promise<void> {
	keepAwakeRequested = false;
	if (typeof document !== 'undefined') {
		document.removeEventListener('visibilitychange', handleVisibilityChange);
	}
	if (sentinel) {
		const current = sentinel;
		sentinel = null;
		await current.release().catch(() => {});
	}
}
