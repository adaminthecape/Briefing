export const IDLE_UNLOAD_MS = 5 * 60 * 1000;

/**
 * Loads an engine on first use and drops the reference once it has been idle for `idleMs`.
 * The next use loads it again. The timer is unref'd so it never keeps the process alive.
 */
export function idleEngine<T>(load: () => Promise<T>, idleMs = IDLE_UNLOAD_MS) {
	let engine: Promise<T> | undefined;
	let timer: ReturnType<typeof setTimeout> | undefined;
	let active = 0;

	return {
		async use<R>(run: (loaded: T) => Promise<R>): Promise<R> {
			clearTimeout(timer);
			timer = undefined;
			active++;
			try {
				// A failed load is not cached, so the next use retries it.
				engine ??= load().catch((err: unknown) => {
					engine = undefined;
					throw err;
				});
				return await run(await engine);
			} finally {
				active--;
				if (active === 0) {
					timer = setTimeout(() => {
						engine = undefined;
						timer = undefined;
					}, idleMs);
					timer.unref?.();
				}
			}
		},
	};
}
