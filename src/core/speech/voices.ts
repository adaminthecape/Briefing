/**
 * Kokoro voices offered in settings. `sid` is the speaker index in the Kokoro v1.0 model
 * (`models/kokoro/kokoro.onnx`). Pure data, so the config layer can import it without loading sherpa.
 */
const VOICE_SIDS = {
	af_bella: 2,
	af_heart: 3,
	af_sarah: 9,
	am_adam: 11,
	am_michael: 16,
	bf_emma: 21,
	bm_george: 26,
	bm_lewis: 27,
} as const;

export type VoiceName = keyof typeof VOICE_SIDS;

export const VOICE_NAMES = Object.keys(VOICE_SIDS) as VoiceName[];
export const DEFAULT_VOICE: VoiceName = 'af_heart';

export const VOICE_SPEEDS = [0.8, 0.9, 1, 1.1, 1.25, 1.5] as const;
export const DEFAULT_VOICE_SPEED = 1;
export const MIN_VOICE_SPEED = 0.5;
export const MAX_VOICE_SPEED = 2;

export function isVoiceName(value: string): value is VoiceName {
	return Object.hasOwn(VOICE_SIDS, value);
}

export function voiceSid(name: VoiceName): number {
	return VOICE_SIDS[name];
}
