import { describe, expect, it } from 'vitest';
import { type Polygon, voronoiCells } from './voronoi';

const range = { min: -37.5, max: 137.5 };

/** Whether a point is inside a convex polygon */
function inside(poly: Polygon, x: number, y: number) {
	let sign = 0;
	for (let i = 0; i < poly.length - 1; i++) {
		const [ax, ay] = poly[i];
		const [bx, by] = poly[i + 1];
		const cross = (bx - ax) * (y - ay) - (by - ay) * (x - ax);
		if (cross === 0) continue;
		if (sign === 0) sign = Math.sign(cross);
		else if (Math.sign(cross) !== sign) return false;
	}
	return true;
}

describe('voronoiCells', () => {
	it('gives one point the whole range', () => {
		const [cell] = voronoiCells([{ heat: 50, humidity: 50 }], range, range);
		expect(cell).not.toBeNull();
		expect(inside(cell as Polygon, -37.5, -37.5)).toBe(true);
		expect(inside(cell as Polygon, 137.5, 137.5)).toBe(true);
	});

	it('splits the range between two points down the middle', () => {
		const cells = voronoiCells(
			[
				{ heat: 10, humidity: 10 },
				{ heat: 90, humidity: 90 },
			],
			range,
			range,
		) as Polygon[];
		expect(inside(cells[0], 0, 0)).toBe(true);
		expect(inside(cells[1], 70, 50)).toBe(true);
		expect(inside(cells[0], 70, 50)).toBe(false);
	});

	it('covers points far outside the range', () => {
		const cells = voronoiCells(
			[
				{ heat: 50, humidity: 50 },
				{ heat: 5000, humidity: 50 },
			],
			range,
			range,
		) as Polygon[];
		expect(inside(cells[1], 5000, 50)).toBe(true);
		expect(inside(cells[0], 137.5, 50)).toBe(true);
	});

	it('gives the cell to the first of two equal points', () => {
		const cells = voronoiCells(
			[
				{ heat: 0, humidity: 0 },
				{ heat: 50, humidity: 50 },
				{ heat: 0, humidity: 0 },
			],
			range,
			range,
		);
		expect(cells[0]).not.toBeNull();
		expect(cells[1]).not.toBeNull();
		expect(cells[2]).toBeNull();
	});

	it('handles collinear points', () => {
		const cells = voronoiCells(
			[0, 50, 100].map((h) => ({ heat: h, humidity: 50 })),
			range,
			range,
		);
		expect(cells.every((c) => c !== null)).toBe(true);
	});

	it('is empty with no points', () => {
		expect(voronoiCells([], range, range)).toEqual([]);
	});
});
