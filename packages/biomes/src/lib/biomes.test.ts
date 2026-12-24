import { describe, expect, it } from 'vitest';
import {
	biomesAt,
	hexToRgb,
	makeBiome,
	nearestBiome,
	nearestPaletteIndex,
	nextBiomeName,
	PALETTE,
} from './biomes';

describe('biomesAt', () => {
	it('keeps the biomes whose bounds take in the position', () => {
		const low = makeBiome('low', 0, 0, 0);
		low.max.y = -1;
		const high = makeBiome('high', 0, 0, 1);
		high.min.y = 0;
		expect(biomesAt([low, high], { x: 0, y: -1, z: 0 })).toEqual([0]);
		expect(biomesAt([low, high], { x: 0, y: 0, z: 0 })).toEqual([1]);
	});
});

describe('nearestBiome', () => {
	const biomes = [
		makeBiome('a', 10, 10, 0),
		makeBiome('b', 90, 90, 1),
		makeBiome('c', 10, 10, 2),
	];

	it('picks the closest point', () => {
		expect(nearestBiome(biomes, [0, 1], 0, 0)).toBe(0);
		expect(nearestBiome(biomes, [0, 1], 70, 50)).toBe(1);
	});

	it('lets the first of two equal points win', () => {
		expect(nearestBiome(biomes, [0, 1, 2], 10, 10)).toBe(0);
		expect(nearestBiome(biomes, [2, 0], 10, 10)).toBe(2);
	});

	it('is -1 with no candidates', () => {
		expect(nearestBiome(biomes, [], 0, 0)).toBe(-1);
	});
});

describe('names and colors', () => {
	it('skips names already taken', () => {
		const biomes = [makeBiome('biome_2', 0, 0, 0), makeBiome('x', 0, 0, 0)];
		expect(nextBiomeName(biomes)).toBe('biome_3');
	});

	it('finds palette entries from their RGB', () => {
		PALETTE.forEach((hex, i) => {
			expect(nearestPaletteIndex(...hexToRgb(hex))).toBe(i);
		});
	});

	it('wraps the color index', () => {
		expect(makeBiome('x', 0, 0, PALETTE.length + 2).color).toBe(2);
	});
});
