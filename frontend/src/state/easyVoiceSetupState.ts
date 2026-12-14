import { readonly, ref } from 'vue';

const isOpen = ref(false);

/** Opens the Easy Voice Setup modal. */
export function openEasyVoiceSetup(): void {
	isOpen.value = true;
}

/** Closes the Easy Voice Setup modal. */
export function closeEasyVoiceSetup(): void {
	isOpen.value = false;
}

/** Returns reactive state and actions for the Easy Voice Setup modal. */
export function useEasyVoiceSetupState() {
	return {
		isOpen: readonly(isOpen),
		openEasyVoiceSetup,
		closeEasyVoiceSetup,
	};
}
