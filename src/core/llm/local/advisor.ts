import { CLOUD_DEMO_MODEL_PRESETS } from '../cloud-demo.js';
import { LOCAL_MODEL_PRESETS } from './client.js';

export type HardwareTier = 'basic' | 'standard' | 'high';
export type ModelSuitability = 'recommended' | 'compatible' | 'heavy';

export interface HardwareProbeInput {
	webGpuSupported: boolean;
	gpuName: string | null;
	maxBufferMb: number | null;
	deviceMemoryGb: number | null;
	cpuCores: number | null;
	isMobile: boolean;
}

export interface DeviceCapabilities extends HardwareProbeInput {
	tier: HardwareTier;
	tierTitle: string;
	tierDescription: string;
}

export interface ModelRecommendation {
	id: string;
	name: string;
	sizeGb: number | null;
	sizeLabel: string;
	summary: string;
	suitability: ModelSuitability;
	reason: string;
}

interface PresetMetadata {
	name: string;
	sizeGb: number;
	summary: string;
}

const PRESET_METADATA: Record<string, PresetMetadata> = {
	'HuggingFaceTB/SmolLM2-135M-Instruct': {
		name: 'SmolLM2 135M Instruct',
		sizeGb: 0.1,
		summary: 'Fastest & lightest option—ideal for phones, tablets, or older laptops.',
	},
	'onnx-community/Qwen2.5-0.5B-Instruct': {
		name: 'Qwen2.5 0.5B Instruct',
		sizeGb: 0.5,
		summary: 'Compact everyday model with quick responses and solid instruction following.',
	},
	'onnx-community/Qwen3.5-0.8B-ONNX': {
		name: 'Qwen3.5 0.8B',
		sizeGb: 0.5,
		summary: 'Balanced speed and quality for most modern laptops and desktops.',
	},
	'onnx-community/Qwen3-0.6B-ONNX': {
		name: 'Qwen3 0.6B',
		sizeGb: 0.6,
		summary: 'Strong reasoning for its size while staying lightweight.',
	},
	'onnx-community/Qwen2.5-1.5B-Instruct': {
		name: 'Qwen2.5 1.5B Instruct',
		sizeGb: 1.2,
		summary: 'Highest local quality; best on desktops with 8 GB+ memory and WebGPU.',
	},
};

/** Classifies raw hardware probe signals into a friendly capability tier. */
export function evaluateDeviceCapabilities(probe: HardwareProbeInput): DeviceCapabilities {
	const lowMemory = probe.deviceMemoryGb !== null && probe.deviceMemoryGb <= 2;
	const lowGpuBuffer = probe.maxBufferMb !== null && probe.maxBufferMb < 256;
	const constrainedMobile =
		probe.isMobile && (probe.deviceMemoryGb === null || probe.deviceMemoryGb <= 4);

	let tier: HardwareTier;
	if (!probe.webGpuSupported || lowMemory || lowGpuBuffer || constrainedMobile) {
		tier = 'basic';
	} else if (
		probe.webGpuSupported &&
		!probe.isMobile &&
		probe.deviceMemoryGb !== null &&
		probe.deviceMemoryGb >= 8 &&
		(probe.maxBufferMb === null || probe.maxBufferMb >= 1024)
	) {
		tier = 'high';
	} else {
		tier = 'standard';
	}

	const tierCopy: Record<HardwareTier, { title: string; description: string }> = {
		basic: {
			title: 'Lightweight Mode Recommended',
			description: !probe.webGpuSupported
				? 'WebGPU acceleration was not detected, so smaller models (~0.1–0.5 GB) will run much more reliably.'
				: 'This device has limited memory for browser AI, so smaller models (~0.1–0.5 GB) are recommended.',
		},
		standard: {
			title: 'Balanced Device',
			description:
				'WebGPU is available. Mid-sized models (~0.5–0.6 GB) offer a great balance of speed and answer quality.',
		},
		high: {
			title: 'High-Capability Desktop',
			description:
				'WebGPU and 8 GB+ system memory detected. All built-in browser models—including larger 1.2 GB models—are a good fit.',
		},
	};

	return {
		...probe,
		tier,
		tierTitle: tierCopy[tier].title,
		tierDescription: tierCopy[tier].description,
	};
}

/** Returns friendly metadata for a model ID (preset or custom). */
export function describeModel(modelId: string): {
	name: string;
	sizeGb: number | null;
	sizeLabel: string;
	summary: string;
} {
	const preset = PRESET_METADATA[modelId];
	if (preset) {
		return {
			name: preset.name,
			sizeGb: preset.sizeGb,
			sizeLabel: `~${preset.sizeGb} GB`,
			summary: preset.summary,
		};
	}
	const cloudPreset = CLOUD_DEMO_MODEL_PRESETS.find((item) => item.id === modelId);
	if (cloudPreset) {
		return {
			name: cloudPreset.label,
			sizeGb: null,
			sizeLabel: 'Cloud hosted (0 MB)',
			summary: cloudPreset.summary,
		};
	}
	return {
		name: modelId || 'None selected',
		sizeGb: null,
		sizeLabel: 'Custom model',
		summary: 'Custom or provider-hosted model.',
	};
}

/** Ranks and annotates all built-in browser presets for the detected hardware tier. */
export function recommendModelsForDevice(
	capabilities: DeviceCapabilities,
): ModelRecommendation[] {
	return LOCAL_MODEL_PRESETS.map((preset) => {
		const meta = describeModel(preset.id);
		const sizeGb = meta.sizeGb ?? 0.5;
		let suitability: ModelSuitability;
		let reason: string;

		if (capabilities.tier === 'basic') {
			if (sizeGb <= 0.15) {
				suitability = 'recommended';
				reason = 'Best fit for your device—fast startup and minimal memory use.';
			} else if (sizeGb <= 0.6) {
				suitability = 'compatible';
				reason = 'Works on this device, though responses may take a bit longer.';
			} else {
				suitability = 'heavy';
				reason = 'May be very slow or run out of memory on this device.';
			}
		} else if (capabilities.tier === 'standard') {
			if (sizeGb >= 0.4 && sizeGb <= 0.65) {
				suitability = 'recommended';
				reason = 'Great balance of speed and quality for your hardware.';
			} else if (sizeGb < 0.4) {
				suitability = 'compatible';
				reason = 'Very fast, with simpler answers than 0.5B–0.6B models.';
			} else {
				suitability = 'heavy';
				reason = 'Larger 1.2 GB download; may feel slow if memory is tight.';
			}
		} else {
			if (sizeGb >= 0.5) {
				suitability = 'recommended';
				reason =
					sizeGb >= 1.0
						? 'Recommended for highest local quality on your hardware.'
						: 'Fast and accurate on your hardware.';
			} else {
				suitability = 'compatible';
				reason = 'Ultra-fast option if you want instant responses.';
			}
		}

		return {
			id: preset.id,
			name: meta.name,
			sizeGb: meta.sizeGb,
			sizeLabel: meta.sizeLabel,
			summary: meta.summary,
			suitability,
			reason,
		};
	});
}
