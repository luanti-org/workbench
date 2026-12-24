import { describe, expect, it } from 'vitest';
import { V6_DEFAULTS, type V6Settings, v6BiomeAt, v6Regions } from './v6';

const settings: V6Settings[] = [
	V6_DEFAULTS,
	{ snowbiomes: false, jungles: true, freqDesert: 0.45 },
	{ snowbiomes: false, jungles: false, freqDesert: 0.2 },
];

describe('v6BiomeAt', () => {
	it('splits five ways with snowbiomes', () => {
		expect(v6BiomeAt(V6_DEFAULTS, -1, 0.9)).toBe('taiga');
		expect(v6BiomeAt(V6_DEFAULTS, -1, 0.1)).toBe('tundra');
		expect(v6BiomeAt(V6_DEFAULTS, 0, 0.5)).toBe('normal');
		expect(v6BiomeAt(V6_DEFAULTS, 1, 0.9)).toBe('jungle');
		expect(v6BiomeAt(V6_DEFAULTS, 1, 0.1)).toBe('desert');
	});

	it('puts deserts before jungles without snowbiomes', () => {
		const s = settings[1];
		expect(v6BiomeAt(s, 1, 0.9)).toBe('desert');
		expect(v6BiomeAt(s, 0, 0.9)).toBe('jungle');
		expect(v6BiomeAt(s, 0, 0.5)).toBe('normal');
	});

	it('has no jungles when they are off', () => {
		expect(v6BiomeAt(settings[2], 0, 0.9)).toBe('normal');
		expect(v6BiomeAt(settings[2], 0.3, 0.9)).toBe('desert');
	});
});

describe('v6Regions', () => {
	it('agrees with v6BiomeAt everywhere', () => {
		for (const s of settings) {
			const regions = v6Regions(s);
			for (let heat = -2; heat <= 2; heat += 0.05) {
				for (let hum = 0; hum <= 1; hum += 0.05) {
					const inside = regions.filter(
						(r) =>
							heat > r.heat[0] &&
							heat < r.heat[1] &&
							hum > r.humidity[0] &&
							hum < r.humidity[1],
					);
					// on a border, no region holds the point strictly
					if (inside.length === 0) continue;
					expect(inside).toHaveLength(1);
					expect(inside[0].biome).toBe(v6BiomeAt(s, heat, hum));
				}
			}
		}
	});
});
