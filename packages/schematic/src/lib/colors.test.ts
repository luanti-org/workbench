import { describe, expect, it } from 'vitest';
import type { ColorMap } from './colormapping';
import { colorFor, colorSource, isTransparent } from './colors';

const map: ColorMap = new Map([
	['default:stone', { hex: '#707070', alpha: 255 }],
	['mymod:mist', { hex: '#dddddd', alpha: 100 }],
]);

describe('colorFor', () => {
	it('guesses from the material', () => {
		expect(colorFor('default:stone')).toBe(colorFor('mcl_core:stone'));
		expect(colorFor('default:water_source')).toBe('#3b7dd8');
		expect(colorFor('default:sandstone')).not.toBe(colorFor('default:sand'));
		expect(colorFor('default:tree')).not.toBe(colorFor('default:wood'));
	});

	it('uses the color in dyed names, and the material otherwise', () => {
		expect(colorFor('wool:red')).toBe('#c0392b');
		expect(colorFor('mcl_wool:light_blue')).toBe('#74c0fc');
		expect(colorFor('default:goldblock')).toBe('#f2c94c');
	});

	it('gives unknown names a stable color', () => {
		const c = colorFor('mymod:thingamajig');
		expect(c).toMatch(/^#[0-9a-f]{6}$/);
		expect(colorFor('mymod:thingamajig')).toBe(c);
		expect(colorFor('mymod:whatsit')).not.toBe(c);
	});
});

describe('isTransparent', () => {
	it('lets you see through glass, liquids and air', () => {
		for (const n of ['default:glass', 'default:water_flowing', 'air']) {
			expect(isTransparent(n), n).toBe(true);
		}
		for (const n of ['default:stone', 'default:leaves']) {
			expect(isTransparent(n), n).toBe(false);
		}
	});
});

describe('with colormapping data', () => {
	it('uses the mapped color, and guesses names it lacks', () => {
		expect(colorFor('default:stone', map)).toBe('#707070');
		expect(colorSource('default:stone', map)).toBe('mapped');
		expect(colorFor('default:water_source', map)).toBe('#3b7dd8');
		expect(colorSource('default:water_source', map)).toBe('guessed');
		expect(colorSource('default:stone')).toBe('guessed');
	});

	it('keeps air and ignore as they are', () => {
		const withAir: ColorMap = new Map([
			['air', { hex: '#000000', alpha: 255 }],
		]);
		expect(colorFor('air', withAir)).toBe('#e0f0ff');
		expect(colorSource('air', withAir)).toBe('guessed');
	});

	it('draws nodes the data gives transparency see-through', () => {
		expect(isTransparent('mymod:mist', map)).toBe(true);
		expect(isTransparent('default:stone', map)).toBe(false);
		expect(isTransparent('default:glass', map)).toBe(true);
	});
});
