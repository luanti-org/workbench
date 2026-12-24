export interface Vec3 {
	x: number;
	y: number;
	z: number;
}

export interface Biome {
	name: string;
	heat: number;
	humidity: number;
	/** min_pos / max_pos (y_min / y_max) in the biome definition */
	min: Vec3;
	max: Vec3;
	/** Index into PALETTE; display only */
	color: number;
}

/** The world's edges, and the biome bounds Luanti assumes when none are given */
export const WORLD_MIN = -31000;
export const WORLD_MAX = 31000;

/** Heat and humidity LiBPoV can draw; Luanti itself takes more */
export const VALUE_LIMIT = 1e6;

/** Cell colors. Exports store an index into this list (and Amidst exports the color itself) */
export const PALETTE = [
	'#64988e',
	'#3d7085',
	'#345644',
	'#6b7f5c',
	'#868750',
	'#a7822c',
	'#a06e38',
	'#ad5f52',
	'#692f11',
	'#89542f',
	'#796e63',
	'#a17d5e',
	'#5a3f20',
	'#836299',
] as const;

export const FALLBACK_NAME = '(no name)';

export const displayName = (b: Biome) => b.name || FALLBACK_NAME;

export const isPaletteIndex = (n: unknown): n is number =>
	typeof n === 'number' && Number.isInteger(n) && n >= 0 && n < PALETTE.length;

export function makeBiome(
	name: string,
	heat: number,
	humidity: number,
	color: number,
): Biome {
	return {
		name,
		heat,
		humidity,
		min: { x: WORLD_MIN, y: WORLD_MIN, z: WORLD_MIN },
		max: { x: WORLD_MAX, y: WORLD_MAX, z: WORLD_MAX },
		color: color % PALETTE.length,
	};
}

export const defaultBiomes = (): Biome[] => [makeBiome('default', 50, 50, 0)];

export const contains = (b: Biome, p: Vec3) =>
	p.x >= b.min.x &&
	p.x <= b.max.x &&
	p.y >= b.min.y &&
	p.y <= b.max.y &&
	p.z >= b.min.z &&
	p.z <= b.max.z;

export function biomesAt(biomes: readonly Biome[], p: Vec3): number[] {
	const out: number[] = [];
	for (let i = 0; i < biomes.length; i++) {
		if (contains(biomes[i], p)) out.push(i);
	}
	return out;
}

export function nearestBiome(
	biomes: readonly Biome[],
	candidates: readonly number[],
	heat: number,
	humidity: number,
): number {
	let best = -1;
	let bestDist = Number.POSITIVE_INFINITY;
	for (const i of candidates) {
		const b = biomes[i];
		const d = (heat - b.heat) ** 2 + (humidity - b.humidity) ** 2;
		if (d < bestDist) {
			best = i;
			bestDist = d;
		}
	}
	return best;
}

export function nextBiomeName(biomes: readonly Biome[]): string {
	const taken = new Set(biomes.map((b) => b.name));
	let n = biomes.length;
	while (taken.has(`biome_${n}`)) n++;
	return `biome_${n}`;
}

export function nearestPaletteIndex(r: number, g: number, b: number): number {
	let best = 0;
	let bestDist = Number.POSITIVE_INFINITY;
	PALETTE.forEach((hex, i) => {
		const [pr, pg, pb] = hexToRgb(hex);
		const d = (r - pr) ** 2 + (g - pg) ** 2 + (b - pb) ** 2;
		if (d < bestDist) {
			best = i;
			bestDist = d;
		}
	});
	return best;
}

export function hexToRgb(hex: string): [number, number, number] {
	const n = Number.parseInt(hex.slice(1, 7), 16);
	return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
