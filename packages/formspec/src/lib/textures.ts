// 9-slice math, texture name helpers, and pure RGBA generators for built-in and placeholder preview images.
import { atoi, splitEscaped } from './tokenize';

export interface PixelRect {
	x1: number;
	y1: number;
	x2: number;
	y2: number;
}

export interface NineSlice {
	src: PixelRect;
	dest: PixelRect;
}

export interface RawImage {
	width: number;
	height: number;
	rgba: Uint8ClampedArray;
}

export interface BuiltinTexture {
	name: string;
	label: string;
	width: number;
	height: number;
	middleHint?: string;
	frames?: number;
}

/** GUIFormSpecMenu::parseMiddleRect: 1 (x), 2 (x,y), or 4 (x1,y1,x2,y2) comma-separated ints */
export function parseMiddleRect(value: string): PixelRect | null {
	if (!value) return null;
	const parts = splitEscaped(value, ',');
	if (parts.length === 1) {
		const x = atoi(parts[0]);
		return { x1: x, y1: x, x2: -x, y2: -x };
	}
	if (parts.length === 2) {
		const x = atoi(parts[0]);
		const y = atoi(parts[1]);
		return { x1: x, y1: y, x2: -x, y2: -y };
	}
	if (parts.length === 4) {
		return {
			x1: atoi(parts[0]),
			y1: atoi(parts[1]),
			x2: atoi(parts[2]),
			y2: atoi(parts[3]),
		};
	}
	return null;
}

/** Irrlicht rect::getArea(): signed width * height before negative-corner resolution */
export function middleRectArea(m: PixelRect): number {
	return (m.x2 - m.x1) * (m.y2 - m.y1) || 0;
}

/** draw2DImage9Slice in client/guiscalingfilter.cpp */
export function computeNineSlices(
	dest: PixelRect,
	src: PixelRect,
	middle: PixelRect,
): NineSlice[] {
	const srcW = src.x2 - src.x1;
	const srcH = src.y2 - src.y1;
	let mx2 = middle.x2;
	let my2 = middle.y2;
	if (mx2 < 0) mx2 += srcW;
	if (my2 < 0) my2 += srcH;
	const lrOffX = srcW - mx2;
	const lrOffY = srcH - my2;

	const slices: NineSlice[] = [];
	for (let y = 0; y < 3; y++) {
		for (let x = 0; x < 3; x++) {
			let sx1 = src.x1;
			let sy1 = src.y1;
			let sx2 = src.x2;
			let sy2 = src.y2;
			let dx1 = dest.x1;
			let dy1 = dest.y1;
			let dx2 = dest.x2;
			let dy2 = dest.y2;

			if (x === 0) {
				dx2 = dest.x1 + middle.x1;
				sx2 = src.x1 + middle.x1;
			} else if (x === 1) {
				dx1 += middle.x1;
				dx2 -= lrOffX;
				sx1 += middle.x1;
				sx2 -= lrOffX;
			} else {
				dx1 = dest.x2 - lrOffX;
				sx1 = src.x2 - lrOffX;
			}

			if (y === 0) {
				dy2 = dest.y1 + middle.y1;
				sy2 = src.y1 + middle.y1;
			} else if (y === 1) {
				dy1 += middle.y1;
				dy2 -= lrOffY;
				sy1 += middle.y1;
				sy2 -= lrOffY;
			} else {
				dy1 = dest.y2 - lrOffY;
				sy1 = src.y2 - lrOffY;
			}

			if (dx2 <= dx1 || dy2 <= dy1) continue;
			slices.push({
				src: { x1: sx1, y1: sy1, x2: sx2, y2: sy2 },
				dest: { x1: dx1, y1: dy1, x2: dx2, y2: dy2 },
			});
		}
	}
	return slices;
}

/** One piece of a slice axis whose source lies inside a single texture repeat */
export interface AxisSpan {
	/** Source start within [0, size], fractional */
	srcStart: number;
	srcLen: number;
	/** Source runs backwards across the destination (mirrored) */
	flip: boolean;
	destStart: number;
	destLen: number;
}

/**
 * Splits one axis of a 9-slice piece, source [a, b) drawn over integer dest [d1, d2), into spans
 * a canvas can draw. Matches the engine's 2D draw: the source rect becomes texture coordinates
 * (b < a samples mirrored), sampled nearest with ETC_REPEAT, so out-of-range coordinates wrap
 * around the whole texture.
 */
export function wrapSliceAxis(
	a: number,
	b: number,
	d1: number,
	d2: number,
	size: number,
): AxisSpan[] {
	const n = d2 - d1;
	if (n <= 0 || size <= 0) return [];
	const step = (b - a) / n;
	const tileOf = (i: number) =>
		Math.floor(Math.floor(a + (i + 0.5) * step) / size);
	const spans: AxisSpan[] = [];
	let i0 = 0;
	while (i0 < n) {
		const k = tileOf(i0);
		let i1 = i0 + 1;
		while (i1 < n && tileOf(i1) === k) i1++;
		const base = k * size;
		let lo: number;
		let hi: number;
		if (step === 0) {
			lo = Math.floor(a) - base;
			hi = lo + 1;
		} else {
			const s0 = a + i0 * step - base;
			const s1 = a + i1 * step - base;
			lo = Math.max(0, Math.min(s0, s1));
			hi = Math.min(size, Math.max(s0, s1));
		}
		spans.push({
			srcStart: lo,
			srcLen: hi - lo,
			flip: step < 0,
			destStart: d1 + i0,
			destLen: i1 - i0,
		});
		i0 = i1;
	}
	return spans;
}

export function hasTextureModifiers(name: string): boolean {
	return name.includes('^');
}

/** Base texture filename before the first texture modifier ('^') */
export function stripTextureModifiers(name: string): string {
	const i = name.indexOf('^');
	return i === -1 ? name : name.slice(0, i);
}

export const BUILTIN_TEXTURES: readonly BuiltinTexture[] = [
	{ name: 'preview_1.png', label: 'Grid 1', width: 64, height: 64 },
	{ name: 'preview_2.png', label: 'Grid 2', width: 64, height: 64 },
	{ name: 'preview_3.png', label: 'Grid 3', width: 64, height: 64 },
	{ name: 'preview_4.png', label: 'Grid 4', width: 64, height: 64 },
	{ name: 'preview_bg.png', label: 'Background', width: 64, height: 64 },
	{
		name: 'preview_panel9.png',
		label: '9-slice panel',
		width: 48,
		height: 48,
		middleHint: '8',
	},
	{
		name: 'preview_anim.png',
		label: '4-frame strip',
		width: 32,
		height: 128,
		frames: 4,
	},
];

const BUILTIN_MAP = new Map<string, BuiltinTexture>(
	BUILTIN_TEXTURES.map((t) => [t.name, t]),
);

export function isBuiltinTexture(name: string): boolean {
	return BUILTIN_MAP.has(name);
}

export function builtinTextureSize(
	name: string,
): { width: number; height: number } | null {
	const spec = BUILTIN_MAP.get(name);
	return spec ? { width: spec.width, height: spec.height } : null;
}

type RGB = readonly [number, number, number];

const BUILTIN_GRID_COLORS: Record<string, { bg: RGB; label: string }> = {
	'preview_1.png': { bg: [68, 108, 152], label: '1' },
	'preview_2.png': { bg: [62, 126, 92], label: '2' },
	'preview_3.png': { bg: [158, 114, 56], label: '3' },
	'preview_4.png': { bg: [148, 76, 94], label: '4' },
};

const PLACEHOLDER_PALETTE: readonly RGB[] = [
	[76, 106, 142],
	[72, 124, 98],
	[148, 110, 64],
	[138, 82, 102],
	[104, 92, 142],
	[68, 122, 128],
	[128, 122, 68],
	[134, 92, 74],
];

const DIGITS: Record<string, readonly string[]> = {
	'0': [' ### ', '#   #', '#  ##', '# # #', '##  #', '#   #', ' ### '],
	'1': ['  #  ', ' ##  ', '  #  ', '  #  ', '  #  ', '  #  ', ' ### '],
	'2': [' ### ', '#   #', '    #', '  ## ', ' #   ', '#    ', '#####'],
	'3': [' ### ', '#   #', '    #', '  ## ', '    #', '#   #', ' ### '],
	'4': ['   # ', '  ## ', ' # # ', '#  # ', '#####', '   # ', '   # '],
	'5': ['#####', '#    ', '#### ', '    #', '    #', '#   #', ' ### '],
	'6': [' ### ', '#    ', '#### ', '#   #', '#   #', '#   #', ' ### '],
	'7': ['#####', '    #', '   # ', '  #  ', '  #  ', '  #  ', '  #  '],
	'8': [' ### ', '#   #', '#   #', ' ### ', '#   #', '#   #', ' ### '],
	'9': [' ### ', '#   #', '#   #', ' ####', '    #', '   # ', ' ##  '],
	'?': [' ### ', '#   #', '    #', '  ## ', '  #  ', '     ', '  #  '],
};

function clampByte(n: number): number {
	return Math.max(0, Math.min(255, Math.round(n)));
}

function shiftRgb(c: RGB, delta: number): RGB {
	return [
		clampByte(c[0] + delta),
		clampByte(c[1] + delta),
		clampByte(c[2] + delta),
	];
}

function setPixel(
	rgba: Uint8ClampedArray,
	w: number,
	h: number,
	x: number,
	y: number,
	c: RGB,
	a = 255,
) {
	if (x < 0 || y < 0 || x >= w || y >= h) return;
	const i = (y * w + x) * 4;
	rgba[i] = c[0];
	rgba[i + 1] = c[1];
	rgba[i + 2] = c[2];
	rgba[i + 3] = a;
}

function fillRect(
	rgba: Uint8ClampedArray,
	w: number,
	h: number,
	x1: number,
	y1: number,
	x2: number,
	y2: number,
	c: RGB,
) {
	const lx = Math.max(0, x1);
	const ly = Math.max(0, y1);
	const rx = Math.min(w, x2);
	const ry = Math.min(h, y2);
	for (let y = ly; y < ry; y++) {
		for (let x = lx; x < rx; x++) {
			setPixel(rgba, w, h, x, y, c);
		}
	}
}

function drawBitmapText(
	rgba: Uint8ClampedArray,
	w: number,
	h: number,
	text: string,
	cx: number,
	cy: number,
	scale: number,
	fg: RGB,
	shadow: RGB,
) {
	const glyphs = Array.from(text, (ch) => DIGITS[ch] ?? DIGITS['?']);
	const glyphW = 5 * scale;
	const glyphH = 7 * scale;
	const gap = scale;
	const totalW = glyphs.length * glyphW + Math.max(0, glyphs.length - 1) * gap;
	const x0 = Math.trunc(cx - totalW / 2);
	const y0 = Math.trunc(cy - glyphH / 2);
	const paint = (ox: number, oy: number, color: RGB) => {
		glyphs.forEach((rows, gi) => {
			const gx = x0 + gi * (glyphW + gap) + ox;
			for (let r = 0; r < rows.length; r++) {
				for (let c = 0; c < rows[r].length; c++) {
					if (rows[r][c] !== '#') continue;
					fillRect(
						rgba,
						w,
						h,
						gx + c * scale,
						y0 + r * scale + oy,
						gx + (c + 1) * scale,
						y0 + (r + 1) * scale + oy,
						color,
					);
				}
			}
		});
	};
	paint(scale, scale, shadow);
	paint(0, 0, fg);
}

function renderGridTile(
	rgba: Uint8ClampedArray,
	w: number,
	h: number,
	oy: number,
	tileH: number,
	base: RGB,
	label: string,
	cellSize: number,
) {
	const alt = shiftRgb(base, 12);
	const line = shiftRgb(base, -18);
	const borderOuter = shiftRgb(base, -42);
	const borderInner = shiftRgb(base, 32);

	for (let y = 0; y < tileH; y++) {
		for (let x = 0; x < w; x++) {
			let c: RGB;
			if (x === 0 || y === 0 || x === w - 1 || y === tileH - 1) {
				c = borderOuter;
			} else if (x === 1 || y === 1 || x === w - 2 || y === tileH - 2) {
				c = borderInner;
			} else if (x % cellSize === 0 || y % cellSize === 0) {
				c = line;
			} else {
				const checker =
					(Math.trunc(x / cellSize) + Math.trunc(y / cellSize)) % 2 === 0;
				c = checker ? base : alt;
			}
			setPixel(rgba, w, h, x, oy + y, c);
		}
	}

	const scale = tileH >= 48 ? 3 : 2;
	drawBitmapText(
		rgba,
		w,
		h,
		label,
		w / 2,
		oy + tileH / 2,
		scale,
		[245, 248, 252],
		shiftRgb(base, -55),
	);
}

function renderPanelBg(): RawImage {
	const w = 64;
	const h = 64;
	const rgba = new Uint8ClampedArray(w * h * 4);
	const fill: RGB = [76, 80, 88];
	const grid: RGB = [68, 72, 80];
	const dark: RGB = [34, 38, 44];
	const light: RGB = [116, 122, 132];
	const mid: RGB = [54, 58, 66];

	for (let y = 0; y < h; y++) {
		for (let x = 0; x < w; x++) {
			let c = x % 8 === 0 || y % 8 === 0 ? grid : fill;
			if (x < 2 || y < 2 || x >= w - 2 || y >= h - 2) c = dark;
			else if (x < 4 || y < 4) c = light;
			else if (x >= w - 4 || y >= h - 4) c = mid;
			setPixel(rgba, w, h, x, y, c);
		}
	}
	return { width: w, height: h, rgba };
}

function renderPanel9(): RawImage {
	const w = 48;
	const h = 48;
	const m = 8;
	const rgba = new Uint8ClampedArray(w * h * 4);
	const center: RGB = [88, 92, 100];
	const edgeTop: RGB = [124, 132, 146];
	const edgeBottom: RGB = [58, 62, 70];
	const edgeLeft: RGB = [110, 118, 130];
	const edgeRight: RGB = [70, 74, 84];
	const corner: RGB = [98, 124, 152];
	const outline: RGB = [32, 36, 42];
	const innerLine: RGB = [68, 72, 80];

	for (let y = 0; y < h; y++) {
		for (let x = 0; x < w; x++) {
			const inL = x < m;
			const inR = x >= w - m;
			const inT = y < m;
			const inB = y >= h - m;
			let c = center;
			if ((inL || inR) && (inT || inB)) c = corner;
			else if (inT) c = edgeTop;
			else if (inB) c = edgeBottom;
			else if (inL) c = edgeLeft;
			else if (inR) c = edgeRight;

			if (x === 0 || y === 0 || x === w - 1 || y === h - 1) c = outline;
			else if (x === m - 1 || x === w - m || y === m - 1 || y === h - m)
				c = innerLine;
			setPixel(rgba, w, h, x, y, c);
		}
	}
	return { width: w, height: h, rgba };
}

function renderAnimStrip(
	frameCount: number,
	palette: readonly RGB[],
): RawImage {
	const fc = Math.max(1, Math.min(frameCount, 32));
	const w = 32;
	const tileH = 32;
	const h = tileH * fc;
	const rgba = new Uint8ClampedArray(w * h * 4);
	for (let f = 0; f < fc; f++) {
		const base = palette[f % palette.length];
		const oy = f * tileH;
		renderGridTile(rgba, w, h, oy, tileH, base, String(f + 1), 8);
		const barX1 = 4 + Math.trunc(((w - 8) * f) / fc);
		const barX2 = Math.max(barX1 + 2, 4 + Math.trunc(((w - 8) * (f + 1)) / fc));
		fillRect(
			rgba,
			w,
			h,
			4,
			oy + tileH - 6,
			w - 4,
			oy + tileH - 3,
			[30, 34, 40],
		);
		fillRect(
			rgba,
			w,
			h,
			barX1,
			oy + tileH - 6,
			barX2,
			oy + tileH - 3,
			[245, 248, 252],
		);
	}
	return { width: w, height: h, rgba };
}

export function generateBuiltinImage(name: string): RawImage | null {
	const grid = BUILTIN_GRID_COLORS[name];
	if (grid) {
		const rgba = new Uint8ClampedArray(64 * 64 * 4);
		renderGridTile(rgba, 64, 64, 0, 64, grid.bg, grid.label, 8);
		return { width: 64, height: 64, rgba };
	}
	if (name === 'preview_bg.png') return renderPanelBg();
	if (name === 'preview_panel9.png') return renderPanel9();
	if (name === 'preview_anim.png') {
		return renderAnimStrip(4, [
			[68, 108, 152],
			[62, 126, 92],
			[158, 114, 56],
			[148, 76, 94],
		]);
	}
	return null;
}

function hashName(name: string): number {
	let hash = 0x811c9dc5;
	for (let i = 0; i < name.length; i++) {
		hash ^= name.charCodeAt(i);
		hash = Math.imul(hash, 0x01000193);
	}
	return hash >>> 0;
}

/** Deterministic numbered grid placeholder for an unuploaded texture name */
export function generatePlaceholderImage(
	name: string,
	index: number,
	frameCount = 1,
): RawImage {
	const idx = hashName(name) % PLACEHOLDER_PALETTE.length;
	const base = PLACEHOLDER_PALETTE[idx];
	if (frameCount > 1) {
		const rotated = [
			...PLACEHOLDER_PALETTE.slice(idx),
			...PLACEHOLDER_PALETTE.slice(0, idx),
		];
		return renderAnimStrip(frameCount, rotated);
	}
	const rgba = new Uint8ClampedArray(64 * 64 * 4);
	const label = index > 0 ? String(index) : '?';
	renderGridTile(rgba, 64, 64, 0, 64, base, label, 8);
	return { width: 64, height: 64, rgba };
}
