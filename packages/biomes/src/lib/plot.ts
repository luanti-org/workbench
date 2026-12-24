import { VALUE_LIMIT } from './biomes';
import type { Range } from './noise';

export interface Plot {
	heat: Range;
	humidity: Range;
	width: number;
	height: number;
}

export function toPixel(
	p: Plot,
	heat: number,
	humidity: number,
): [number, number] {
	const x = ((heat - p.heat.min) / (p.heat.max - p.heat.min)) * p.width;
	const y =
		p.height -
		((humidity - p.humidity.min) / (p.humidity.max - p.humidity.min)) *
			p.height;
	return [x, y];
}

export function toValue(p: Plot, x: number, y: number): [number, number] {
	const heat = p.heat.min + (x / p.width) * (p.heat.max - p.heat.min);
	const humidity =
		p.humidity.min +
		((p.height - y) / p.height) * (p.humidity.max - p.humidity.min);
	return [heat, humidity];
}

export const inRange = (r: Range, v: number) => v >= r.min && v <= r.max;

export function rangeProblem(heat: Range, humidity: Range): string | null {
	if (heat.max - heat.min < 0.01 || humidity.max - humidity.min < 0.01) {
		return 'Value range is too small.';
	}
	if (
		heat.max - heat.min > VALUE_LIMIT ||
		humidity.max - humidity.min > VALUE_LIMIT
	) {
		return 'Value range is too large.';
	}
	if (heat.max > VALUE_LIMIT || humidity.max > VALUE_LIMIT) {
		return 'Maximum value is too large.';
	}
	if (heat.min < -VALUE_LIMIT || humidity.min < -VALUE_LIMIT) {
		return 'Minimum value is too small.';
	}
	return null;
}

/** Grid lines thin out, then disappear, as they crowd together */
const GRID_LEVELS: [ratio: number, width: number | null][] = [
	[0.24, null],
	[0.16, 0.5],
	[0.08, 1],
];
const GRID_FULL_WIDTH = 2;
const MAX_GRID_LINES = 10000;

export interface GridLines {
	/** Line width in CSS pixels; null when lines would be too crowded to draw */
	width: number | null;
	/** Values a line is drawn at */
	values: number[];
}

/** Lines every `step` across a range drawn over `pixels` */
export function gridLines(
	range: Range,
	step: number,
	pixels: number,
): GridLines {
	const perPixel = (range.max - range.min) / pixels / step;
	let width: number | null = GRID_FULL_WIDTH;
	for (const [ratio, w] of GRID_LEVELS) {
		if (perPixel > ratio) {
			width = w;
			break;
		}
	}
	if (width === null) return { width, values: [] };
	const values: number[] = [];
	const first = Math.ceil(range.min / step);
	const last = Math.floor(range.max / step);
	for (let i = first; i <= last && values.length < MAX_GRID_LINES; i++) {
		// i * step, not repeated adding, so 0.1 steps don't drift; toPrecision drops float noise
		values.push(Number((i * step).toPrecision(12)));
	}
	return { width, values };
}

export type Side = 'left' | 'right' | 'bottom' | 'top';

export function outsideSides(p: Plot, heat: number, humidity: number): Side[] {
	const sides: Side[] = [];
	if (heat < p.heat.min) sides.push('left');
	else if (heat > p.heat.max) sides.push('right');
	if (humidity < p.humidity.min) sides.push('bottom');
	else if (humidity > p.humidity.max) sides.push('top');
	return sides;
}

/** Decimals worth showing for values across a range */
export function decimalsFor(range: Range): number {
	const span = range.max - range.min;
	if (span >= 100) return 0;
	if (span >= 10) return 1;
	if (span >= 1) return 2;
	if (span >= 0.1) return 5;
	return 10;
}

/** Round to the precision shown for the range */
export function roundFor(range: Range, value: number): number {
	const f = 10 ** decimalsFor(range);
	return Math.round(value * f) / f;
}

export function formatValue(range: Range, value: number): string {
	return value.toFixed(decimalsFor(range));
}

export function pickPoint(
	p: Plot,
	points: readonly { heat: number; humidity: number }[],
	x: number,
	y: number,
	maxDist: number,
): number {
	let best = -1;
	let bestDist = maxDist;
	points.forEach((pt, i) => {
		const [px, py] = toPixel(p, pt.heat, pt.humidity);
		const d = Math.hypot(
			Math.min(Math.max(px, 0), p.width) - x,
			Math.min(Math.max(py, 0), p.height) - y,
		);
		if (d < bestDist) {
			best = i;
			bestDist = d;
		}
	});
	return best;
}

export function axisTicks(
	v6: boolean,
	heat: Range,
	humidity: Range,
): { heat: number; humidity: number; decimals: number } {
	if (v6) return { heat: 1, humidity: 0.5, decimals: 1 };
	return {
		heat: ((heat.max - heat.min) * 100) / 175,
		humidity: ((humidity.max - humidity.min) * 100) / 175,
		decimals: 0,
	};
}
