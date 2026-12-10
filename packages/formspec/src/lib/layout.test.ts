import { describe, expect, it } from 'vitest';
import { textDimension } from './font';
import {
	alignedSides,
	calculateImgsize,
	dropdownListHitAt,
	editBox,
	editElementAt,
	elementAt,
	type Layout,
	layoutFormspec,
	listcolorsState,
	type Screen,
	slotAt,
	tabheaderPartAt,
	tooltipAt,
	tooltipRect,
} from './layout';
import { parseFormspec } from './parse';

const screen = (
	width: number,
	height: number,
	guiScaling = 1,
	density = 1,
): Screen => ({
	width,
	height,
	guiScaling,
	density,
});

const pad = { x: 0.05, y: 0.05 };

const must = <T>(v: T | undefined | null): T => {
	if (v === undefined || v === null) throw new Error('missing');
	return v;
};

describe('calculateImgsize', () => {
	it('uses the fixed 0.5555 inch size when the screen-based size is smaller', () => {
		// padded 1152x720: 720/15 = 48 < 0.5555*96 = 53.328
		expect(
			calculateImgsize({ width: 1280, height: 800 }, { w: 8, h: 6 }, pad, 1, 1),
		).toBeCloseTo(53.328, 5);
	});

	it('uses min(padded side)/15 on big screens, with integer division', () => {
		// padded 1728x972: 972/15 = 64 (64.8 truncated)
		expect(
			calculateImgsize(
				{ width: 1920, height: 1080 },
				{ w: 8, h: 6 },
				pad,
				1,
				1,
			),
		).toBe(64);
		expect(
			calculateImgsize(
				{ width: 1920, height: 1080 },
				{ w: 8, h: 6 },
				pad,
				1,
				1.5,
			),
		).toBe(96);
	});

	it('is limited by the space the form needs', () => {
		// fit: 720/20 = 36
		expect(
			calculateImgsize(
				{ width: 1280, height: 800 },
				{ w: 8, h: 20 },
				pad,
				1,
				1,
			),
		).toBe(36);
	});

	it('scales the fixed size with gui_scaling and density', () => {
		expect(
			calculateImgsize({ width: 1280, height: 800 }, { w: 8, h: 6 }, pad, 1, 2),
		).toBeCloseTo(106.656, 4);
		expect(
			calculateImgsize(
				{ width: 1280, height: 800 },
				{ w: 8, h: 6 },
				pad,
				1.5,
				1,
			),
		).toBeCloseTo(79.992, 3);
	});

	it('returns the fixed size for size[...,true]', () => {
		expect(
			calculateImgsize(
				{ width: 800, height: 600 },
				{ w: 30, h: 30 },
				pad,
				1,
				1,
				true,
			),
		).toBeCloseTo(53.328, 5);
	});
});

const rectOf = (l: Layout, i: number) => {
	const el = l.elements[i];
	return el && 'rect' in el ? el.rect : undefined;
};

describe('layoutFormspec', () => {
	it('centers the form and places buttons in imgsize units', () => {
		const { formspec } = parseFormspec(
			'formspec_version[2]size[8,6]button[1,1;2,1;a;A]',
		);
		const l = layoutFormspec(formspec, screen(1280, 800));
		expect(l.imgsize).toBe(53);
		// 8*53 = 424, 6*53 = 318
		expect(l.form).toEqual({ x1: 428, y1: 241, x2: 852, y2: 559 });
		expect(rectOf(l, 0)).toEqual({ x1: 481, y1: 294, x2: 587, y2: 347 });
		expect(l.font.size).toBe(16);
	});

	it('truncates fractional positions and sizes separately', () => {
		const { formspec } = parseFormspec(
			'formspec_version[2]size[8,6]button[0.3,0.7;1.55,0.8;a;A]',
		);
		const l = layoutFormspec(formspec, screen(1280, 800));
		// 0.3*53 = 15.9, 0.7*53 = 37.1, 1.55*53 = 82.15, 0.8*53 = 42.4
		expect(rectOf(l, 0)).toEqual({ x1: 443, y1: 278, x2: 525, y2: 320 });
	});

	it('applies position and anchor', () => {
		const { formspec } = parseFormspec(
			'formspec_version[2]size[4,2]position[0,1]anchor[0,1]',
		);
		const l = layoutFormspec(formspec, screen(1280, 800));
		expect(l.form).toEqual({ x1: 0, y1: 800 - 106, x2: 212, y2: 800 });
	});

	it('lays out locked forms on 800x600 and centers them', () => {
		const { formspec } = parseFormspec('formspec_version[2]size[4,2,true]');
		const l = layoutFormspec(formspec, screen(1280, 800));
		// imgsize 53: 212x106 centered in 800x600, offset by (240, 100)
		expect(l.form).toEqual({
			x1: 240 + 294,
			y1: 100 + 247,
			x2: 240 + 506,
			y2: 100 + 353,
		});
	});

	it('clips buttons to the form', () => {
		const { formspec } = parseFormspec(
			'formspec_version[2]size[2,1]button[1.5,0;2,1;a;A]',
		);
		const l = layoutFormspec(formspec, screen(1280, 800));
		const b = l.elements[0];
		if (b?.kind !== 'button') throw new Error('not a button');
		expect(b.clip.x2).toBe(l.form.x2);
		expect(b.rect.x2).toBeGreaterThan(l.form.x2);
	});

	it('scales the font with gui_scaling and density', () => {
		const { formspec } = parseFormspec('formspec_version[2]size[2,1]');
		expect(layoutFormspec(formspec, screen(1280, 800, 2)).font.size).toBe(32);
		expect(layoutFormspec(formspec, screen(1280, 800, 1.3, 1)).font.size).toBe(
			20,
		);
	});

	it('follows bgcolor for the form and fullscreen backgrounds', () => {
		const bg = (s: string) => {
			const l = layoutFormspec(
				parseFormspec(`formspec_version[3]size[2,1]${s}`).formspec,
				screen(1280, 800),
			);
			return [l.formBg, l.fullscreenBg];
		};
		expect(bg('')).toEqual([{ r: 0, g: 0, b: 0, a: 140 }, null]);
		expect(bg('bgcolor[#f00;both;#00f8]')).toEqual([
			{ r: 255, g: 0, b: 0, a: 255 },
			{ r: 0, g: 0, b: 255, a: 136 },
		]);
		expect(bg('bgcolor[;true]')).toEqual([null, { r: 0, g: 0, b: 0, a: 140 }]);
		expect(bg('bgcolor[;neither]')).toEqual([null, null]);
	});
});

describe('labels', () => {
	const layout = (s: string, version = 2) =>
		layoutFormspec(
			parseFormspec(`formspec_version[${version}]size[8,6]${s}`).formspec,
			screen(1280, 800),
		);

	it('centers each line on Y, half an imgsize apart', () => {
		const { elements, font } = layout('label[1,1;Hello\nAV]');
		const l = elements[0];
		expect(l?.kind).toBe('label');
		if (l?.kind !== 'label') return;
		// form at (428, 241), imgsize 53: y = 53 - 26.5 = 26.5 -> 26, next line + 26.5 -> 53
		expect(l.blocks.map((b) => b.rect)).toEqual([
			{
				x1: 481,
				y1: 267,
				x2: 481 + textDimension(font, 'Hello').width,
				y2: 320,
			},
			{ x1: 481, y1: 294, x2: 481 + 21, y2: 347 },
		]);
		expect(l.blocks.map((b) => [b.text, b.halign, b.valign])).toEqual([
			['Hello', 'start', 'center'],
			['AV', 'start', 'center'],
		]);
	});

	it('makes no line after a trailing newline', () => {
		const l = layout('label[1,1;a\n]').elements[0];
		expect(l?.kind === 'label' && l.blocks.length).toBe(1);
	});

	it('wraps area labels inside their rect, aligned top-left', () => {
		const l = layout('label[1,1;1,1;AV AV AV]').elements[0];
		if (l?.kind !== 'label') throw new Error('not a label');
		expect(l.blocks).toHaveLength(1);
		expect(l.blocks[0].rect).toEqual({ x1: 481, y1: 294, x2: 534, y2: 347 });
		expect(l.blocks[0].text).toBe('AV AV\nAV');
		expect([l.blocks[0].halign, l.blocks[0].valign]).toEqual([
			'start',
			'start',
		]);
	});

	it('treats a zero area as a point label', () => {
		const l = layout('label[1,1;0,0;x]').elements[0];
		expect(l?.kind === 'label' && l.blocks[0].valign).toBe('center');
	});

	it('draws labels last before formspec_version 3, in document order after', () => {
		const s = 'label[1,1;a]button[1,1;2,1;b;B]label[2,2;c]button[3,3;1,1;d;D]';
		expect(layout(s, 2).drawOrder).toEqual([1, 3, 0, 2]);
		expect(layout(s, 3).drawOrder).toEqual([0, 1, 2, 3]);
	});
});

describe('list', () => {
	const layout = (s: string, version = 3) =>
		layoutFormspec(
			parseFormspec(`formspec_version[${version}]size[8,6]${s}`).formspec,
			screen(1280, 800),
		);

	it('places imgsize slots a quarter imgsize apart', () => {
		// imgsize 53, spacing f32(53 * 0.25 + 53) = 66.25, form at 428,241
		const el = must(layout('list[a;b;1,1;3,2]').elements[0]);
		if (el.kind !== 'list') throw new Error('not a list');
		expect(el.rect).toEqual({ x1: 481, y1: 294, x2: 666, y2: 413 });
		expect(el.slots).toHaveLength(6);
		expect(el.slots[1]).toEqual({ x1: 547, y1: 294, x2: 600, y2: 347 });
		expect(el.slots[5]).toEqual({ x1: 613, y1: 360, x2: 666, y2: 413 });
	});

	it('is hit only on its slots, not the gaps between them', () => {
		const l = layout('list[a;b;1,1;3,2]');
		expect(elementAt(l, 550, 300)).toBe(0);
		expect(elementAt(l, 605, 300)).toBeNull();
		expect(editElementAt(l, 605, 300)).toBe(0);
	});

	it('finds the hovered slot as getItemIndexAtPos does, missing columns rounded down', () => {
		// Slots start at 481, 547 and 613; 547 - 481 = 66 < 66.25 picks the slot before
		const el = must(layout('list[a;b;1,1;3,2]').elements[0]);
		if (el.kind !== 'list') throw new Error('not a list');
		expect(slotAt(el, 481, 294)).toBe(0);
		expect(slotAt(el, 534, 347)).toBe(0);
		expect(slotAt(el, 547, 300)).toBeNull();
		expect(slotAt(el, 548, 300)).toBe(1);
		expect(slotAt(el, 613, 300)).toBeNull();
		expect(slotAt(el, 620, 400)).toBe(5);
		expect(slotAt(el, 540, 300)).toBeNull();
		expect(elementAt(layout('list[a;b;1,1;3,2]'), 547, 300)).toBeNull();
	});

	it('uses the default slot colours without listcolors[]', () => {
		const el = must(layout('list[a;b;1,1;1,1]').elements[0]);
		if (el.kind !== 'list') throw new Error('not a list');
		expect(el.slotColor).toEqual({ r: 128, g: 128, b: 128, a: 255 });
		expect(el.hoverColor).toEqual({ r: 192, g: 192, b: 192, a: 255 });
		expect(el.borderColor).toBeNull();
	});

	it('gives every list the final listcolors[] state, earlier lists included', () => {
		const l = layout(
			'list[a;b;1,1;1,1]listcolors[#010203;#040506;#070809]list[a;c;1,3;1,1]listcolors[#0a0b0c;bad]',
		);
		for (const i of [0, 2]) {
			const el = must(l.elements[i]);
			if (el.kind !== 'list') throw new Error('not a list');
			expect(el.slotColor).toEqual({ r: 10, g: 11, b: 12, a: 255 });
			expect(el.hoverColor).toEqual({ r: 4, g: 5, b: 6, a: 255 });
			expect(el.borderColor).toEqual({ r: 7, g: 8, b: 9, a: 255 });
		}
	});

	it('draws before labels and after boxes before formspec_version 3', () => {
		const l = layout('label[0,0;x]list[a;b;1,1;1,1]box[0,0;1,1;red]', 2);
		expect(l.drawOrder).toEqual([2, 1, 0]);
	});
});

describe('elementAt', () => {
	const layout = (s: string, version = 3) =>
		layoutFormspec(
			parseFormspec(`formspec_version[${version}]size[8,6]${s}`).formspec,
			screen(1280, 800),
		);

	it('finds a button, including its lower-right edge', () => {
		// button[1,1;2,1] covers 481..587 x 294..347
		const l = layout('button[1,1;2,1;a;A]');
		expect(elementAt(l, 481, 294)).toBe(0);
		expect(elementAt(l, 587, 347)).toBe(0);
		expect(elementAt(l, 588, 300)).toBeNull();
	});

	it('returns the topmost button, following draw order', () => {
		const s = 'button[1,1;2,1;a;A]button[1.5,1;2,1;b;B]';
		expect(elementAt(layout(s), 540, 320)).toBe(1);
		expect(elementAt(layout(s), 500, 320)).toBe(0);
	});

	it('lets labels through to the button below, in both versions', () => {
		const s = 'button[1,1;2,1;a;A]label[1,1.5;covering]';
		expect(elementAt(layout(s, 3), 490, 320)).toBe(0);
		expect(elementAt(layout(s, 2), 490, 320)).toBe(0);
		expect(elementAt(layout('label[1,1.5;alone]'), 490, 320)).toBeNull();
	});

	it('uses the clip rect, so parts outside the form do not count', () => {
		const l = layout('button[7,1;2,1;a;A]');
		expect(elementAt(l, l.form.x2 - 1, 300)).toBe(0);
		expect(elementAt(l, l.form.x2 + 1, 300)).toBeNull();
	});
});

describe('editElementAt', () => {
	const layout = (s: string) =>
		layoutFormspec(
			parseFormspec(`formspec_version[6]size[8,6]${s}`).formspec,
			screen(1280, 800),
		);

	it('grabs a point label by its text, not the unit-high line box', () => {
		const l = layout('button[1,1;2,1;a;A]label[1,1.5;covering]');
		const box = editBox(l, 1);
		const block =
			l.elements[1]?.kind === 'label' ? l.elements[1].blocks[0] : null;
		expect(box && block).toBeTruthy();
		if (!box || !block) return;
		expect(box.y2 - box.y1).toBe(l.font.lineHeight);
		expect(box.x2 - box.x1).toBe(block.rect.x2 - block.rect.x1);
		expect(box.y1).toBeGreaterThan(block.rect.y1);
		expect(editElementAt(l, box.x1 + 1, box.y1 + 1)).toBe(1);
		expect(editElementAt(l, box.x1 + 1, box.y1 - 2)).toBe(0);
	});

	it('spans every line of a multi-line point label', () => {
		const l = layout('label[1,1;one\ntwo]');
		const box = editBox(l, 0);
		const el = l.elements[0];
		if (!box || el?.kind !== 'label') throw new Error('no label');
		expect(el.blocks).toHaveLength(2);
		expect(box.y2 - box.y1).toBeLessThan(el.rect.y2 - el.rect.y1);
		expect(box.y2).toBeGreaterThan(el.blocks[1].rect.y1);
	});

	it('grabs an area label by its area', () => {
		const l = layout('label[1,1;3,2;short]');
		const el = l.elements[0];
		if (el?.kind !== 'label') throw new Error('no label');
		expect(editBox(l, 0)).toEqual(el.blocks[0].clip);
	});

	it('finds nothing outside every element', () => {
		expect(editElementAt(layout('button[1,1;2,1;a;A]'), 10, 10)).toBeNull();
	});
});

describe('alignedSides', () => {
	const layout = (s: string) =>
		layoutFormspec(
			parseFormspec(`formspec_version[6]size[8,6]${s}`).formspec,
			screen(1280, 800),
		);

	it('finds matching and opposite parallel edges when moving', () => {
		// 0: x=1..3, y=1..2; 1: x=3..5, y=1..2
		const l = layout('button[1,1;2,1;a;A]button[3,1;2,1;b;B]');
		const matches = alignedSides(l, 0, null).map((m) => [m.index, m.side]);
		expect(matches).toEqual([
			[1, 'n'],
			[0, 'n'],
			[1, 'w'],
			[0, 'e'],
			[1, 's'],
			[0, 's'],
		]);
	});

	it('checks only the resized side when resizing', () => {
		const l = layout('button[1,1;2,1;a;A]button[3,1;2,1;b;B]');
		expect(alignedSides(l, 0, 'e').map((m) => [m.index, m.side])).toEqual([
			[1, 'w'],
			[0, 'e'],
		]);
		expect(alignedSides(l, 0, 'w')).toEqual([]);
	});

	it('returns empty when no sides align', () => {
		const l = layout('button[0.5,0.5;2,1;a;A]button[3,2;2,1;b;B]');
		expect(alignedSides(l, 0, null)).toEqual([]);
	});

	it('aligns fractional start/end edges even when pixel truncation differs by 1px', () => {
		// At 1280x800, imgsize = 53: trunc(0.4*53)+trunc(4.4*53) = 21+233 = 254 != trunc(4.8*53) = 255
		const l = layout('textarea[0.4,0.4;4.4,2;a;;Text]label[4.8,1;Hi]');
		const matches = alignedSides(l, 1, null).map((m) => [m.index, m.side]);
		expect(matches).toEqual([
			[0, 'e'],
			[1, 'w'],
		]);
	});

	it('handles IEEE 754 sums (0.1 + 0.2 === 0.3) without false positives on 0.01 offsets', () => {
		const aligned = layout('button[0.1,1;0.2,1;a;A]label[0.3,2;Hi]');
		expect(
			alignedSides(aligned, 1, null).map((m) => [m.index, m.side]),
		).toEqual([
			[0, 'e'],
			[1, 'w'],
		]);
		const offByFineStep = layout('button[0.1,1;0.2,1;a;A]label[0.31,2;Hi]');
		expect(alignedSides(offByFineStep, 1, null)).toEqual([]);
	});

	it('aligns across container offsets', () => {
		const l = layout(
			'container[0.4,0.5]textarea[0,0;2.4,1;a;;Text]container_end[]label[2.8,1;Hi]',
		);
		expect(alignedSides(l, 3, null).map((m) => [m.index, m.side])).toEqual([
			[0, 'e'],
			[1, 'e'],
			[3, 'w'],
		]);
	});
});

describe('tooltips', () => {
	const layout = (s: string) =>
		layoutFormspec(
			parseFormspec(`formspec_version[6]size[12,8]${s}`).formspec,
			screen(1280, 800),
		);

	it('resolves name tooltips over area tooltips and uses default or custom colors', () => {
		const l = layout(
			'button[1,1;2,1;b1;One]tooltip[b1;On b1]tooltip[1,1;4,1;Area;#304050;#ffd27f]',
		);
		// Over b1: name tooltip wins
		const onBtn = tooltipAt(
			l,
			l.form.x1 + l.imgsize * 1.5,
			l.form.y1 + l.imgsize * 1.5,
		);
		expect(onBtn).toEqual({
			text: 'On b1',
			bgcolor: { r: 110, g: 130, b: 60, a: 255 },
			fontcolor: { r: 255, g: 255, b: 255, a: 255 },
		});
		// Right of b1, inside area tooltip: area tooltip shows with custom colors
		const onArea = tooltipAt(
			l,
			l.form.x1 + l.imgsize * 3.5,
			l.form.y1 + l.imgsize * 1.5,
		);
		expect(onArea).toEqual({
			text: 'Area',
			bgcolor: { r: 0x30, g: 0x40, b: 0x50, a: 255 },
			fontcolor: { r: 0xff, g: 0xd2, b: 0x7f, a: 255 },
		});
		// Outside both: null
		expect(tooltipAt(l, l.form.x1 + 5, l.form.y1 + 5)).toBeNull();
	});

	it('gives tooltips the listcolors[] defaults in effect where they are parsed', () => {
		const lc = 'listcolors[#111;#222;;#304050;#ffd27f]';
		const l = layout(
			`button[1,1;2,1;b1;One]tooltip[b1;Before]${lc}button[4,1;2,1;b2;Two]tooltip[b2;After]tooltip[7,1;1,1;Area]`,
		);
		const at = (x: number) =>
			tooltipAt(l, l.form.x1 + l.imgsize * x, l.form.y1 + l.imgsize * 1.5);
		expect(at(1.5)?.bgcolor).toEqual({ r: 110, g: 130, b: 60, a: 255 });
		const custom = {
			bgcolor: { r: 0x30, g: 0x40, b: 0x50, a: 255 },
			fontcolor: { r: 0xff, g: 0xd2, b: 0x7f, a: 255 },
		};
		expect(at(4.5)).toEqual({ text: 'After', ...custom });
		expect(at(7.5)).toEqual({ text: 'Area', ...custom });
		const state = listcolorsState(
			parseFormspec(`formspec_version[6]size[12,8]${lc}`).formspec.elements,
		);
		expect(state.colors.border).toBeNull();
	});

	it('positions tooltip offset by btnHeight and clamps against screen edges', () => {
		const l = layout('button[1,1;2,1;b1;One]tooltip[b1;Tooltip on Two]');
		const r = tooltipRect(l, 'Tooltip on Two', 500, 300);
		expect(r.x1).toBe(500 + l.btnHeight);
		expect(r.y1).toBe(300 + l.btnHeight);
		expect(r.x2 - r.x1).toBe(
			textDimension(l.font, 'Tooltip on Two').width + l.btnHeight,
		);
		expect(r.y2 - r.y1).toBe(
			textDimension(l.font, 'Tooltip on Two').height + 5,
		);

		// Near bottom-right corner: collision === 3
		const corner = tooltipRect(l, 'Tooltip on Two', 1260, 790);
		const w = corner.x2 - corner.x1;
		const h = corner.y2 - corner.y1;
		expect(corner.x1).toBe(1280 - w - l.btnHeight);
		expect(corner.y1).toBe(800 - 2 * h - l.btnHeight);
	});
});

describe('vertlabel and box', () => {
	it('centers vertlabel on X with one character per line and clickthrough', () => {
		const { formspec } = parseFormspec(
			'formspec_version[6]size[8,6]button[1,0.5;2,2;b;B]vertlabel[2,0.5;Hi]',
		);
		const l = layoutFormspec(formspec, screen(1280, 800));
		const vl = l.elements[1];
		expect(vl?.kind).toBe('label');
		if (vl?.kind !== 'label') return;
		// X=2 -> 2*53 = 106, centered in imgsize (53): 106 - 26 = 80
		expect(vl.rect.x1).toBe(l.form.x1 + 106 - 26);
		expect(vl.rect.x2 - vl.rect.x1).toBe(53);
		expect(vl.blocks[0].text).toBe('H\ni\n');
		// vertlabel does not block button hover
		expect(elementAt(l, l.form.x1 + 106, l.form.y1 + 35)).toBe(0);
		// editBox covers only the 2 drawn lines
		const eb = editBox(l, 1);
		expect(eb && eb.y2 - eb.y1).toBe(2 * l.font.lineHeight);
	});

	it('applies default 0x8c alpha to hex box colors, sorts box behind buttons in v2, and keeps noclip in v2', () => {
		const v2 = layoutFormspec(
			parseFormspec(
				'formspec_version[2]size[4,4]button[1,1;2,1;b;B]box[1,1;5,1;#ff0000]',
			).formspec,
			screen(1280, 800),
		);
		expect(v2.drawOrder).toEqual([1, 0]);
		const boxV2 = v2.elements[1];
		expect(boxV2?.kind).toBe('box');
		if (boxV2?.kind !== 'box') return;
		expect(boxV2.color).toEqual({ r: 255, g: 0, b: 0, a: 0x8c });
		expect(boxV2.clip.x2).toBeGreaterThan(v2.form.x2);

		const v3 = layoutFormspec(
			parseFormspec(
				'formspec_version[3]size[4,4]button[1,1;2,1;b;B]box[1,1;5,1;red]',
			).formspec,
			screen(1280, 800),
		);
		expect(v3.drawOrder).toEqual([0, 1]);
		const boxV3 = v3.elements[1];
		if (boxV3?.kind !== 'box') return;
		expect(boxV3.color).toEqual({ r: 255, g: 0, b: 0, a: 255 });
		expect(boxV3.clip.x2).toBe(v3.form.x2);
	});
});

describe('fields and focus', () => {
	it('places label above named field, scrolls overflowing default to tail, and focuses first empty editbox', () => {
		const { formspec } = parseFormspec(
			'formspec_version[6]size[12,8]field[0.5,0.8;5,0.8;f1;Title;Hello]field[6.5,0.8;5,0.8;empty;;]field[6.5,2.4;5,0.8;long;;A default text that is much longer than the field is wide]',
		);
		const l = layoutFormspec(formspec, screen(1280, 800));
		// Second field ('empty') is the first empty editbox
		expect(l.initialFocus).toBe(1);

		const f1 = l.elements[0];
		expect(f1?.kind).toBe('field');
		if (f1?.kind !== 'field') return;
		expect(f1.editable).toBe(true);
		expect(f1.labelAbove?.rect.y2).toBe(f1.rect.y1);
		expect(f1.labelAbove?.rect.y1).toBe(f1.rect.y1 - l.font.lineHeight);

		const long = l.elements[2];
		if (long?.kind !== 'field') return;
		// Scrolled left so text + '_' fits inside FrameRect
		expect(long.text.rect.x1).toBeLessThan(long.rect.x1);
		expect(long.cursorX + textDimension(l.font, '_').width).toBe(
			long.rect.x2 - 3,
		);
	});

	it('honors set_focus before the target element and treats unnamed field as plain label', () => {
		const { formspec } = parseFormspec(
			'formspec_version[6]size[12,8]set_focus[btn;true]field[0.5,0.8;5,0.8;empty;;]field[0.5,2;5,0.8;;Read label;Ignored]button[6.5,6.7;3,0.8;btn;Button]',
		);
		const l = layoutFormspec(formspec, screen(1280, 800));
		expect(l.initialFocus).toBe(3);
		const unnamed = l.elements[2];
		if (unnamed?.kind !== 'field') return;
		expect(unnamed.editable).toBe(false);
		expect(unnamed.text.text).toBe('Read label');
	});
});

describe('checkboxes', () => {
	it('centers checkbox on Y and switches icon tier with effective scale', () => {
		const fs = parseFormspec(
			'formspec_version[6]size[12,8]checkbox[0.5,1.5;cb;Checked;true]',
		).formspec;
		const gs1 = layoutFormspec(fs, screen(1280, 800, 1, 1));
		const cb1 = gs1.elements[0];
		expect(cb1?.kind).toBe('checkbox');
		if (cb1?.kind !== 'checkbox') return;
		expect(cb1.boxRect.x2 - cb1.boxRect.x1).toBe(17);
		expect(cb1.icon).toBe('builtin');
		expect(cb1.label?.rect.x1).toBe(cb1.rect.x1 + 17 + 5);

		const gs2 = layoutFormspec(fs, screen(1280, 800, 2, 1));
		const cb2 = gs2.elements[0];
		if (cb2?.kind !== 'checkbox') return;
		expect(cb2.boxRect.x2 - cb2.boxRect.x1).toBe(34);
		expect(cb2.icon).toBe('16');

		const gs3 = layoutFormspec(fs, screen(1280, 800, 2.5, 1));
		const cb3 = gs3.elements[0];
		if (cb3?.kind !== 'checkbox') return;
		expect(cb3.icon).toBe('32');

		const gs4 = layoutFormspec(fs, screen(1280, 800, 4, 1));
		const cb4 = gs4.elements[0];
		if (cb4?.kind !== 'checkbox') return;
		expect(cb4.icon).toBe('64');
	});
});

describe('textarea', () => {
	// Sheet 03a at gs1: form at 322,188, imgsize 53; the pixels below are measured from the engine shot
	const sheet =
		'formspec_version[6]size[12,8]textarea[0.5,4;5,2;area;Text area;Line one\nLine two\nLine three\nLine four\nLine five\nLine six]textarea[6.5,4;5,2;;Read-only (no name);This textarea has no name, so it is read-only and wraps its text inside the box.]';
	const layout = (src = sheet, options = {}) =>
		layoutFormspec(parseFormspec(src).formspec, screen(1280, 800), options);

	it('wraps like the engine and shows a scrollbar in the engine shot position', () => {
		const l = layout();
		const named = l.elements[0];
		if (named?.kind !== 'textarea') throw new Error('not a textarea');
		expect(named.rect).toEqual({ x1: 348, y1: 400, x2: 613, y2: 506 });
		expect(named.editable).toBe(true);
		expect(named.lines.map((b) => b.text)).toEqual([
			'Line one',
			'Line two',
			'Line three',
			'Line four',
			'Line five',
			'Line six',
		]);
		// Text starts 3px in and 1px down from the border, one font line per row
		expect(named.lines[0].rect.x1).toBe(351);
		expect(named.lines[0].rect.y1).toBe(401);
		expect(named.lines[1].rect.y1).toBe(401 + l.font.lineHeight);
		expect(named.scrollbar?.rect).toEqual({
			x1: 592,
			y1: 400,
			x2: 613,
			y2: 506,
		});
		expect(named.scrollbar?.thumb).toEqual({
			x1: 592,
			y1: 421,
			x2: 613,
			y2: 480,
		});
		expect(named.scrollbar?.max).toBe(6 * l.font.lineHeight - 104);
		expect(named.labelAbove?.rect.y2).toBe(400);
	});

	it('breaks a nameless textarea to its width, without box, cursor or scrollbar', () => {
		const l = layout();
		const readOnly = l.elements[1];
		if (readOnly?.kind !== 'textarea') throw new Error('not a textarea');
		expect(readOnly.editable).toBe(false);
		expect(readOnly.cursor).toBeNull();
		expect(readOnly.scrollbar).toBeNull();
		expect(readOnly.lines.map((b) => b.text)).toEqual([
			'This textarea has no name, so it',
			'is read-only and wraps its text',
			'inside the box.',
		]);
		expect(readOnly.lines[0].rect.x1).toBe(readOnly.rect.x1);
	});

	it('shows the label of a nameless textarea without default text as its text', () => {
		const l = layout(
			'formspec_version[6]size[12,8]textarea[0.5,4;5,2;;Only a label;]',
		);
		const t = l.elements[0];
		if (t?.kind !== 'textarea') throw new Error('not a textarea');
		expect(t.value).toBe('Only a label');
		expect(t.labelAbove).toBeNull();
	});

	it('moves the lines and the thumb with the scroll position, within the range', () => {
		const at = (pos: number) => {
			const t = layout(sheet, { scroll: new Map([[0, pos]]) }).elements[0];
			if (t?.kind !== 'textarea') throw new Error('not a textarea');
			return t;
		};
		const top = at(0);
		const moved = at(5);
		expect(moved.lines[0].rect.y1).toBe(top.lines[0].rect.y1 - 5);
		expect(moved.scrollbar?.pos).toBe(5);
		// Past the end it stops at the last position
		expect(at(500).scrollbar?.pos).toBe(10);
		expect(at(500).scrollbar?.thumb?.y2).toBe(485);
	});

	it('counts as an editbox for the initial focus, and set_focus can name it', () => {
		const text = (focus: string) =>
			`formspec_version[6]size[12,8]${focus}button[0,0;2,1;b;B]textarea[0,2;3,1;area;;Hi]textarea[0,4;3,1;;;]`;
		// The second textarea is the first empty editbox, even without a name
		expect(layout(text('')).initialFocus).toBe(2);
		expect(
			layout(
				'formspec_version[6]size[12,8]button[0,0;2,1;b;B]textarea[0,2;3,1;area;;Hi]',
			).initialFocus,
		).toBe(1);
		expect(layout(text('set_focus[area]')).initialFocus).toBe(2);
	});

	it('is found by elementAt and editElementAt', () => {
		const l = layout();
		expect(elementAt(l, 400, 450)).toBe(0);
		expect(elementAt(l, 700, 450)).toBe(1);
	});
});

describe('textlist', () => {
	// Sheet 05 at gs1: the list is 348,214 to 613,373, rows 23 px high
	const items =
		'First item,Second item,#ff8800Coloured item,Fourth item,Fifth item,Sixth item,Seventh item,Eighth item,Ninth item,Tenth item,Eleventh item';
	const layout = (tail: string, options = {}) =>
		layoutFormspec(
			parseFormspec(
				`formspec_version[6]size[12,8]textlist[0.5,0.5;5,3;tl;${items}${tail}]`,
			).formspec,
			screen(1280, 800),
			options,
		);
	const list = (tail: string, options = {}) => {
		const t = layout(tail, options).elements[0];
		if (t?.kind !== 'textlist') throw new Error('not a textlist');
		return t;
	};

	it('lays out rows of font height + 4 with the selection and scrollbar of the engine shot', () => {
		const t = list(';2;false');
		expect(t.rect).toEqual({ x1: 348, y1: 214, x2: 613, y2: 373 });
		expect(t.rowHeight).toBe(23);
		expect(t.rows.map((r) => r.text.text).slice(0, 3)).toEqual([
			'First item',
			'Second item',
			'#ff8800Coloured item',
		]);
		expect(t.rows).toHaveLength(7);
		expect(t.rows[0].rect).toEqual({ x1: 348, y1: 214, x2: 592, y2: 237 });
		expect(t.rows.map((r) => r.selected)).toEqual([
			false,
			true,
			false,
			false,
			false,
			false,
			false,
		]);
		// Text starts 6px into the row
		expect(t.rows[0].text.rect.x1).toBe(354);
		expect(t.scrollbar?.rect).toEqual({ x1: 592, y1: 214, x2: 613, y2: 373 });
		expect(t.scrollbar?.max).toBe(11 * 23 - 159);
		expect(t.clientClip).toEqual({ x1: 349, y1: 215, x2: 592, y2: 372 });
	});

	it('scrolls a selection near the end into view, and follows an explicit position', () => {
		const last = list(';11;false');
		expect(last.scrollbar?.pos).toBe(last.scrollbar?.max);
		expect(last.rows[last.rows.length - 1].selected).toBe(true);
		expect(last.rows[last.rows.length - 1].rect.y2).toBeGreaterThanOrEqual(373);
		// An index past the end selects the last row
		expect(list(';99;false').rows.some((r) => r.selected)).toBe(true);

		const moved = list(';2;false', { scroll: new Map([[0, 23 * 3]]) });
		expect(moved.rows[0].text.text).toBe('Fourth item');
		expect(moved.rows[0].rect.y1).toBe(214);
		const partway = list(';;false', { scroll: new Map([[0, 10]]) });
		expect(partway.rows[0].rect.y1).toBe(204);
	});

	it('has no scrollbar when the rows fit, and no border for transparent lists', () => {
		const l = layoutFormspec(
			parseFormspec(
				'formspec_version[6]size[12,8]textlist[6.5,0.5;5,3;tl2;Transparent,background;1;true]',
			).formspec,
			screen(1280, 800),
		);
		const t = l.elements[0];
		if (t?.kind !== 'textlist') throw new Error('not a textlist');
		expect(t.scrollbar).toBeNull();
		expect(t.transparent).toBe(true);
		expect(t.rows[0].rect.x2).toBe(t.rect.x2);
		expect(t.rows[0].selected).toBe(true);
	});

	it('shows an escaped ## as one #, and takes the focus after editboxes', () => {
		const l = layoutFormspec(
			parseFormspec(
				'formspec_version[6]size[12,8]textlist[0,0;3,2;tl;##Hash]button[4,0;2,1;b;B]',
			).formspec,
			screen(1280, 800),
		);
		const t = l.elements[0];
		if (t?.kind !== 'textlist') throw new Error('not a textlist');
		expect(t.rows[0].text.text).toBe('#Hash');
		// Rule 3 (first table) comes before rule 4 (last button)
		expect(l.initialFocus).toBe(0);
	});
});

describe('containers in layout', () => {
	const rects = (src: string) => {
		const l = layoutFormspec(
			parseFormspec(`formspec_version[6]size[8,6]${src}`).formspec,
			screen(1280, 800),
		);
		return { l, rect: (i: number) => rectOf(l, i) };
	};

	it('offsets elements by the container, nested ones add up', () => {
		const plain = rects('box[2,3;1,1;#fff]');
		const nested = rects(
			'container[1,1]container[1,2]box[0,0;1,1;#fff]container_end[]box[0,0;1,1;#fff]container_end[]box[0,0;1,1;#fff]',
		);
		const base = plain.rect(0);
		expect(base).toBeDefined();
		// Inner box lands at (2,3), the one after the inner end at (1,1), the last at (0,0)
		expect(nested.rect(2)).toEqual(base);
		const imgsize = nested.l.imgsize;
		const x0 = nested.l.form.x1;
		expect(nested.rect(4)?.x1).toBe(x0 + imgsize);
		expect(nested.rect(6)?.x1).toBe(x0);
	});

	it('ignores a stray container_end and leaves sizes alone', () => {
		const a = rects('container_end[]box[1,1;2,1;#fff]');
		const b = rects('box[1,1;2,1;#fff]');
		expect(a.rect(1)).toEqual(b.rect(0));
	});

	it('keeps the original element on offset layouts', () => {
		const { l } = rects('container[1,1]button[0,0;2,1;ok;OK]container_end[]');
		const el = l.elements[1];
		expect(el?.kind === 'button' && el.element.x).toBe(0);
	});

	it('clips what a scroll_container holds to its area and offsets like a container', () => {
		const { l, rect } = rects(
			'scroll_container[1,1;2,2;sb;vertical]box[0,0;5,1;#fff]scroll_container_end[]box[0,0;5,1;#fff]',
		);
		const c = l.elements[0];
		const area = c?.kind === 'container' ? c.area : undefined;
		expect(area).toEqual({
			x1: l.form.x1 + l.imgsize,
			y1: l.form.y1 + l.imgsize,
			x2: l.form.x1 + 3 * l.imgsize,
			y2: l.form.y1 + 3 * l.imgsize,
		});
		const inside = l.elements[1];
		expect(inside?.kind === 'box' && inside.clip).toEqual({
			x1: must(area).x1,
			y1: must(area).y1,
			x2: must(area).x2,
			y2: must(area).y2 - l.imgsize,
		});
		expect(must(rect(1)).x1).toBe(must(area).x1);
		const after = l.elements[3];
		expect(after?.kind === 'box' && after.clip.x2).toBeGreaterThan(
			must(area).x2,
		);
		expect(editBox(l, 0)).toEqual(area);
	});

	it('selects a container by the box around what it holds', () => {
		const { l } = rects(
			'container[1,1]box[0,0;1,1;#fff]box[2,1;1,1;#fff]container_end[]',
		);
		const a = rectOf(l, 1);
		const b = rectOf(l, 2);
		expect(editBox(l, 0)).toEqual({
			x1: must(a).x1,
			y1: must(a).y1,
			x2: must(b).x2,
			y2: must(b).y2,
		});
		expect(editElementAt(l, must(a).x1 + 1, must(a).y1 + 1)).toBe(1);
		const gap = Math.trunc((must(a).x2 + must(b).x1) / 2);
		expect(editElementAt(l, gap, must(a).y1 + 1)).toBeNull();
	});

	it('lays out standalone scrollbars with stateful scrollbaroptions', () => {
		const src = [
			'formspec_version[6]',
			'size[8,6]',
			'scrollbaroptions[min=10;max=200;thumbsize=20;arrows=hide]',
			'scrollbar[0,0;0.5,4;vertical;v;50]',
			'scrollbaroptions[max=50;arrows=show]',
			'scrollbar[1,0;4,0.5;horizontal;h;30]',
		].join('');
		const l = layoutFormspec(parseFormspec(src).formspec, screen(800, 600));
		const v = l.elements[1];
		const h = l.elements[3];
		expect(v?.kind).toBe('scrollbar');
		expect(h?.kind).toBe('scrollbar');
		if (v?.kind === 'scrollbar' && h?.kind === 'scrollbar') {
			expect(v.scrollbar.horizontal).toBe(false);
			expect(v.scrollbar.min).toBe(10);
			expect(v.scrollbar.max).toBe(200);
			expect(v.scrollbar.pos).toBe(50);
			expect(v.scrollbar.arrows).toBe('hide');
			expect(v.scrollbar.up).toBeNull();
			// min=10 carried forward from first scrollbaroptions, max and arrows updated
			expect(h.scrollbar.horizontal).toBe(true);
			expect(h.scrollbar.min).toBe(10);
			expect(h.scrollbar.max).toBe(50);
			expect(h.scrollbar.pos).toBe(30);
			expect(h.scrollbar.arrows).toBe('show');
			expect(h.scrollbar.up).not.toBeNull();
		}
	});

	it('scrolls a scroll_container by its linked scrollbar value and factor', () => {
		const src = [
			'formspec_version[6]',
			'size[8,6]',
			'scroll_container[1,1;3,2;sb;vertical;0.5]',
			'box[0,0;2,1;#fff]',
			'scroll_container_end[]',
			'scrollbar[5,1;0.4,2;vertical;sb;2]',
		].join('');
		const l = layoutFormspec(parseFormspec(src).formspec, screen(800, 600));
		const c = l.elements[0];
		const box = l.elements[1];
		expect(c?.kind === 'container' && c.scrollbarIndex).toBe(3);
		// pos=2, factor=0.5 -> shifted up by 1 formspec unit (1 * imgsize)
		expect(box?.kind).toBe('box');
		if (c?.kind === 'container' && box?.kind === 'box') {
			expect(box.rect.y1).toBe(must(c.area).y1 - l.imgsize);
		}
	});

	it('auto-calculates scrollbar min/max/pageSize when scroll_container sets content padding', () => {
		const src = [
			'formspec_version[6]',
			'size[8,6]',
			'scrollbaroptions[min=5;max=999]',
			'scrollbar[5,1;0.4,2;vertical;sb;0]',
			'scroll_container[1,1;3,2;sb;vertical;0.1;0.5]',
			'box[0,0;2,4;#fff]',
			'scroll_container_end[]',
		].join('');
		const l = layoutFormspec(parseFormspec(src).formspec, screen(800, 600));
		const bar = l.elements[1];
		expect(bar?.kind).toBe('scrollbar');
		if (bar?.kind === 'scrollbar') {
			// Visible height = 2, content = 4 + 0.5 padding = 4.5 -> hidden = 2.5 units -> max = ceil(2.5 / 0.1) = 25
			expect(bar.scrollbar.min).toBe(0);
			expect(bar.scrollbar.max).toBe(25);
			expect(bar.scrollbar.pageSize).toBeGreaterThan(0);
		}
	});
});

describe('tabheader', () => {
	it('places tabheader[0,0] above form top edge, unclipped, with form width and btnHeight*2 height', () => {
		const src =
			'formspec_version[6]size[8,6]tabheader[0,0;tabs;One,Two,Three;2;false;true]';
		const l = layoutFormspec(parseFormspec(src).formspec, screen(800, 600));
		const th = l.elements[0];
		expect(th?.kind).toBe('tabheader');
		if (th?.kind === 'tabheader') {
			expect(th.rect.x1).toBe(l.form.x1);
			expect(th.rect.x2).toBe(l.form.x2);
			expect(th.rect.y2).toBe(l.form.y1);
			expect(th.rect.y1).toBe(l.form.y1 - l.btnHeight * 2);
			expect(th.clip).toEqual(th.rect);
			expect(th.activeIndex).toBe(1);
			expect(th.tabs.length).toBe(3);
			expect(th.tabs[1].active).toBe(true);
			expect(th.scrollLeft).toBeNull();
			expect(th.drawBorder).toBe(true);
			// Hit-testing works above the form top edge
			const t0 = th.tabs[0].rect;
			expect(elementAt(l, t0.x1 + 4, t0.y1 + 4)).toBe(0);
			expect(tabheaderPartAt(th, t0.x1 + 4, t0.y1 + 4)).toEqual({
				kind: 'tab',
				index: 0,
			});
		}
	});

	it('positions tabheader with explicit W,H inside the formspec with Y as bottom edge', () => {
		const src =
			'formspec_version[6]size[12,8]tabheader[0.5,5;7,0.7;inner;One,Two;1;true;false]';
		const l = layoutFormspec(parseFormspec(src).formspec, screen(1280, 800));
		const th = l.elements[0];
		expect(th?.kind).toBe('tabheader');
		if (th?.kind === 'tabheader') {
			const h = Math.trunc(Math.fround(0.7 * l.imgsize));
			const w = Math.trunc(Math.fround(7 * l.imgsize));
			expect(th.rect.y2).toBe(
				l.form.y1 + Math.trunc(Math.fround(5 * l.imgsize)),
			);
			expect(th.rect.y1).toBe(th.rect.y2 - h);
			expect(th.rect.x2 - th.rect.x1).toBe(w);
			expect(th.drawBorder).toBe(false);
		}
	});

	it('shows scroll buttons when tabs overflow and respects activeTab/tabScroll overrides', () => {
		const caps = Array.from({ length: 12 }, (_, i) => `Section ${i + 1}`).join(
			',',
		);
		const src = `formspec_version[6]size[6,4]tabheader[0,0;many;${caps};1]`;
		const fs = parseFormspec(src).formspec;
		const l1 = layoutFormspec(fs, screen(800, 600));
		const th1 = l1.elements[0];
		expect(th1?.kind).toBe('tabheader');
		if (th1?.kind === 'tabheader') {
			expect(th1.scrollLeft).not.toBeNull();
			expect(th1.scrollLeft?.enabled).toBe(false);
			expect(th1.scrollRight?.enabled).toBe(true);
		}
		const l2 = layoutFormspec(fs, screen(800, 600), {
			activeTab: new Map([[0, 5]]),
			tabScroll: new Map([[0, 3]]),
		});
		const th2 = l2.elements[0];
		if (th2?.kind === 'tabheader') {
			expect(th2.activeIndex).toBe(5);
			expect(th2.scrollIndex).toBe(3);
			expect(th2.scrollLeft?.enabled).toBe(true);
		}
	});
});

describe('dropdown', () => {
	it('defaults height to 1 unit when only W is given and resolves selection', () => {
		const src =
			'formspec_version[6]size[8,6]dropdown[1,1;3;dd;One,Two,Three;2]';
		const l = layoutFormspec(parseFormspec(src).formspec, screen(800, 600));
		const dd = l.elements[0];
		expect(dd?.kind).toBe('dropdown');
		if (dd?.kind === 'dropdown') {
			expect(dd.rect.x2 - dd.rect.x1).toBe(
				Math.trunc(Math.fround(3 * l.imgsize)),
			);
			expect(dd.rect.y2 - dd.rect.y1).toBe(l.imgsize);
			expect(dd.selectedIndex).toBe(1);
			expect(dd.text.text).toBe('Two');
			expect(dd.list).toBeNull();
			expect(elementAt(l, dd.rect.x1 + 5, dd.rect.y1 + 5)).toBe(0);
		}
	});

	it('treats selected_idx=0 as no selection and supports open popup list with scrollbar', () => {
		const items = Array.from({ length: 8 }, (_, i) => `Item ${i + 1}`).join(
			',',
		);
		const src = `formspec_version[6]size[8,6]dropdown[1,1;3,0.8;dd;${items};0]`;
		const fs = parseFormspec(src).formspec;
		const closed = layoutFormspec(fs, screen(800, 600));
		const d0 = closed.elements[0];
		expect(d0?.kind === 'dropdown' && d0.selectedIndex).toBe(-1);
		expect(d0?.kind === 'dropdown' && d0.text.text).toBe('');

		const opened = layoutFormspec(fs, screen(800, 600), {
			openDropdown: 0,
			dropdownSelected: new Map([[0, 2]]),
			dropdownHoveredRow: 3,
		});
		const d1 = opened.elements[0];
		expect(d1?.kind).toBe('dropdown');
		if (d1?.kind === 'dropdown') {
			expect(d1.selectedIndex).toBe(2);
			expect(d1.text.text).toBe('Item 3');
			expect(d1.list).not.toBeNull();
			if (d1.list) {
				expect(d1.list.rect.y1).toBe(d1.rect.y2);
				expect(d1.list.rows.length).toBe(5);
				expect(d1.list.rows[3].highlighted).toBe(true);
				expect(d1.list.scrollbar).not.toBeNull();
				const r1 = d1.list.rows[1].rect;
				expect(dropdownListHitAt(d1.list, r1.x1 + 5, r1.y1 + 5)).toEqual({
					kind: 'row',
					index: 1,
				});
			}
		}
	});

	it('flips popup list above when it would overflow the bottom of the screen', () => {
		const src =
			'formspec_version[6]size[8,6]position[0.5,1]anchor[0.5,1]dropdown[1,5;3,1;dd;A,B,C,D,E;1]';
		const l = layoutFormspec(parseFormspec(src).formspec, screen(800, 600), {
			openDropdown: 0,
		});
		const dd = l.elements[0];
		expect(dd?.kind).toBe('dropdown');
		if (dd?.kind === 'dropdown' && dd.list) {
			expect(dd.list.rect.y2).toBe(dd.rect.y1);
		}
	});
});

describe('image, background, animated_image, and image_button', () => {
	it('places backgrounds behind all elements in both v2 and v6, and puts v2 images over buttons', () => {
		const v6 = layoutFormspec(
			parseFormspec(
				'formspec_version[6]size[12,8]button[1,1;2,1;b;B]image[1,1;2,2;a.png]background[0,0;12,8;bg.png;true]',
			).formspec,
			screen(1280, 800),
		);
		// background (index 2) draws first, then button (0), then image (1)
		expect(v6.drawOrder).toEqual([2, 0, 1]);

		const v2 = layoutFormspec(
			parseFormspec(
				'formspec_version[2]size[12,8]image[6,0.5;2,2;a.png]button[6.5,1;3,1;b3;B]box[7,1.2;2,1.5;#ff000080]background[0,0;12,8;bg.png;true]',
			).formspec,
			screen(1280, 800),
		);
		// background (3), box (2), button (1), image (0)
		expect(v2.drawOrder).toEqual([3, 2, 1, 0]);
	});

	it('applies auto_clip offset on background and preserves pixel size on 2-arg image', () => {
		const src = [
			'formspec_version[6]',
			'size[12,8]',
			'background[0.5,1;12,8;bg.png;true]',
			'image[1,1;custom.png]',
		].join('\n');
		const l = layoutFormspec(parseFormspec(src).formspec, screen(1280, 800), {
			textureSize: (name) =>
				name === 'custom.png' ? { width: 48, height: 32 } : null,
		});
		const bg = l.elements[0];
		expect(bg?.kind).toBe('background');
		if (bg?.kind === 'background') {
			const ox = Math.trunc(Math.fround(0.5 * l.imgsize));
			const oy = Math.trunc(Math.fround(1 * l.imgsize));
			expect(bg.rect).toEqual({
				x1: l.form.x1 + ox,
				y1: l.form.y1 + oy,
				x2: l.form.x2 - ox,
				y2: l.form.y2 - oy,
			});
		}
		const img = l.elements[1];
		expect(img?.kind).toBe('image');
		if (img?.kind === 'image') {
			expect(img.rect.x2 - img.rect.x1).toBe(48);
			expect(img.rect.y2 - img.rect.y1).toBe(32);
		}
	});

	it('treats image and animated_image as click-through while image_button is interactive and supports noclip', () => {
		const src = [
			'formspec_version[6]',
			'size[8,6]',
			'image[1,1;2,2;preview_1.png]',
			'animated_image[1,3;2,1;anim;preview_anim.png;4;200;2]',
			'image_button[7,1;3,1;preview_1.png;ib;Go;true;false;preview_2.png]',
		].join('\n');
		const l = layoutFormspec(parseFormspec(src).formspec, screen(1280, 800));
		const img = l.elements[0];
		const anim = l.elements[1];
		const ib = l.elements[2];
		expect(img?.kind).toBe('image');
		expect(anim?.kind).toBe('animated_image');
		expect(ib?.kind).toBe('image_button');
		if (
			img?.kind === 'image' &&
			anim?.kind === 'animated_image' &&
			ib?.kind === 'image_button'
		) {
			// Click-through in View mode
			expect(elementAt(l, img.rect.x1 + 5, img.rect.y1 + 5)).toBeNull();
			expect(elementAt(l, anim.rect.x1 + 5, anim.rect.y1 + 5)).toBeNull();
			expect(anim.frameIndex).toBe(1);
			// noclip allows image_button to extend past form.x2
			expect(ib.clip.x2).toBeGreaterThan(l.form.x2);
			expect(ib.drawBorder).toBe(false);
			expect(elementAt(l, ib.rect.x2 - 2, ib.rect.y1 + 5)).toBe(2);
			expect(l.initialFocus).toBe(2);
		}
	});
});
