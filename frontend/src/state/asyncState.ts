import { reactive, readonly } from 'vue';

export interface AsyncStatus {
	loading: boolean;
	error: string | null;
}

export function toErrorMessage(err: unknown): string {
	return err instanceof Error ? err.message : String(err);
}

/**
 * Creates a reusable loading/error state container and wrapper for async operations.
 */
export function createAsyncRunner() {
	const status = reactive<AsyncStatus>({
		loading: false,
		error: null,
	});

	async function run<T>(task: () => Promise<T>): Promise<T | undefined> {
		status.loading = true;
		status.error = null;
		try {
			return await task();
		} catch (err) {
			status.error = toErrorMessage(err);
			return undefined;
		} finally {
			status.loading = false;
		}
	}

	function setError(message: string | null): void {
		status.error = message;
	}

	function clearError(): void {
		status.error = null;
	}

	return {
		status: readonly(status),
		run,
		setError,
		clearError,
	};
}
