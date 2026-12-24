import { describe, expect, it } from 'vitest';
import {
	axisTicks,
	decimalsFor,
	gridLines,
	outsideSides,
	type Plot,
	pickPoint,
	rangeProblem,
	roundFor,
	toPixel,
	toValue,
} from './plot';

const plot: Plot = {
	heat: { min: -37.5, max: 137.5 },
	humidity: { min: -37.5, max: 137.5 },
	width: 350,
	height: 175,
};

describe('toPixel / toValue', () => {
	it('puts low humidity at the bottom', () => {
		expect(toPixel(plot, -37.5, -37.5)).toEqual([0, 175]);
		expect(toPixel(plot, 137.5, 137.5)).toEqual([350, 0]);
		expect(toPixel(plot, 50, 50)).toEqual([175, 87.5]);
	});

	it('round-trips', () => {
		const [x, y] = toPixel(plot, 12, 80);
		const [heat, hum] = toValue(plot, x, y);
		expect(heat).toBeCloseTo(12);
		expect(hum).toBeCloseTo(80);
	});
});

describe('rangeProblem', () => {
	it('accepts the default range', () => {
		expect(rangeProblem(plot.heat, plot.humidity)).toBeNull();
	});

	it('refuses tiny, huge and out-of-limit ranges', () => {
		expect(rangeProblem({ min: 0, max: 0 }, plot.humidity)).toMatch(
			/too small/,
		);
		expect(rangeProblem({ min: -1e6, max: 1e6 }, plot.humidity)).toMatch(
			/too large/,
		);
		expect(rangeProblem({ min: 1e6, max: 1e6 + 10 }, plot.humidity)).toMatch(
			/Maximum/,
		);
		expect(rangeProblem({ min: -1e6 - 10, max: -1e6 }, plot.humidity)).toMatch(
			/Minimum/,
		);
	});
});

describe('gridLines', () => {
	it('draws a line on every multiple of the step', () => {
		const g = gridLines(plot.heat, 10, 350);
		expect(g.width).toBe(2);
		expect(g.values[0]).toBe(-30);
		expect(g.values.at(-1)).toBe(130);
		expect(g.values).toHaveLength(17);
	});

	it('keeps 0.1 steps exact', () => {
		const g = gridLines({ min: -1.75, max: 1.75 }, 0.1, 500);
		expect(g.values).toContain(0.3);
		expect(g.values).toContain(-0.7);
		expect(g.values).toHaveLength(35);
	});

	it('thins lines, then drops them, as they crowd', () => {
		expect(gridLines({ min: 0, max: 1000 }, 10, 1000).width).toBe(1);
		expect(gridLines({ min: 0, max: 2000 }, 10, 1000).width).toBe(0.5);
		expect(gridLines({ min: 0, max: 3000 }, 10, 1000)).toEqual({
			width: null,
			values: [],
		});
	});
});

describe('outsideSides', () => {
	it('names the sides a point lies past', () => {
		expect(outsideSides(plot, 50, 50)).toEqual([]);
		expect(outsideSides(plot, -100, 50)).toEqual(['left']);
		expect(outsideSides(plot, 200, 200)).toEqual(['right', 'top']);
	});
});

describe('precision', () => {
	it('shows fewer decimals over wider ranges', () => {
		expect(decimalsFor(plot.heat)).toBe(0);
		expect(decimalsFor({ min: 0, max: 3.5 })).toBe(2);
		expect(roundFor(plot.heat, 12.6)).toBe(13);
		expect(roundFor({ min: 0, max: 0.5 }, 0.123456789)).toBe(0.12346);
	});
});

describe('pickPoint', () => {
	const points = [
		{ heat: 50, humidity: 50 },
		{ heat: 60, humidity: 50 },
		{ heat: 500, humidity: 50 },
	];

	it('picks the closest point within reach', () => {
		expect(pickPoint(plot, points, 176, 87, 25)).toBe(0);
		expect(pickPoint(plot, points, 195, 87, 25)).toBe(1);
		expect(pickPoint(plot, points, 10, 10, 25)).toBe(-1);
	});

	it('picks points past the edge where their arrow is', () => {
		expect(pickPoint(plot, points, 348, 87, 25)).toBe(2);
	});
});

describe('axisTicks', () => {
	it('ticks at 100 on the default range', () => {
		expect(axisTicks(false, plot.heat, plot.humidity).heat).toBe(100);
		expect(axisTicks(true, plot.heat, plot.humidity)).toEqual({
			heat: 1,
			humidity: 0.5,
			decimals: 1,
		});
	});
});
