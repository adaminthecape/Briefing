import type { ZodError } from 'zod';
import { FileSystemOperation, FileSystemPath } from '../../types.js';

/** `invalid`: bad input. `not_found` and `conflict`: the target is missing or in the way. `failed`: anything else. */
export type ErrorKind = 'invalid' | 'not_found' | 'conflict' | 'failed';

const EXIT_CODES: Record<ErrorKind, number> = { invalid: 2, not_found: 1, conflict: 1, failed: 1 };

export class AppError extends Error {
	readonly kind: ErrorKind;
	readonly exitCode: number;

	constructor(message: string, kind: ErrorKind = 'failed') {
		super(message);
		this.name = 'AppError';
		this.kind = kind;
		this.exitCode = EXIT_CODES[kind];
	}
}

/** Backward-compatible alias for `AppError` used by pipeline-specific modules. */
export const PipelineError = AppError;
export type PipelineError = AppError;

export function formatZodIssues(error: ZodError): string {
	return error.issues
		.map((issue) => `${issue.path.join('.') || '(root)'}: ${issue.message}`)
		.join('; ');
}

export function isAbortError(err: unknown): boolean {
	if (err instanceof Error && err.name === 'AbortError') {
		return true;
	}
	if (typeof err === 'object' && err !== null && 'name' in err && (err as { name?: unknown }).name === 'AbortError') {
		return true;
	}
	return false;
}

export function createAbortError(message = 'The operation was aborted.'): Error {
	const err = new Error(message);
	err.name = 'AbortError';
	return err;
}

export function errorCode(err: unknown): string | undefined {
	if (err instanceof Error && 'code' in err && typeof err.code === 'string') {
		return err.code;
	}
	return undefined;
}

export class FileSystemError extends Error {
	/** The file system operation that caused this error. */
	operation: FileSystemOperation;
	/** The file system path that caused this error. */
	path: FileSystemPath;

	constructor(message: string, operation: FileSystemOperation, path: FileSystemPath) {
		super(message);
		this.name = 'FileSystemError';
		this.operation = operation;
		this.path = path;
	}

	static isFileSystemError(error: unknown): error is FileSystemError {
		return error instanceof FileSystemError;
	}

	static from(error: unknown, operation: FileSystemOperation, path: FileSystemPath): FileSystemError {
		if (error instanceof FileSystemError) {
			return error;
		}
		return new FileSystemError(
			`Failure (op="${operation}") on path "${JSON.stringify(path)}": ` +
			(error instanceof Error ? error.message : String(error)),
			operation,
			path
		);
	}

	/** Returns a string representation of the error, including operation and path. */
	toString(): string {
		return `FileSystemError: ${this.message} (operation="${this.operation}", path="${JSON.stringify(this.path)}")`;
	}

	/** Returns a JSON representation of the error, including operation and path. */
	toJSON(): Record<string, unknown> {
		return {
			name: this.name,
			message: this.message,
			operation: this.operation,
			path: this.path
		};
	}

	/** Returns a concise string representation of the error, suitable for logging. */
	toLogString(): string {
		return `[${this.operation}] ${this.message} (path="${JSON.stringify(this.path)}")`;
	}
}
