import { describe, expect, it } from 'vitest';
import {
	describeModel,
	evaluateDeviceCapabilities,
	recommendModelsForDevice,
} from '../src/core/llm/local/advisor.js';

describe('modelAdvisor', () => {
	it('recommends lightweight models and marks 1.2 GB models heavy when WebGPU is unavailable', () => {
		const caps = evaluateDeviceCapabilities({
			webGpuSupported: false,
			gpuName: null,
			maxBufferMb: null,
			deviceMemoryGb: 4,
			cpuCores: 4,
			isMobile: false,
		});

		expect(caps.tier).toBe('basic');

		const recs = recommendModelsForDevice(caps);
		const smol = recs.find((r) => r.id === 'HuggingFaceTB/SmolLM2-135M-Instruct');
		const large = recs.find((r) => r.id === 'onnx-community/Qwen2.5-1.5B-Instruct');

		expect(smol?.suitability).toBe('recommended');
		expect(large?.suitability).toBe('heavy');
	});

	it('recommends mid-size models on standard WebGPU devices', () => {
		const caps = evaluateDeviceCapabilities({
			webGpuSupported: true,
			gpuName: 'Integrated GPU',
			maxBufferMb: 1024,
			deviceMemoryGb: 4,
			cpuCores: 8,
			isMobile: false,
		});

		expect(caps.tier).toBe('standard');

		const recs = recommendModelsForDevice(caps);
		const qwen06 = recs.find((r) => r.id === 'onnx-community/Qwen3-0.6B-ONNX');
		const large = recs.find((r) => r.id === 'onnx-community/Qwen2.5-1.5B-Instruct');

		expect(qwen06?.suitability).toBe('recommended');
		expect(large?.suitability).toBe('heavy');
	});

	it('recommends larger models on high-capability WebGPU desktops', () => {
		const caps = evaluateDeviceCapabilities({
			webGpuSupported: true,
			gpuName: 'Desktop GPU',
			maxBufferMb: 2048,
			deviceMemoryGb: 8,
			cpuCores: 12,
			isMobile: false,
		});

		expect(caps.tier).toBe('high');

		const recs = recommendModelsForDevice(caps);
		const large = recs.find((r) => r.id === 'onnx-community/Qwen2.5-1.5B-Instruct');
		expect(large?.suitability).toBe('recommended');
	});

	it('describes known presets and unknown custom models cleanly', () => {
		const known = describeModel('HuggingFaceTB/SmolLM2-135M-Instruct');
		expect(known.name).toBe('SmolLM2 135M Instruct');
		expect(known.sizeLabel).toBe('~0.1 GB');

		const custom = describeModel('my-custom-model');
		expect(custom.name).toBe('my-custom-model');
		expect(custom.sizeGb).toBeNull();
	});
});
