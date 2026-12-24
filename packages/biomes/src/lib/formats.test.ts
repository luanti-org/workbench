import { describe, expect, it } from 'vitest';
import { makeBiome, PALETTE } from './biomes';
import {
	importBiomes,
	luaString,
	toAmidst,
	toLibpovJson,
	toLua,
} from './formats';

const plain = makeBiome('grassland', 50, 35, 3);
const deep = makeBiome('under"ground\\', 20, 80, 0);
deep.max.y = -100;
const island = makeBiome('island', 90, 90, 5);
island.min.x = -500;
island.max.z = 500;

describe('toLua', () => {
	it('writes register_biome calls, with bounds only when needed', () => {
		const lua = toLua([plain, deep, island]);
		expect(lua).toContain(
			'core.register_biome({\n\tname = "grassland",\n\theat_point = 50,\n\thumidity_point = 35,\n})',
		);
		expect(lua).toContain('\ty_min = -31000,\n\ty_max = -100,');
		expect(lua).toContain('\tmin_pos = {x = -500, y = -31000, z = -31000},');
		expect(lua).toContain('\tmax_pos = {x = 31000, y = 31000, z = 500},');
		expect(lua.match(/y_min/g)).toHaveLength(1);
	});

	it('escapes names', () => {
		expect(luaString('under"ground\\\n')).toBe('"under\\"ground\\\\\\n"');
	});

	it('is empty with no biomes', () => {
		expect(toLua([])).toBe('');
	});
});

describe('LiBPoV JSON', () => {
	it('round-trips', () => {
		const text = toLibpovJson([plain, deep, island]);
		const result = importBiomes(text);
		expect(result).toEqual({
			ok: true,
			format: 'libpov',
			biomes: [plain, deep, island],
		});
	});

	it('uses Lua field names', () => {
		const [entry] = JSON.parse(toLibpovJson([plain]));
		expect(Object.keys(entry)).toEqual([
			'name',
			'heat_point',
			'humidity_point',
			'x_min',
			'x_max',
			'y_min',
			'y_max',
			'z_min',
			'z_max',
			'color_index',
		]);
	});

	it('fills in bounds and colors that are missing or out of range', () => {
		const result = importBiomes(
			JSON.stringify([
				{ name: 'a', heat_point: 1, humidity_point: 2, color_index: 0 },
				{
					name: 'b',
					heat_point: 1,
					humidity_point: 2,
					y_max: 10,
					color_index: 99,
				},
			]),
		);
		if (!result.ok) throw new Error(result.error);
		expect(result.biomes[0].color).toBe(0);
		expect(result.biomes[0].min).toEqual({ x: -31000, y: -31000, z: -31000 });
		expect(result.biomes[1].color).toBe(1);
		expect(result.biomes[1].max.y).toBe(10);
	});
});

describe('Amidst for Minetest profiles', () => {
	it('round-trips what they can hold', () => {
		const text = toAmidst([plain, deep, island]);
		const data = JSON.parse(text);
		expect(data.name).toBe('LiBPoV Export');
		expect(data.biomeList[0].color).toEqual({ r: 0x6b, g: 0x7f, b: 0x5c });
		expect(data.biomeList[0]).not.toHaveProperty('x_min');

		const result = importBiomes(text);
		if (!result.ok) throw new Error(result.error);
		expect(result.format).toBe('amidst');
		expect(result.biomes[0]).toEqual(plain);
		expect(result.biomes[1]).toEqual(deep);
		// no X/Z bounds in the format
		expect(result.biomes[2].min.x).toBe(-31000);
		expect(result.biomes[2].color).toBe(5);
	});

	it('maps other colors to the closest palette entry', () => {
		const result = importBiomes(
			JSON.stringify({
				name: 'x',
				biomeList: [
					{
						name: 'a',
						heat_point: 0,
						humidity_point: 0,
						color: { r: 130, g: 100, b: 150 },
					},
				],
			}),
		);
		if (!result.ok) throw new Error(result.error);
		expect(PALETTE[result.biomes[0].color]).toBe('#836299');
	});
});

describe('importBiomes errors', () => {
	it.each([
		['{', /Not valid JSON/],
		['{"name": "x"}', /Expected LiBPoV JSON/],
		['[1]', /Biome #1 is not an object/],
		['[{"heat_point": 1, "humidity_point": 2}]', /"name" must be a string/],
		[
			'[{"name": "a", "heat_point": "1", "humidity_point": 2}]',
			/"heat_point" must be a number/,
		],
		[
			'[{"name": "a", "heat_point": 1, "humidity_point": 2, "z_max": "x"}]',
			/"z_max" must be a number/,
		],
	])('rejects %s', (text, message) => {
		const result = importBiomes(text);
		expect(result.ok).toBe(false);
		if (!result.ok) expect(result.error).toMatch(message);
	});
});
