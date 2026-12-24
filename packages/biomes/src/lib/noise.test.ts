import { describe, expect, it } from 'vitest';
import { climateRanges, DEFAULT_NOISE, noiseRange } from './noise';

describe('noiseRange', () => {
	it('gives the default biome noise range -37.5..137.5', () => {
		expect(noiseRange(DEFAULT_NOISE.points.heat)).toEqual({
			min: -37.5,
			max: 137.5,
		});
	});

	it('only adds upwards with absvalue', () => {
		const r = noiseRange({ ...DEFAULT_NOISE.points.heat, absvalue: true });
		expect(r).toEqual({ min: 50, max: 137.5 });
	});

	it('orders the ends for a negative scale', () => {
		const r = noiseRange({
			...DEFAULT_NOISE.points.heat,
			scale: -50,
			absvalue: true,
		});
		expect(r).toEqual({ min: -37.5, max: 50 });
	});

	it('is a single point with no scale', () => {
		expect(noiseRange({ ...DEFAULT_NOISE.points.heat, scale: 0 })).toEqual({
			min: 50,
			max: 50,
		});
	});
});

describe('climateRanges', () => {
	it('clamps v6 humidity to 0..1, but not heat', () => {
		const r = climateRanges('v6', DEFAULT_NOISE.v6);
		expect(r.heat).toEqual({ min: -1.75, max: 1.75 });
		expect(r.humidity).toEqual({ min: 0, max: 1 });
	});

	it('leaves the points mode ranges alone', () => {
		const r = climateRanges('points', DEFAULT_NOISE.points);
		expect(r.humidity).toEqual({ min: -37.5, max: 137.5 });
	});
});
