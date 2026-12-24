import { decodeVersioned } from '@workbench/storage/format';
import { describe, expect, it } from 'vitest';
import { makeBiome } from './biomes';
import {
	BIOMES_SESSION_FORMAT,
	defaultSession,
	isDefaultSession,
} from './session';

const decode = (data: unknown) =>
	decodeVersioned(BIOMES_SESSION_FORMAT, data, BIOMES_SESSION_FORMAT.version);

describe('biomes session', () => {
	it('round-trips', () => {
		const s = defaultSession();
		s.mode = 'v6';
		s.biomes.push(makeBiome('b', 1, 2, 3));
		s.selected = 1;
		s.noise.points.heat.scale = 20;
		s.v6.snowbiomes = false;
		s.pos.y = -50;
		s.show.axes = true;
		expect(decode(JSON.parse(JSON.stringify(s)))).toEqual(s);
	});

	it('falls back to defaults field by field', () => {
		const s = decode({
			mode: 'nope',
			noise: { points: { heat: { scale: 'x' } } },
			show: 1,
		});
		const d = defaultSession();
		expect(s?.mode).toBe('points');
		expect(s?.noise.points.heat).toEqual(d.noise.points.heat);
		expect(s?.show).toEqual(d.show);
	});

	it('drops broken biomes, not the whole list', () => {
		const s = decode({
			biomes: [
				makeBiome('ok', 1, 2, 0),
				{ name: 'bad', heat: 'x' },
				{ ...makeBiome('c', 0, 0, 0), color: 50 },
			],
			selected: 5,
		});
		expect(s?.biomes.map((b) => b.name)).toEqual(['ok', 'c']);
		expect(s?.biomes[1].color).toBe(0);
		expect(s?.selected).toBe(0);
	});

	it('clamps octaves', () => {
		const s = decode({
			noise: {
				points: {
					heat: { ...defaultSession().noise.points.heat, octaves: 400.7 },
				},
			},
		});
		expect(s?.noise.points.heat.octaves).toBe(16);
	});

	it('knows a fresh session', () => {
		expect(isDefaultSession(defaultSession())).toBe(true);
		const s = defaultSession();
		s.show.grid = false;
		expect(isDefaultSession(s)).toBe(false);
	});
});
