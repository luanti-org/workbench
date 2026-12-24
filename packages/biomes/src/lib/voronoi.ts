import { Delaunay } from 'd3-delaunay';
import type { Range } from './noise';

export type Polygon = [number, number][];

export function voronoiCells(
	points: readonly { heat: number; humidity: number }[],
	heat: Range,
	humidity: Range,
): (Polygon | null)[] {
	if (points.length === 0) return [];
	let x0 = heat.min;
	let x1 = heat.max;
	let y0 = humidity.min;
	let y1 = humidity.max;
	for (const p of points) {
		x0 = Math.min(x0, p.heat);
		x1 = Math.max(x1, p.heat);
		y0 = Math.min(y0, p.humidity);
		y1 = Math.max(y1, p.humidity);
	}
	const padX = x1 - x0 || 1;
	const padY = y1 - y0 || 1;

	const seen = new Map<string, number>();
	const keep = points.map((p, i) => {
		const key = `${p.heat},${p.humidity}`;
		if (seen.has(key)) return false;
		seen.set(key, i);
		return true;
	});
	const unique = points.filter((_, i) => keep[i]);

	const voronoi = Delaunay.from(
		unique,
		(p) => p.heat,
		(p) => p.humidity,
	).voronoi([x0 - padX, y0 - padY, x1 + padX, y1 + padY]);

	let u = 0;
	return points.map((_, i) => {
		if (!keep[i]) return null;
		const cell = voronoi.cellPolygon(u++);
		return cell ? (cell.map(([x, y]) => [x, y]) as Polygon) : null;
	});
}
