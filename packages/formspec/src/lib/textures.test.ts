import { describe, expect, it } from 'vitest';
import {
	BUILTIN_TEXTURES,
	builtinTextureSize,
	computeNineSlices,
	generateBuiltinImage,
	generatePlaceholderImage,
	hasTextureModifiers,
	isBuiltinTexture,
	middleRectArea,
	parseMiddleRect,
	stripTextureModifiers,
	wrapSliceAxis,
} from './textures';

describe('parseMiddleRect', () => {
	it('parses 1, 2, and 4 integer forms', () => {
		expect(parseMiddleRect('8')).toEqual({ x1: 8, y1: 8, x2: -8, y2: -8 });
		expect(parseMiddleRect('4,6')).toEqual({ x1: 4, y1: 6, x2: -4, y2: -6 });
		expect(parseMiddleRect('16,0,-16,-16')).toEqual({
			x1: 16,
			y1: 0,
			x2: -16,
			y2: -16,
		});
	});

	it('rejects empty and invalid counts', () => {
		expect(parseMiddleRect('')).toBeNull();
		expect(parseMiddleRect('1,2,3')).toBeNull();
		expect(parseMiddleRect('1,2,3,4,5')).toBeNull();
	});

	it('computes signed area like Irrlicht rect::getArea', () => {
		const m0 = parseMiddleRect('0');
		const m1 = parseMiddleRect('4,6');
		const m2 = parseMiddleRect('16,0,-16,-16');
		const m3 = parseMiddleRect('0,16,0,-16');
		expect(m0 && middleRectArea(m0)).toBe(0);
		expect(m1 && middleRectArea(m1)).toBe(96);
		expect(m2 && middleRectArea(m2)).toBe(512);
		expect(m3 && middleRectArea(m3)).toBe(0);
	});
});

describe('computeNineSlices', () => {
	it('produces 9 exact slices for symmetric middle (4,6)', () => {
		const middle = parseMiddleRect('4,6');
		expect(middle).not.toBeNull();
		if (!middle) return;
		const slices = computeNineSlices(
			{ x1: 100, y1: 50, x2: 300, y2: 200 },
			{ x1: 0, y1: 0, x2: 32, y2: 32 },
			middle,
		);
		expect(slices).toHaveLength(9);
		// Top-left corner: 4x6
		expect(slices[0]).toEqual({
			src: { x1: 0, y1: 0, x2: 4, y2: 6 },
			dest: { x1: 100, y1: 50, x2: 104, y2: 56 },
		});
		// Center cell
		expect(slices[4]).toEqual({
			src: { x1: 4, y1: 6, x2: 28, y2: 26 },
			dest: { x1: 104, y1: 56, x2: 296, y2: 194 },
		});
		// Bottom-right corner: 4x6
		expect(slices[8]).toEqual({
			src: { x1: 28, y1: 26, x2: 32, y2: 32 },
			dest: { x1: 296, y1: 194, x2: 300, y2: 200 },
		});
	});

	it('skips zero-height top row for 16,0,-16,-16 (06a_images)', () => {
		const middle = parseMiddleRect('16,0,-16,-16');
		expect(middle).not.toBeNull();
		if (!middle) return;
		const slices = computeNineSlices(
			{ x1: 0, y1: 0, x2: 212, y2: 106 },
			{ x1: 0, y1: 0, x2: 128, y2: 32 },
			middle,
		);
		expect(slices).toHaveLength(6);
		// Middle-left cell starts at y=0
		expect(slices[0]).toEqual({
			src: { x1: 0, y1: 0, x2: 16, y2: 16 },
			dest: { x1: 0, y1: 0, x2: 16, y2: 90 },
		});
		// Bottom-right corner is 16x16
		expect(slices[5]).toEqual({
			src: { x1: 112, y1: 16, x2: 128, y2: 32 },
			dest: { x1: 196, y1: 90, x2: 212, y2: 106 },
		});
	});

	it('keeps reversed middle slices when middle exceeds half the texture (20 on 32x32)', () => {
		const middle = parseMiddleRect('20');
		expect(middle).not.toBeNull();
		if (!middle) return;
		const slices = computeNineSlices(
			{ x1: 0, y1: 0, x2: 200, y2: 200 },
			{ x1: 0, y1: 0, x2: 32, y2: 32 },
			middle,
		);
		expect(slices).toHaveLength(9);
		expect(slices[0]).toEqual({
			src: { x1: 0, y1: 0, x2: 20, y2: 20 },
			dest: { x1: 0, y1: 0, x2: 20, y2: 20 },
		});
		expect(slices[1]).toEqual({
			src: { x1: 20, y1: 0, x2: 12, y2: 20 },
			dest: { x1: 20, y1: 0, x2: 180, y2: 20 },
		});
		expect(slices[4]).toEqual({
			src: { x1: 20, y1: 20, x2: 12, y2: 12 },
			dest: { x1: 20, y1: 20, x2: 180, y2: 180 },
		});
		expect(slices[8]).toEqual({
			src: { x1: 12, y1: 12, x2: 32, y2: 32 },
			dest: { x1: 180, y1: 180, x2: 200, y2: 200 },
		});
	});

	it('keeps zero-width middle slices when middle equals half the texture (16 on 32x32)', () => {
		const middle = parseMiddleRect('16');
		expect(middle).not.toBeNull();
		if (!middle) return;
		const slices = computeNineSlices(
			{ x1: 0, y1: 0, x2: 200, y2: 200 },
			{ x1: 0, y1: 0, x2: 32, y2: 32 },
			middle,
		);
		expect(slices).toHaveLength(9);
		expect(slices[1]).toEqual({
			src: { x1: 16, y1: 0, x2: 16, y2: 16 },
			dest: { x1: 16, y1: 0, x2: 184, y2: 16 },
		});
		expect(slices[4]).toEqual({
			src: { x1: 16, y1: 16, x2: 16, y2: 16 },
			dest: { x1: 16, y1: 16, x2: 184, y2: 184 },
		});
	});
});

describe('wrapSliceAxis', () => {
	const span = (
		srcStart: number,
		srcLen: number,
		flip: boolean,
		destStart: number,
		destLen: number,
	) => ({
		srcStart,
		srcLen,
		flip,
		destStart,
		destLen,
	});

	it('passes an in-range span through unchanged', () => {
		expect(wrapSliceAxis(4, 12, 100, 140, 16)).toEqual([
			span(4, 8, false, 100, 40),
		]);
	});

	it('mirrors a reversed span (middle past half the texture)', () => {
		expect(wrapSliceAxis(10, 6, 0, 20, 16)).toEqual([span(6, 4, true, 0, 20)]);
	});

	it('samples one texel for a zero-width span, wrapping it into the texture', () => {
		expect(wrapSliceAxis(8, 8, 0, 5, 16)).toEqual([span(8, 1, false, 0, 5)]);
		expect(wrapSliceAxis(18, 18, 0, 5, 16)).toEqual([span(2, 1, false, 0, 5)]);
	});

	it('wraps a span past the texture end with ETC_REPEAT (middle 20 on 16px corner)', () => {
		expect(wrapSliceAxis(0, 20, 0, 20, 16)).toEqual([
			span(0, 16, false, 0, 16),
			span(0, 4, false, 16, 4),
		]);
	});

	it('wraps negative and reversed out-of-range spans', () => {
		expect(wrapSliceAxis(-4, 16, 0, 20, 16)).toEqual([
			span(12, 4, false, 0, 4),
			span(0, 16, false, 4, 16),
		]);
		expect(wrapSliceAxis(20, -4, 0, 48, 16)).toEqual([
			span(0, 4, true, 0, 8),
			span(0, 16, true, 8, 32),
			span(12, 4, true, 40, 8),
		]);
	});

	it('wraps across the whole texture, not one animation frame', () => {
		expect(wrapSliceAxis(16, 36, 0, 20, 64)).toEqual([
			span(16, 20, false, 0, 20),
		]);
	});

	it('returns nothing for an empty destination', () => {
		expect(wrapSliceAxis(0, 16, 10, 10, 16)).toEqual([]);
	});
});

describe('texture helpers and generators', () => {
	it('detects and strips texture modifiers', () => {
		expect(hasTextureModifiers('stone.png')).toBe(false);
		expect(hasTextureModifiers('stone.png^[brighten')).toBe(true);
		expect(stripTextureModifiers('stone.png^[brighten')).toBe('stone.png');
		expect(stripTextureModifiers('stone.png')).toBe('stone.png');
	});

	it('generates valid RGBA buffers for every built-in texture', () => {
		for (const spec of BUILTIN_TEXTURES) {
			expect(isBuiltinTexture(spec.name)).toBe(true);
			expect(builtinTextureSize(spec.name)).toEqual({
				width: spec.width,
				height: spec.height,
			});
			const img = generateBuiltinImage(spec.name);
			expect(img).not.toBeNull();
			expect(img?.width).toBe(spec.width);
			expect(img?.height).toBe(spec.height);
			expect(img?.rgba.length).toBe(spec.width * spec.height * 4);
		}
		expect(generateBuiltinImage('unknown.png')).toBeNull();
	});

	it('generates deterministic placeholders and multi-frame strips', () => {
		const a = generatePlaceholderImage('my_icon.png', 1);
		const b = generatePlaceholderImage('my_icon.png', 1);
		expect(a.width).toBe(64);
		expect(a.height).toBe(64);
		expect(a.rgba).toEqual(b.rgba);

		const strip = generatePlaceholderImage('my_anim.png', 2, 4);
		expect(strip.width).toBe(32);
		expect(strip.height).toBe(128);
	});
});
