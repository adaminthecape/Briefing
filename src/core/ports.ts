/**
 * Ports that core code uses to reach storage, settings, credentials, and folders. Core modules
 * depend only on these interfaces. Implementations live in src/node and can be swapped for
 * another platform, such as Android or a database.
 */

export interface DirEntry {
	name: string;
	isFile: boolean;
	isDirectory: boolean;
}

// Hierarchy:
// - (constructed on boot) FileSystemInterface
// - (injected into) -> DataAccessApi
// - (injected into) -> DataAccessLayer
// - (injected into) -> WorkspaceFileApi
// - (injected into) -> AppDataManager
// - (injected into) -> App
// - (used by) -> any callers (UI, TUI, etc)

/**
 * A file store rooted at one workspace folder. Files are addressed by POSIX-style keys relative
 * to that root, such as `categories/work/data.json`. The root itself is the empty key.
 */
export interface FileSystemInterface {
	/** Throws if the file does not exist. */
	readText(key: string): Promise<string>;
	/** Returns null if the file does not exist. */
	readTextIfExists(key: string): Promise<string | null>;
	/** Replaces the file's content, creating it if needed. */
	writeText(key: string, content: string): Promise<void>;
	/** Creates a new file. Returns false, leaving any existing file untouched. */
	createTextIfMissing(key: string, content: string): Promise<boolean>;
	appendText(key: string, content: string): Promise<void>;
	/** A missing folder lists as empty. */
	listDirectory(key: string): Promise<DirEntry[]>;
	ensureDirectory(key: string): Promise<void>;
	/** Creates one folder. Returns false if it already exists. */
	createDirectoryIfMissing(key: string): Promise<boolean>;
	fileExists(key: string): Promise<boolean>;
	/**
	 * Renames a file, replacing any file at the destination in one step. Callers check for an
	 * existing destination first when they must not overwrite.
	 */
	moveFile(fromKey: string, toKey: string): Promise<void>;
	/** Deletes a file or folder tree. A missing path is not an error. */
	removePath(key: string): Promise<void>;
}

/** Reads and writes the app-level settings document as JSON. The adapter owns the text format. */
export interface SettingsStore {
	/** Returns the saved settings, or null if nothing has been saved yet. */
	read<T = unknown>(): Promise<T | null>;
	write<T = unknown>(value: T): Promise<void>;
}

/** Looks up and optionally manages named values such as API keys. Secrets are referenced by name in settings. */
export interface CredentialStore {
	lookup(name: string): Promise<string | undefined>;
	has?(name: string): Promise<boolean>;
	set?(name: string, value: string): Promise<void>;
	delete?(name: string): Promise<void>;
}

export interface FolderLocation {
	/** The folder that exists, or the nearest existing ancestor of the requested path. */
	path: string;
	exists: boolean;
	isDirectory: boolean;
}

/** Answers questions about host folders that a workspace path may point at. */
export interface FolderInspector {
	nearestExisting(path: string): Promise<FolderLocation>;
	/** True if a probe file can be created and removed in the folder. */
	isWritable(folder: string): Promise<boolean>;
}

export interface SttModelInfo {
	/** Model identifier (e.g. filename or model key such as `"ggml-tiny.en.bin"`). */
	id: string;
	/** Human-readable display name. */
	name: string;
	/** File size in bytes, if known. */
	sizeBytes?: number;
}

export interface SttTranscribeOptions {
	/** Override the configured STT model for this call. */
	model?: string;
	/** Optional BCP-47 / Whisper language code (e.g. `"en"`, `"auto"`). */
	language?: string;
}

/** Platform-provided speech-to-text engine (e.g. whisper-rs in Tauri, sherpa-onnx in Node). */
export interface SttClient {
	/** Transcribes 16 kHz mono float32 PCM samples into text. */
	transcribe(samples: Float32Array, options?: SttTranscribeOptions): Promise<string>;
	/** Lists available STT models on the host. */
	listModels(): Promise<SttModelInfo[]>;
}

export type NotificationPlatform = 'browser' | 'windows' | 'android' | 'desktop';

export interface ScheduledReminderPayload {
	id: string;
	title?: string;
	text: string;
	dueAt: string;
	status: string;
	snoozedUntil: string | null;
	tag?: string;
}

export interface NotificationSettingsState {
	enabled: boolean;
	fireWhenClosed: boolean;
}

/**
 * Host-agnostic notification & reminder-scheduling port implemented per platform
 * (e.g. Web Notification API in browser, Tauri Rust backend on Windows/Android).
 */
export interface NativeSttSession {
	stop: () => Promise<string>;
	cancel: () => void;
}

/**
 * Host-agnostic streaming native STT port (e.g. Android SpeechRecognizer via Tauri,
 * or unsupported/Web Speech API in browser).
 */
export interface NativeSttAdapter {
	startSession(): Promise<NativeSttSession>;
}

export interface NotificationMessage {
	title: string;
	body: string;
	tag?: string;
}

export interface NotificationPlatformAdapter {
	readonly platform: NotificationPlatform;
	applySettings(settings: NotificationSettingsState): Promise<void>;
	notify?(message: NotificationMessage): Promise<void>;
	syncReminders(reminders: ScheduledReminderPayload[]): Promise<void>;
	subscribe(onFired: (reminder: ScheduledReminderPayload) => void): Promise<() => void>;
	dispose(): void;
}

export interface FetchedPage {
	html: string;
	finalUrl: string;
	contentType?: string;
}

/**
 * Host-agnostic web page fetcher for reader/briefing extraction.
 * Browser adapters call a stateless CORS proxy; Tauri/Node adapters fetch directly.
 */
export interface ArticleExtractor {
	fetchPage(url: string, signal?: AbortSignal): Promise<FetchedPage>;
}
