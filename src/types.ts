export type FileSystemOperation =
	| 'file-read'
	| 'file-write'
	| 'file-update'
	| 'file-delete'
	| 'dir-create'
	| 'dir-open'
	| 'dir-delete'
	| 'dir-list'
	| 'dir-nearest';

export type KnownFileType = 'directory' | 'log' | 'json' | 'markdown';

export interface FileSystemPath {
	scope: 'app-settings' | 'app';
	type: KnownFileType;
	name?: string;
}
