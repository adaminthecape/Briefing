import { readonly, ref } from 'vue';

const isOpen = ref(false);

/** Opens the Easy AI Setup modal. */
export function openEasySetup(): void {
	isOpen.value = true;
}

/** Closes the Easy AI Setup modal. */
export function closeEasySetup(): void {
	isOpen.value = false;
}

/** Returns reactive state and actions for the Easy AI Setup modal. */
export function useEasySetupState() {
	return {
		isOpen: readonly(isOpen),
		openEasySetup,
		closeEasySetup,
	};
}
