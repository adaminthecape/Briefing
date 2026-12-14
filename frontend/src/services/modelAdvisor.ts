import type { HardwareProbeInput } from '@core/llm/local/advisor.js';
import { isAndroidPlatform } from '@/services/platform.js';

export {
	describeModel,
	evaluateDeviceCapabilities,
	recommendModelsForDevice,
	type DeviceCapabilities,
	type HardwareProbeInput,
	type HardwareTier,
	type ModelRecommendation,
	type ModelSuitability,
} from '@core/llm/local/advisor.js';

function isMobileViewport(): boolean {
	if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
		return false;
	}
	return window.matchMedia('(max-width: 767px)').matches;
}

/**
 * Probes browser hardware APIs (WebGPU adapter, coarse deviceMemory, CPU cores, mobile check).
 */
export async function probeBrowserHardware(): Promise<HardwareProbeInput> {
	const nav =
		typeof navigator !== 'undefined'
			? (navigator as Navigator & {
					deviceMemory?: number;
					gpu?: {
						requestAdapter?: () => Promise<{
							info?: { description?: string; device?: string; architecture?: string };
							limits?: { maxBufferSize?: number };
						} | null>;
					};
				})
			: undefined;

	const deviceMemoryGb =
		typeof nav?.deviceMemory === 'number' && Number.isFinite(nav.deviceMemory)
			? nav.deviceMemory
			: null;
	const cpuCores =
		typeof nav?.hardwareConcurrency === 'number' && Number.isFinite(nav.hardwareConcurrency)
			? nav.hardwareConcurrency
			: null;
	const isMobile = isAndroidPlatform() || isMobileViewport();

	let webGpuSupported = false;
	let gpuName: string | null = null;
	let maxBufferMb: number | null = null;

	if (nav?.gpu && typeof nav.gpu.requestAdapter === 'function') {
		try {
			const adapter = await nav.gpu.requestAdapter();
			if (adapter) {
				webGpuSupported = true;
				const rawName =
					adapter.info?.description ||
					adapter.info?.device ||
					adapter.info?.architecture ||
					null;
				gpuName = rawName && rawName.trim() ? rawName.trim() : null;
				const maxBuffer = adapter.limits?.maxBufferSize;
				if (typeof maxBuffer === 'number' && Number.isFinite(maxBuffer) && maxBuffer > 0) {
					maxBufferMb = Math.round(maxBuffer / (1024 * 1024));
				}
			}
		} catch {
			webGpuSupported = false;
		}
	}

	return {
		webGpuSupported,
		gpuName,
		maxBufferMb,
		deviceMemoryGb,
		cpuCores,
		isMobile,
	};
}
