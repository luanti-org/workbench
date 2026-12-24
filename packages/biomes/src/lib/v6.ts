export type V6Biome = 'normal' | 'desert' | 'jungle' | 'taiga' | 'tundra';

export interface V6Settings {
	snowbiomes: boolean;
	jungles: boolean;
	freqDesert: number;
}

export const V6_DEFAULTS: V6Settings = {
	snowbiomes: true,
	jungles: true,
	freqDesert: 0.45,
};

export const FREQ_HOT = 0.4;
export const FREQ_SNOW = -0.4;
export const FREQ_TAIGA = 0.5;
export const FREQ_JUNGLE = 0.5;
export const FREQ_JUNGLE_NO_SNOW = 0.75;

export const V6_BIOMES: { id: V6Biome; label: string; color: string }[] = [
	{ id: 'normal', label: 'Normal', color: '#6b7f5c' },
	{ id: 'desert', label: 'Desert', color: '#a7822c' },
	{ id: 'jungle', label: 'Jungle', color: '#345644' },
	{ id: 'taiga', label: 'Taiga', color: '#548583' },
	{ id: 'tundra', label: 'Tundra', color: '#6371b4' },
];

export const v6Info = (id: V6Biome) =>
	V6_BIOMES.find((b) => b.id === id) ?? V6_BIOMES[0];

export function v6BiomeAt(
	s: V6Settings,
	heat: number,
	humidity: number,
): V6Biome {
	if (s.snowbiomes) {
		if (heat > FREQ_HOT) return humidity > FREQ_JUNGLE ? 'jungle' : 'desert';
		if (heat < FREQ_SNOW) return humidity > FREQ_TAIGA ? 'taiga' : 'tundra';
		return 'normal';
	}
	if (heat > s.freqDesert) return 'desert';
	if (s.jungles && humidity > FREQ_JUNGLE_NO_SNOW) return 'jungle';
	return 'normal';
}

export interface V6Region {
	biome: V6Biome;
	heat: [number, number];
	humidity: [number, number];
}

const INF = Number.POSITIVE_INFINITY;

export function v6Regions(s: V6Settings): V6Region[] {
	if (s.snowbiomes) {
		return [
			{
				biome: 'tundra',
				heat: [-INF, FREQ_SNOW],
				humidity: [-INF, FREQ_TAIGA],
			},
			{ biome: 'taiga', heat: [-INF, FREQ_SNOW], humidity: [FREQ_TAIGA, INF] },
			{ biome: 'normal', heat: [FREQ_SNOW, FREQ_HOT], humidity: [-INF, INF] },
			{ biome: 'desert', heat: [FREQ_HOT, INF], humidity: [-INF, FREQ_JUNGLE] },
			{ biome: 'jungle', heat: [FREQ_HOT, INF], humidity: [FREQ_JUNGLE, INF] },
		];
	}
	const fd = s.freqDesert;
	const regions: V6Region[] = [
		{ biome: 'desert', heat: [fd, INF], humidity: [-INF, INF] },
	];
	if (s.jungles) {
		regions.push(
			{
				biome: 'normal',
				heat: [-INF, fd],
				humidity: [-INF, FREQ_JUNGLE_NO_SNOW],
			},
			{
				biome: 'jungle',
				heat: [-INF, fd],
				humidity: [FREQ_JUNGLE_NO_SNOW, INF],
			},
		);
	} else {
		regions.push({ biome: 'normal', heat: [-INF, fd], humidity: [-INF, INF] });
	}
	return regions;
}
