import { describe, expect, it } from 'vitest';
import type { Schematic } from './mts';
import { computeView, countByName, raycast, type ViewOptions } from './scene';

/** An n×n×n cube of stone (name 1) in air (name 0), optionally with a glass (2) centre */
function cube(n: number, centre = 1): Schematic {
	const volume = n * n * n;
	const content = new Uint16Array(volume).fill(1);
	const mid = Math.floor(n / 2);
	content[(mid * n + mid) * n + mid] = centre;
	return {
		version: 4,
		size: { x: n, y: n, z: n },
		names: ['air', 'default:stone', 'default:glass'],
		content,
		param1: new Uint8Array(volume).fill(127),
		param2: new Uint8Array(volume),
		sliceProb: new Uint8Array(n).fill(127),
	};
}

const opts = (s: Schematic, more: Partial<ViewOptions> = {}): ViewOptions => ({
	shown: [false, true, true],
	transparent: [true, false, true],
	yMin: 0,
	yMax: s.size.y - 1,
	showNeverPlaced: false,
	...more,
});

describe('computeView', () => {
	it('draws only the outside of a solid cube', () => {
		const s = cube(3);
		const view = computeView(s, opts(s));
		expect(view.shownCount).toBe(27);
		expect(view.drawnCount).toBe(26);
		expect(view.drawn[1].length).toBe(26 * 3);
	});

	it('draws what a see-through node lets you see... once it is exposed', () => {
		const s = cube(3, 2);
		const view = computeView(s, opts(s));
		// glass in the middle is buried; stone around it is all on the outside anyway
		expect(view.drawn[2].length).toBe(0);
		expect(view.drawnCount).toBe(26);
	});

	it('exposes the top layer of a cut', () => {
		const s = cube(5);
		const view = computeView(s, opts(s, { yMax: 2 }));
		expect(view.shownCount).toBe(75);
		// 5×5×3 slab: all but the 3×3×1 core
		expect(view.drawnCount).toBe(75 - 9);
		const ys = new Set<number>();
		for (let i = 1; i < view.drawn[1].length; i += 3) ys.add(view.drawn[1][i]);
		expect([...ys].sort()).toEqual([0, 1, 2]);
	});

	it('exposes nodes next to a hidden name', () => {
		const s = cube(3, 2);
		const view = computeView(s, opts(s, { shown: [false, true, false] }));
		expect(view.shownCount).toBe(26);
		expect(view.drawnCount).toBe(26);
		expect(view.shown[13]).toBe(0);
	});

	it('draws a buried name once everything else counts as see-through', () => {
		const s = cube(3, 2);
		const view = computeView(s, opts(s, { transparent: [true, true, false] }));
		expect(view.drawn[2]).toEqual(new Int32Array([1, 1, 1]));
	});

	it('leaves out nodes Luanti never places unless asked', () => {
		const s = cube(2);
		s.param1[0] = 0x80; // forced, but 0% chance
		expect(computeView(s, opts(s)).shownCount).toBe(7);
		expect(computeView(s, opts(s, { showNeverPlaced: true })).shownCount).toBe(
			8,
		);
	});

	it('counts nodes by name', () => {
		expect([...countByName(cube(3, 2))]).toEqual([0, 26, 1]);
	});
});

describe('raycast', () => {
	const s = cube(4);
	const view = computeView(s, opts(s));

	it('hits the first node along the ray from outside', () => {
		expect(raycast(s.size, view.shown, [-5, 1.5, 2.5], [1, 0, 0])).toEqual({
			x: 0,
			y: 1,
			z: 2,
		});
		expect(raycast(s.size, view.shown, [2.5, 10, 0.5], [0, -1, 0])).toEqual({
			x: 2,
			y: 3,
			z: 0,
		});
	});

	it('misses when the ray passes by or points away', () => {
		expect(raycast(s.size, view.shown, [-5, 10, 2], [1, 0, 0])).toBeNull();
		expect(raycast(s.size, view.shown, [-5, 1, 2], [-1, 0, 0])).toBeNull();
	});

	it('passes through hidden nodes', () => {
		const cut = computeView(s, opts(s, { yMax: 1 }));
		expect(raycast(s.size, cut.shown, [1.5, 10, 1.5], [0, -1, 0])).toEqual({
			x: 1,
			y: 1,
			z: 1,
		});
	});

	it('follows diagonal rays', () => {
		const hit = raycast(s.size, view.shown, [-1, -1, -1], [1, 1, 1]);
		expect(hit).toEqual({ x: 0, y: 0, z: 0 });
	});
});
