import { computed, readonly, ref, watch } from 'vue';
import { emptyAppConfig, saveAppSettings, useSettingsState } from '@/state/settingsState.js';

const DESKTOP_BREAKPOINT_QUERY = '(min-width: 1024px)';

const isOpen = ref(false);
const isDesktopViewport = ref(getInitialDesktopViewport());
let listenersInitialized = false;

function getInitialDesktopViewport(): boolean {
	if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
		return true;
	}
	return window.matchMedia(DESKTOP_BREAKPOINT_QUERY).matches;
}

function ensureSidebarListeners(): void {
	if (listenersInitialized) {
		return;
	}
	listenersInitialized = true;

	if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
		const mql = window.matchMedia(DESKTOP_BREAKPOINT_QUERY);
		isDesktopViewport.value = mql.matches;
		const onChange = (event: MediaQueryListEvent) => {
			isDesktopViewport.value = event.matches;
		};
		mql.addEventListener('change', onChange);
	}

	const { settings } = useSettingsState();
	const persistentMode = computed(
		() => Boolean(settings.value?.persistent_sidebar) && isDesktopViewport.value,
	);

	watch(
		persistentMode,
		(nextPersistent, prevPersistent) => {
			if (nextPersistent && !prevPersistent) {
				isOpen.value = true;
			} else if (!nextPersistent && prevPersistent) {
				isOpen.value = false;
			}
		},
		{ immediate: true },
	);
}

/** Opens the left navigation sidebar. */
export function openSidebar(): void {
	isOpen.value = true;
}

/** Closes the left navigation sidebar. */
export function closeSidebar(): void {
	isOpen.value = false;
}

/** Toggles the left navigation sidebar open/closed. */
export function toggleSidebar(): void {
	isOpen.value = !isOpen.value;
}

/** Persists the top-level persistent_sidebar setting in AppConfig. */
export async function setPersistentSidebar(enabled: boolean): Promise<boolean> {
	const { settings } = useSettingsState();
	const current = settings.value ?? emptyAppConfig();
	return saveAppSettings({
		...current,
		persistent_sidebar: enabled,
	});
}

/** Exposes generic, app-agnostic sidebar drawer and responsive viewport state. */
export function useSidebarShellState() {
	ensureSidebarListeners();
	const { settings } = useSettingsState();
	const persistentSidebarSetting = computed(() => Boolean(settings.value?.persistent_sidebar));
	const isPersistentMode = computed(
		() => persistentSidebarSetting.value && isDesktopViewport.value,
	);

	return {
		isOpen: readonly(isOpen),
		isDesktopViewport: readonly(isDesktopViewport),
		persistentSidebarSetting,
		isPersistentMode,
		openSidebar,
		closeSidebar,
		toggleSidebar,
		setPersistentSidebar,
	};
}
