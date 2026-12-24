export type BiomeMode = 'points' | 'v6';

export interface NoiseParams {
	offset: number;
	scale: number;
	octaves: number;
	persistence: number;
	absvalue: boolean;
}

export interface ClimateNoise {
	heat: NoiseParams;
	humidity: NoiseParams;
}

export interface Range {
	min: number;
	max: number;
}

const np = (offset: number, scale: number): NoiseParams => ({
	offset,
	scale,
	octaves: 3,
	persistence: 0.5,
	absvalue: false,
});

export const DEFAULT_NOISE: Record<BiomeMode, ClimateNoise> = {
	points: { heat: np(50, 50), humidity: np(50, 50) },
	v6: { heat: np(0, 1), humidity: np(0.5, 0.5) },
};

/** The setting each noise is read from, per mode */
export const NOISE_SETTING: Record<
	BiomeMode,
	{ heat: string; humidity: string }
> = {
	points: { heat: 'mg_biome_np_heat', humidity: 'mg_biome_np_humidity' },
	v6: { heat: 'mgv6_np_biome', humidity: 'mgv6_np_humidity' },
};

export const cloneNoise = (n: ClimateNoise): ClimateNoise => ({
	heat: { ...n.heat },
	humidity: { ...n.humidity },
});

export function noiseRange(n: NoiseParams): Range {
	let lo = 0;
	let hi = 0;
	for (let o = 0; o < n.octaves; o++) {
		const a = n.persistence ** o;
		const b = n.absvalue ? 0 : -a;
		lo += Math.min(a, b);
		hi += Math.max(a, b);
	}
	const x = n.offset + n.scale * lo;
	const y = n.offset + n.scale * hi;
	return { min: Math.min(x, y), max: Math.max(x, y) };
}

export function climateRanges(
	mode: BiomeMode,
	noise: ClimateNoise,
): { heat: Range; humidity: Range } {
	const heat = noiseRange(noise.heat);
	const humidity = noiseRange(noise.humidity);
	if (mode === 'v6') {
		humidity.min = Math.max(0, humidity.min);
		humidity.max = Math.min(1, humidity.max);
	}
	return { heat, humidity };
}
