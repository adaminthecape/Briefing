/**
 * Where the on-device model is in its load. `progress` is the 0–100 percentage of the file being
 * downloaded, or null once the files are in and the model is being prepared.
 */
export type ModelLoadStatus =
	| { state: 'idle' }
	| { state: 'loading'; modelId: string; file: string | null; progress: number | null }
	| { state: 'ready'; modelId: string }
	| { state: 'error'; modelId: string; message: string };

export type ModelLoadListener = (status: ModelLoadStatus) => void;

/** Holds the latest model load status and tells subscribers about every change. */
export class ModelLoadTracker {
	private status: ModelLoadStatus = { state: 'idle' };
	private readonly listeners = new Set<ModelLoadListener>();

	/** Calls `listener` with the current status straight away, then on every update. */
	subscribe(listener: ModelLoadListener): () => void {
		this.listeners.add(listener);
		listener(this.status);
		return () => {
			this.listeners.delete(listener);
		};
	}

	update(status: ModelLoadStatus): void {
		this.status = status;
		for (const listener of this.listeners) listener(status);
	}
}
