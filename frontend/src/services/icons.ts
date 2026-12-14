import { library } from '@fortawesome/fontawesome-svg-core';
import {
	faArrowDown,
	faArrowLeft,
	faArrowUp,
	faArrowUpRightFromSquare,
	faBackwardStep,
	faBars,
	faBell,
	faBoltLightning,
	faBoxesStacked,
	faBrain,
	faBullseye,
	faCamera,
	faCheck,
	faChevronDown,
	faChevronRight,
	faChevronUp,
	faClock,
	faCloud,
	faCog,
	faComments,
	faCopy,
	faCrosshairs,
	faCubes,
	faDatabase,
	faFileLines,
	faFloppyDisk,
	faFolder,
	faFolderOpen,
	faForwardStep,
	faMagnifyingGlass,
	faMicrochip,
	faMicrophone,
	faPalette,
	faPaperPlane,
	faPause,
	faPen,
	faPlay,
	faPlug,
	faPlus,
	faRobot,
	faRotateLeft,
	faStop,
	faTrash,
	faVolumeHigh,
	faVolumeXmark,
	faWandMagicSparkles,
	faWifi,
	faXmark,
} from '@fortawesome/free-solid-svg-icons';

/**
 * Registers all Font Awesome icons used across the application in a single place.
 */
library.add(
	faArrowDown,
	faArrowLeft,
	faArrowUp,
	faArrowUpRightFromSquare,
	faBackwardStep,
	faBars,
	faBell,
	faBoltLightning,
	faBoxesStacked,
	faBrain,
	faBullseye,
	faCamera,
	faCheck,
	faChevronDown,
	faChevronRight,
	faChevronUp,
	faClock,
	faCloud,
	faCog,
	faComments,
	faCopy,
	faCrosshairs,
	faCubes,
	faDatabase,
	faFileLines,
	faFloppyDisk,
	faFolder,
	faFolderOpen,
	faForwardStep,
	faMagnifyingGlass,
	faMicrochip,
	faMicrophone,
	faPalette,
	faPaperPlane,
	faPause,
	faPen,
	faPlay,
	faPlug,
	faPlus,
	faRobot,
	faRotateLeft,
	faStop,
	faTrash,
	faVolumeHigh,
	faVolumeXmark,
	faWandMagicSparkles,
	faWifi,
	faXmark,
);

export type AppIconName =
	| 'arrow-down'
	| 'arrow-left'
	| 'arrow-up'
	| 'backward-step'
	| 'bars'
	| 'bell'
	| 'bullseye'
	| 'camera'
	| 'check'
	| 'chevron-down'
	| 'chevron-right'
	| 'chevron-up'
	| 'clock'
	| 'cloud'
	| 'cog'
	| 'edit'
	| 'external-link'
	| 'file'
	| 'folder'
	| 'folder-open'
	| 'forward-step'
	| 'category'
	| 'chat'
	| 'copy'
	| 'database'
	| 'task'
	| 'workspace'
	| 'mic'
	| 'palette'
	| 'pause'
	| 'play'
	| 'plug'
	| 'plus'
	| 'reset'
	| 'save'
	| 'search'
	| 'send'
	| 'stop'
	| 'trash'
	| 'volume-high'
	| 'volume-mute'
	| 'wifi'
	| 'ai'
	| 'generate'
	| 'close';

const ICON_MAP: Record<AppIconName, [string, string]> = {
	'arrow-down': ['fas', 'arrow-down'],
	'arrow-left': ['fas', 'arrow-left'],
	'arrow-up': ['fas', 'arrow-up'],
	'backward-step': ['fas', 'backward-step'],
	bars: ['fas', 'bars'],
	bell: ['fas', 'bell'],
	bullseye: ['fas', 'bullseye'],
	camera: ['fas', 'camera'],
	check: ['fas', 'check'],
	'chevron-down': ['fas', 'chevron-down'],
	'chevron-right': ['fas', 'chevron-right'],
	'chevron-up': ['fas', 'chevron-up'],
	clock: ['fas', 'clock'],
	cloud: ['fas', 'cloud'],
	cog: ['fas', 'cog'],
	edit: ['fas', 'pen'],
	'external-link': ['fas', 'arrow-up-right-from-square'],
	file: ['fas', 'file-lines'],
	folder: ['fas', 'folder'],
	'folder-open': ['fas', 'folder-open'],
	'forward-step': ['fas', 'forward-step'],
	category: ['fas', 'boxes-stacked'],
	chat: ['fas', 'comments'],
	copy: ['fas', 'copy'],
	database: ['fas', 'database'],
	task: ['fas', 'crosshairs'],
	workspace: ['fas', 'cubes'],
	mic: ['fas', 'microphone'],
	palette: ['fas', 'palette'],
	pause: ['fas', 'pause'],
	play: ['fas', 'play'],
	plug: ['fas', 'plug'],
	plus: ['fas', 'plus'],
	reset: ['fas', 'rotate-left'],
	save: ['fas', 'floppy-disk'],
	search: ['fas', 'magnifying-glass'],
	send: ['fas', 'paper-plane'],
	stop: ['fas', 'stop'],
	trash: ['fas', 'trash'],
	'volume-high': ['fas', 'volume-high'],
	'volume-mute': ['fas', 'volume-xmark'],
	wifi: ['fas', 'wifi'],
	ai: ['fas', 'bolt-lightning'],
	generate: ['fas', 'wand-magic-sparkles'],
	close: ['fas', 'xmark'],
};

/** Resolves a semantic app icon name to its Font Awesome tuple. */
export function resolveIcon(name: AppIconName): [string, string] {
	return ICON_MAP[name];
}
