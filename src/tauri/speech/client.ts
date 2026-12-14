import { invoke } from '@tauri-apps/api/core';
import type { SttClient, SttModelInfo, SttTranscribeOptions } from '../../core/ports.js';
import { PipelineError } from '../../core/utils/errors.js';

/**
 * Tauri STT client that delegates transcription and model discovery to Rust
 * (`whisper-rs`) over binary IPC.
 */
export class TauriSttClient implements SttClient {
	async transcribe(samples: Float32Array, options?: SttTranscribeOptions): Promise<string> {
		if (samples.length === 0) {
			return '';
		}
		const headers: Record<string, string> = {};
		if (options?.model) {
			headers['x-stt-model'] = options.model;
		}
		if (options?.language) {
			headers['x-stt-language'] = options.language;
		}
		const payload =
			samples.byteOffset === 0 && samples.byteLength === samples.buffer.byteLength
				? new Uint8Array(samples.buffer)
				: new Uint8Array(samples.buffer.slice(samples.byteOffset, samples.byteOffset + samples.byteLength));

		try {
			return await invoke<string>('stt_transcribe', payload, { headers });
		} catch (err) {
			const message = err instanceof Error ? err.message : String(err);
			throw new PipelineError(message);
		}
	}

	async listModels(): Promise<SttModelInfo[]> {
		try {
			return await invoke<SttModelInfo[]>('stt_list_models');
		} catch (err) {
			const message = err instanceof Error ? err.message : String(err);
			throw new PipelineError(message);
		}
	}
}
