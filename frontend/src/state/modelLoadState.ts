import { readonly, ref } from 'vue';
import type { ModelLoadStatus } from '@core/llm/local/model-load.js';
import { getTauriApp } from '@/services/tauriApp.js';

const status = ref<ModelLoadStatus>({ state: 'idle' });
let subscription: Promise<void> | null = null;

function ensureSubscribed(): void {
	if (subscription) {
		return;
	}
	subscription = getTauriApp()
		.then(({ modelLoad }) => {
			modelLoad.subscribe((next) => {
				status.value = next;
			});
		})
		.catch(() => {
			subscription = null;
		});
}

/** Exposes the in-browser model's download and load status (idle, loading, ready, or error). */
export function useModelLoadState() {
	ensureSubscribed();
	return { status: readonly(status) };
}
