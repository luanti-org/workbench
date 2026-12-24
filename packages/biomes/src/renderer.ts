// Draws the biome diagram on a canvas.

import { type Biome, displayName, PALETTE } from './lib/biomes';
import type { BiomeMode } from './lib/noise';
import {
	axisTicks,
	gridLines,
	outsideSides,
	type Plot,
	toPixel,
} from './lib/plot';
import type { ShowOptions } from './lib/session';
import { V6_BIOMES, type V6Settings, v6Regions } from './lib/v6';
import type { Polygon } from './lib/voronoi';

const CLEAR_COLOR = '#ecddba';
const NEUTRAL_COLOR = '#888888';
const EDGE_COLOR = '#0f2c2e';
const GRID_COLOR = '#00000040';
const AXIS_COLOR = '#000000';
const POINT_COLOR = '#913636';
const POINT_COLOR_SELECTED = '#e19696';
const NAME_COLOR = '#ffffffcc';
const NAME_COLOR_SELECTED = '#ff8888';
const FONT = 'system-ui, sans-serif';

const OVERDRAW = 10;

export interface Scene {
	plot: Plot;
	mode: BiomeMode;
	show: ShowOptions;
	/** Drawn instead of a diagram: why there's nothing to draw */
	message: string | null;
	biomes: readonly Biome[];
	/** Indices of the biomes at the viewed position, and their cells */
	visible: readonly number[];
	cells: readonly (Polygon | null)[];
	selected: number;
	v6: V6Settings;
}

export class DiagramRenderer {
	private readonly ctx: CanvasRenderingContext2D;

	constructor(private readonly canvas: HTMLCanvasElement) {
		const ctx = canvas.getContext('2d');
		if (!ctx) throw new Error('biome visualizer: no 2D canvas context');
		this.ctx = ctx;
	}

	/** Size in CSS pixels; the backing store follows the device pixel ratio */
	resize(width: number, height: number) {
		const dpr = window.devicePixelRatio || 1;
		this.canvas.style.width = `${width}px`;
		this.canvas.style.height = `${height}px`;
		this.canvas.width = Math.round(width * dpr);
		this.canvas.height = Math.round(height * dpr);
		this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
	}

	draw(scene: Scene) {
		const { ctx } = this;
		const { width, height } = scene.plot;
		ctx.save();
		ctx.fillStyle = CLEAR_COLOR;
		ctx.fillRect(0, 0, width, height);
		if (scene.message !== null) {
			this.message(scene.plot, scene.message);
		} else if (scene.mode === 'v6') {
			this.drawV6(scene);
		} else {
			this.drawPoints(scene);
		}
		ctx.restore();
	}

	private drawPoints(scene: Scene) {
		const { ctx } = this;
		const { plot, show, biomes, visible, cells } = scene;

		const path = (poly: Polygon) => {
			ctx.beginPath();
			poly.forEach(([heat, hum], i) => {
				const [x, y] = toPixel(plot, heat, hum);
				if (i === 0) ctx.moveTo(x, y);
				else ctx.lineTo(x, y);
			});
			ctx.closePath();
		};

		if (show.colors) {
			cells.forEach((cell, i) => {
				if (!cell) return;
				const color = PALETTE[biomes[visible[i]].color] ?? NEUTRAL_COLOR;
				path(cell);
				ctx.fillStyle = color;
				ctx.fill();
				// covers the hairline seams between neighbouring fills
				ctx.strokeStyle = color;
				ctx.lineWidth = 1;
				ctx.stroke();
			});
		} else {
			ctx.fillStyle = NEUTRAL_COLOR;
			ctx.fillRect(0, 0, plot.width, plot.height);
		}

		if (show.grid) this.grid(plot, 10);
		if (show.axes) this.axes(plot, false);

		ctx.strokeStyle = EDGE_COLOR;
		ctx.lineWidth = 2.5;
		ctx.lineJoin = 'round';
		for (const cell of cells) {
			if (!cell) continue;
			path(cell);
			ctx.stroke();
		}

		if (show.points) {
			for (const i of visible) {
				const b = biomes[i];
				ctx.fillStyle =
					i === scene.selected ? POINT_COLOR_SELECTED : POINT_COLOR;
				this.point(plot, b.heat, b.humidity, i === scene.selected);
			}
		}
		if (show.names) {
			for (const i of visible) {
				this.pointName(plot, biomes[i], i === scene.selected);
			}
		}
	}

	private drawV6(scene: Scene) {
		const { ctx } = this;
		const { plot, show } = scene;
		const regions = v6Regions(scene.v6).map((r) => {
			const clampX = (v: number) =>
				Math.min(Math.max(v, -OVERDRAW), plot.width + OVERDRAW);
			const clampY = (v: number) =>
				Math.min(Math.max(v, -OVERDRAW), plot.height + OVERDRAW);
			const [x0, y0] = toPixel(plot, r.heat[0], r.humidity[1]);
			const [x1, y1] = toPixel(plot, r.heat[1], r.humidity[0]);
			return {
				...r,
				x0: clampX(x0),
				y0: clampY(y0),
				x1: clampX(x1),
				y1: clampY(y1),
			};
		});

		for (const r of regions) {
			const info = V6_BIOMES.find((b) => b.id === r.biome);
			ctx.fillStyle = show.colors
				? (info?.color ?? NEUTRAL_COLOR)
				: NEUTRAL_COLOR;
			ctx.fillRect(r.x0, r.y0, r.x1 - r.x0, r.y1 - r.y0);
		}
		if (show.grid) this.grid(plot, 0.1);
		if (show.axes) this.axes(plot, true);

		ctx.strokeStyle = EDGE_COLOR;
		ctx.lineWidth = 2.5;
		for (const r of regions) {
			ctx.strokeRect(r.x0, r.y0, r.x1 - r.x0, r.y1 - r.y0);
		}

		if (show.names) {
			ctx.font = `15px ${FONT}`;
			ctx.textAlign = 'center';
			ctx.textBaseline = 'middle';
			this.withTextShadow(() => {
				ctx.fillStyle = NAME_COLOR;
				for (const r of regions) {
					// label the part that's on screen, if there's room
					const left = Math.max(r.x0, 0);
					const right = Math.min(r.x1, plot.width);
					const top = Math.max(r.y0, 0);
					const bottom = Math.min(r.y1, plot.height);
					if (right - left < 40 || bottom - top < 20) continue;
					const label =
						V6_BIOMES.find((b) => b.id === r.biome)?.label ?? r.biome;
					ctx.fillText(label, (left + right) / 2, (top + bottom) / 2);
				}
			});
		}
	}

	private message(plot: Plot, text: string) {
		const { ctx } = this;
		ctx.fillStyle = '#000000';
		ctx.textAlign = 'center';
		ctx.textBaseline = 'middle';
		const size = plot.width < 300 ? 14 : plot.width < 450 ? 18 : 22;
		ctx.font = `${size}px ${FONT}`;
		ctx.fillText(text, plot.width / 2, plot.height / 2);
	}

	private withTextShadow(fn: () => void) {
		const { ctx } = this;
		ctx.save();
		ctx.shadowColor = 'rgba(0, 0, 0, 0.6)';
		ctx.shadowBlur = 3;
		fn();
		ctx.restore();
	}

	/** A dot, or an arrow at the edge for a point past it */
	private point(plot: Plot, heat: number, humidity: number, selected: boolean) {
		const { ctx } = this;
		const sides = outsideSides(plot, heat, humidity);
		const [px, py] = toPixel(plot, heat, humidity);
		const { width: w, height: h } = plot;
		ctx.beginPath();
		if (sides.length === 0) {
			ctx.arc(px, py, selected ? 6 : 5, 0, Math.PI * 2);
			ctx.fill();
			if (selected) {
				ctx.strokeStyle = POINT_COLOR;
				ctx.lineWidth = 2;
				ctx.stroke();
			}
			return;
		}
		const S = 7;
		const C = 9;
		if (sides.length === 2) {
			const cx = sides[0] === 'left' ? 0 : w;
			const cy = sides[1] === 'top' ? 0 : h;
			const dx = cx === 0 ? C : -C;
			const dy = cy === 0 ? C : -C;
			ctx.moveTo(cx, cy);
			ctx.lineTo(cx + dx, cy);
			ctx.lineTo(cx, cy + dy);
		} else if (sides[0] === 'left' || sides[0] === 'right') {
			const x = sides[0] === 'left' ? 0 : w;
			const d = sides[0] === 'left' ? S : -S;
			ctx.moveTo(x, py);
			ctx.lineTo(x + d, py + S);
			ctx.lineTo(x + d, py - S);
		} else {
			const y = sides[0] === 'top' ? 0 : h;
			const d = sides[0] === 'top' ? S : -S;
			ctx.moveTo(px, y);
			ctx.lineTo(px - S, y + d);
			ctx.lineTo(px + S, y + d);
		}
		ctx.closePath();
		ctx.fill();
	}

	/** A point's name, on the side of it facing the middle of the diagram */
	private pointName(plot: Plot, b: Biome, selected: boolean) {
		if (outsideSides(plot, b.heat, b.humidity).length > 0) return;
		const { ctx } = this;
		let [x, y] = toPixel(plot, b.heat, b.humidity);
		const rightHalf = x > plot.width / 2;
		ctx.textAlign = rightHalf ? 'right' : 'left';
		x += rightHalf ? -8 : 8;
		const topHalf = y < plot.height / 2;
		ctx.textBaseline = topHalf ? 'top' : 'alphabetic';
		y += topHalf ? 2 : -2;
		ctx.font = `${selected ? 'bold ' : ''}15px ${FONT}`;
		this.withTextShadow(() => {
			ctx.fillStyle = selected ? NAME_COLOR_SELECTED : NAME_COLOR;
			ctx.fillText(displayName(b), x, y);
		});
	}

	private grid(plot: Plot, step: number) {
		const { ctx } = this;
		ctx.strokeStyle = GRID_COLOR;
		const vertical = gridLines(plot.heat, step, plot.width);
		if (vertical.width !== null) {
			ctx.lineWidth = vertical.width;
			ctx.beginPath();
			for (const v of vertical.values) {
				const [x] = toPixel(plot, v, 0);
				ctx.moveTo(x, 0);
				ctx.lineTo(x, plot.height);
			}
			ctx.stroke();
		}
		const horizontal = gridLines(plot.humidity, step, plot.height);
		if (horizontal.width !== null) {
			ctx.lineWidth = horizontal.width;
			ctx.beginPath();
			for (const v of horizontal.values) {
				const [, y] = toPixel(plot, 0, v);
				ctx.moveTo(0, y);
				ctx.lineTo(plot.width, y);
			}
			ctx.stroke();
		}
	}

	private axes(plot: Plot, v6: boolean) {
		const { ctx } = this;
		const ARROW = 8;
		const BORDER = 10;
		const FLIP = 40;
		const { width: w, height: h } = plot;
		let [x0, y0] = toPixel(plot, 0, 0);
		const ticks = axisTicks(v6, plot.heat, plot.humidity);
		const [tx, ty] = toPixel(plot, ticks.heat, ticks.humidity);

		const pinnedX = x0 <= BORDER || x0 >= w - BORDER;
		const pinnedY = y0 <= BORDER || y0 >= h - BORDER;
		x0 = Math.min(Math.max(x0, BORDER), w - BORDER);
		y0 = Math.min(Math.max(y0, BORDER), h - BORDER);
		const flipY = x0 <= FLIP;
		const flipX = y0 >= h - FLIP;

		ctx.strokeStyle = AXIS_COLOR;
		ctx.fillStyle = AXIS_COLOR;
		ctx.lineWidth = 2;

		const line = (
			ax: number,
			ay: number,
			bx: number,
			by: number,
			dashed: boolean,
		) => {
			ctx.beginPath();
			ctx.setLineDash(dashed ? [5, 5] : []);
			ctx.moveTo(ax, ay);
			ctx.lineTo(bx, by);
			ctx.stroke();
			ctx.setLineDash([]);
		};

		// heat: left to right, arrow on the right
		line(0, y0, w, y0, pinnedY);
		line(tx, y0, tx, flipX ? y0 - ARROW : y0 + ARROW, false);
		line(w - 1, y0, w - 1 - ARROW, y0 - ARROW, false);
		line(w - 1, y0, w - 1 - ARROW, y0 + ARROW, false);

		// humidity: bottom to top, arrow at the top
		line(x0, 0, x0, h, pinnedX);
		line(x0, ty, flipY ? x0 + ARROW : x0 - ARROW, ty, false);
		line(x0, 1, x0 - ARROW, 1 + ARROW, false);
		line(x0, 1, x0 + ARROW, 1 + ARROW, false);

		ctx.font = `13px ${FONT}`;
		ctx.textAlign = 'right';
		ctx.textBaseline = flipX ? 'bottom' : 'top';
		ctx.fillText('heat', w - ARROW * 2, flipX ? y0 - 4 : y0 + 4);
		ctx.textAlign = 'center';
		ctx.fillText(
			ticks.heat.toFixed(ticks.decimals),
			tx,
			flipX ? y0 - ARROW : y0 + ARROW,
		);

		ctx.save();
		ctx.rotate(-Math.PI / 2);
		ctx.textAlign = 'right';
		ctx.textBaseline = flipY ? 'top' : 'bottom';
		ctx.fillText('humidity', -ARROW * 2, flipY ? x0 + 4 : x0 - 4);
		ctx.restore();
		ctx.textAlign = flipY ? 'left' : 'right';
		ctx.textBaseline = 'middle';
		ctx.fillText(
			ticks.humidity.toFixed(ticks.decimals),
			flipY ? x0 + ARROW + 2 : x0 - ARROW - 2,
			ty,
		);
	}
}
