import { readonly, ref } from 'vue';

export type ActiveView =
	| 'briefing'
	| 'home'
	| 'chat'
	| 'voice-test'
	| 'settings';

const activeView = ref<ActiveView>('briefing');

export function navigateTo(view: ActiveView): void {
	activeView.value = view;
}

export interface RestorableNavigationState {
	view: ActiveView;
}

export function restoreNavigationState(target: RestorableNavigationState): void {
	activeView.value = target.view;
}

export function useNavigationState() {
	return {
		activeView: readonly(activeView),
		navigateTo,
		restoreNavigationState,
	};
}
