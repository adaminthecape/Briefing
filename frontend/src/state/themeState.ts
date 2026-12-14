import { computed, watch, type Ref } from 'vue';
import type { AppConfig } from '@core/config/app-config.js';
import {
	DEFAULT_THEME_NAME,
	resolveTheme,
	THEME_PRESETS,
	type SavedTheme,
	type ThemeColorKey,
	type ThemeColors,
	type ThemeConfig,
	type ThemeDensity,
	type ThemeFontFamily,
	type ThemeFontSize,
	type ThemePaddingSize,
	type ThemeRadiusPreset,
} from '@core/config/theme.js';
import { applyThemeToDocument } from '@/services/theme.js';
import {
	emptyAppConfig,
	saveAppSettings,
	useSettingsState,
} from '@/state/settingsState.js';

export interface ThemeStorageAdapter {
	theme: Ref<ThemeConfig | undefined>;
	savedThemes: Ref<Record<string, SavedTheme>>;
	saving: Ref<boolean>;
	error: Ref<string | null>;
	saveTheme: (nextTheme: ThemeConfig) => Promise<boolean>;
	saveSavedThemes: (nextSaved: Record<string, SavedTheme>) => Promise<boolean>;
}

function createDefaultSettingsThemeAdapter(): ThemeStorageAdapter {
	const { settings, loading, error } = useSettingsState();
	return {
		theme: computed(() => settings.value?.theme),
		savedThemes: computed<Record<string, SavedTheme>>(() => settings.value?.saved_themes ?? {}),
		saving: loading,
		error,
		saveTheme: async (nextTheme) => {
			const current: AppConfig = settings.value ?? emptyAppConfig();
			return saveAppSettings({
				...current,
				theme: nextTheme,
			});
		},
		saveSavedThemes: async (nextSaved) => {
			const current: AppConfig = settings.value ?? emptyAppConfig();
			const { saved_themes: _old, ...withoutSaved } = current;
			return saveAppSettings({
				...withoutSaved,
				...(Object.keys(nextSaved).length > 0 ? { saved_themes: nextSaved } : {}),
			});
		},
	};
}

let activeAdapter: ThemeStorageAdapter | null = null;
let watcherStarted = false;
let stopThemeWatch: (() => void) | null = null;

function getAdapter(): ThemeStorageAdapter {
	if (!activeAdapter) {
		activeAdapter = createDefaultSettingsThemeAdapter();
	}
	return activeAdapter;
}

/** Registers a custom theme persistence adapter (call before mounting the app). */
export function setThemeStorageAdapter(adapter: ThemeStorageAdapter): void {
	activeAdapter = adapter;
	if (watcherStarted) {
		stopThemeWatch?.();
		watcherStarted = false;
		ensureThemeWatcher();
	}
}

function ensureThemeWatcher(): void {
	if (watcherStarted) {
		return;
	}
	watcherStarted = true;
	const adapter = getAdapter();
	stopThemeWatch = watch(
		() => adapter.theme.value,
		(themeConfig) => {
			applyThemeToDocument(resolveTheme(themeConfig));
		},
		{ immediate: true, deep: true },
	);
}

async function persistTheme(nextTheme: ThemeConfig): Promise<boolean> {
	return getAdapter().saveTheme(nextTheme);
}

function currentStyleFields(current?: ThemeConfig): Partial<ThemeConfig> {
	if (!current) {
		return {};
	}
	return {
		...(current.radius ? { radius: current.radius } : {}),
		...(current.fontFamily ? { fontFamily: current.fontFamily } : {}),
		...(current.fontSize ? { fontSize: current.fontSize } : {}),
		...(current.density ? { density: current.density } : {}),
		...(current.padding ? { padding: current.padding } : {}),
	};
}

/** Selects a preset theme by name, clearing individual colour overrides, and saves immediately. */
export async function selectPreset(presetName: string): Promise<boolean> {
	const validName = THEME_PRESETS[presetName] ? presetName : DEFAULT_THEME_NAME;
	return persistTheme({
		...currentStyleFields(getAdapter().theme.value),
		name: validName,
	});
}

/** Sets a single colour override on top of the active preset and saves immediately. */
export async function setColorOverride(key: ThemeColorKey, hex: string): Promise<boolean> {
	const currentTheme = getAdapter().theme.value;
	const activeName = currentTheme?.name ?? DEFAULT_THEME_NAME;
	const nextColors: Partial<ThemeColors> = {
		...(currentTheme?.colors ?? {}),
		[key]: hex,
	};
	return persistTheme({
		...currentStyleFields(currentTheme),
		name: activeName,
		colors: nextColors,
	});
}

/** Removes a single colour override so it falls back to the active preset and saves immediately. */
export async function clearColorOverride(key: ThemeColorKey): Promise<boolean> {
	const currentTheme = getAdapter().theme.value;
	if (!currentTheme?.colors || !(key in currentTheme.colors)) {
		return true;
	}
	const { [key]: _removed, ...rest } = currentTheme.colors;
	const hasRemaining = Object.keys(rest).length > 0;
	return persistTheme({
		...currentStyleFields(currentTheme),
		name: currentTheme.name,
		...(hasRemaining ? { colors: rest } : {}),
	});
}

/** Updates a style token (radius, fontFamily, fontSize, density, or padding) and saves immediately. */
export async function setThemeStyle(
	patch: Pick<ThemeConfig, 'radius' | 'fontFamily' | 'fontSize' | 'density' | 'padding'>,
): Promise<boolean> {
	const currentTheme = getAdapter().theme.value;
	return persistTheme({
		...currentTheme,
		name: currentTheme?.name ?? DEFAULT_THEME_NAME,
		...patch,
	});
}

export function setRadius(radius: ThemeRadiusPreset): Promise<boolean> {
	return setThemeStyle({ radius });
}

export function setFontFamily(fontFamily: ThemeFontFamily): Promise<boolean> {
	return setThemeStyle({ fontFamily });
}

export function setFontSize(fontSize: ThemeFontSize): Promise<boolean> {
	return setThemeStyle({ fontSize });
}

export function setDensity(density: ThemeDensity): Promise<boolean> {
	return setThemeStyle({ density });
}

export function setPadding(padding: ThemePaddingSize): Promise<boolean> {
	return setThemeStyle({ padding });
}

/** Resets theme configuration to the default preset with no overrides and saves immediately. */
export async function resetTheme(): Promise<boolean> {
	return persistTheme({ name: DEFAULT_THEME_NAME });
}

function toSavedThemeId(label: string): string {
	const slug = label
		.toLowerCase()
		.trim()
		.replace(/[^a-z0-9]+/g, '-')
		.replace(/^-+|-+$/g, '');
	return slug || `theme-${Date.now()}`;
}

function snapshotThemeConfig(theme?: ThemeConfig): ThemeConfig {
	const base = theme ?? { name: DEFAULT_THEME_NAME };
	return {
		name: base.name,
		...(base.colors && Object.keys(base.colors).length > 0 ? { colors: { ...base.colors } } : {}),
		...(base.radius ? { radius: base.radius } : {}),
		...(base.fontFamily ? { fontFamily: base.fontFamily } : {}),
		...(base.fontSize ? { fontSize: base.fontSize } : {}),
		...(base.density ? { density: base.density } : {}),
		...(base.padding ? { padding: base.padding } : {}),
	};
}

/** Saves the active theme configuration as a named custom theme. */
export async function saveCustomTheme(label: string): Promise<boolean> {
	const trimmed = label.trim();
	if (!trimmed) {
		return false;
	}
	const adapter = getAdapter();
	const id = toSavedThemeId(trimmed);
	const savedEntry: SavedTheme = {
		label: trimmed,
		theme: snapshotThemeConfig(adapter.theme.value),
	};
	return adapter.saveSavedThemes({
		...adapter.savedThemes.value,
		[id]: savedEntry,
	});
}

/** Applies a previously saved custom theme. */
export async function applySavedTheme(id: string): Promise<boolean> {
	const adapter = getAdapter();
	const saved = adapter.savedThemes.value[id];
	if (!saved) {
		return false;
	}
	return persistTheme(snapshotThemeConfig(saved.theme));
}

/** Deletes a saved custom theme. */
export async function deleteSavedTheme(id: string): Promise<boolean> {
	const adapter = getAdapter();
	if (!(id in adapter.savedThemes.value)) {
		return true;
	}
	const { [id]: _removed, ...rest } = adapter.savedThemes.value;
	return adapter.saveSavedThemes(rest);
}

/** Exposes reactive theme state, presets, overrides, and immediate-save actions. */
export function useThemeState() {
	ensureThemeWatcher();
	const adapter = getAdapter();

	const resolvedTheme = computed(() => resolveTheme(adapter.theme.value));
	const activePresetName = computed(() => resolvedTheme.value.name);
	const colorOverrides = computed<Partial<ThemeColors>>(
		() => adapter.theme.value?.colors ?? {},
	);
	const savedThemes = computed<Record<string, SavedTheme>>(() => adapter.savedThemes.value);

	return {
		presets: Object.values(THEME_PRESETS),
		resolvedTheme,
		activePresetName,
		colorOverrides,
		savedThemes,
		saving: adapter.saving,
		error: adapter.error,
		selectPreset,
		setColorOverride,
		clearColorOverride,
		setRadius,
		setFontFamily,
		setFontSize,
		setDensity,
		setPadding,
		resetTheme,
		saveCustomTheme,
		applySavedTheme,
		deleteSavedTheme,
	};
}
