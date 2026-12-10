import { describe, expect, it } from 'vitest';
import {
	allowCloseEdit,
	appendElementEdit,
	applyEdit,
	associatedFieldFlags,
	associatedTooltips,
	bgcolorEdit,
	blockOf,
	containerStructure,
	duplicateNames,
	ELEMENT_DEFAULTS,
	elementEdit,
	elementRange,
	fieldFlagEdits,
	fieldFlagValue,
	formResizeSides,
	geomRange,
	groupEdit,
	headerEdit,
	listcolorsEdit,
	mapElementStart,
	mapOffset,
	mergeEdits,
	moveBlockEdit,
	moveElementEdit,
	moveStepEdit,
	positionRange,
	referencedTextures,
	resizeBox,
	resizeFormSize,
	resizeListGeom,
	selectionBlock,
	siblingBlock,
	slotsToUnits,
	snap,
	ungroupEdit,
	unitsToSlots,
} from './edit';
import { parseFormspec } from './parse';
import { formatNumber, serializeElement } from './serialize';

const must = <T>(v: T | undefined | null): T => {
	if (v === undefined || v === null) throw new Error('missing');
	return v;
};

describe('snap', () => {
	it('rounds to the step, leaving float noise for formatNumber', () => {
		expect(formatNumber(snap(1.26, 0.1))).toBe('1.3');
		expect(formatNumber(snap(1.264, 0.01))).toBe('1.26');
		expect(formatNumber(snap(-0.04, 0.1))).toBe('0');
	});
});

describe('source ranges', () => {
	const src =
		'formspec_version[6]size[8,6]\n  button[ 1 ,2;3,1;b;Hi]\nlabel[4,5;a;b]';
	const { ranges } = parseFormspec(src);

	it('finds each element without the whitespace before it', () => {
		const [button, label] = ranges.map((r) => elementRange(src, r));
		expect(src.slice(button.start, button.end)).toBe('button[ 1 ,2;3,1;b;Hi]');
		expect(src.slice(label.start, label.end)).toBe('label[4,5;a;b]');
	});

	it('finds the X,Y argument, keeping the rest of the element as written', () => {
		const pos = positionRange(src, ranges[0]);
		if (!pos) throw new Error('no position');
		expect(src.slice(pos.start, pos.end)).toBe(' 1 ,2');
		const moved = `${src.slice(0, pos.start)}1.5,2.5${src.slice(pos.end)}`;
		expect(parseFormspec(moved).formspec.elements[0]).toMatchObject({
			x: 1.5,
			y: 2.5,
			label: 'Hi',
		});
	});

	it('finds the X,Y;W,H arguments, keeping the rest of the element as written', () => {
		const geom = geomRange(src, ranges[0]);
		if (!geom) throw new Error('no geom');
		expect(src.slice(geom.start, geom.end)).toBe(' 1 ,2;3,1');
		const resized = `${src.slice(0, geom.start)}0.5,1.5;4,1.2${src.slice(geom.end)}`;
		expect(parseFormspec(resized).formspec.elements[0]).toMatchObject({
			x: 0.5,
			y: 1.5,
			w: 4,
			h: 1.2,
			label: 'Hi',
		});
	});

	it('finds the geometry of a scroll_container, keeping its other arguments', () => {
		const text = 'scroll_container[1,2;3,4;sb;vertical;0.5]';
		const r = parseFormspec(`formspec_version[6]${text}`);
		const geom = geomRange(`formspec_version[6]${text}`, r.ranges[0]);
		if (!geom) throw new Error('no geom');
		const full = `formspec_version[6]${text}`;
		const resized = `${full.slice(0, geom.start)}1,2;5,6${full.slice(geom.end)}`;
		expect(parseFormspec(resized).formspec.elements[0]).toMatchObject({
			x: 1,
			y: 2,
			scroll: { w: 5, h: 6, scrollbar: 'sb', factor: '0.5' },
		});
	});
});

describe('list[] geometry', () => {
	it('finds X,Y and W,H after the location and list name', () => {
		const src = 'formspec_version[6]list[nodemeta:1,2,3;a\\;b;1,2;8,4;0]';
		const r = parseFormspec(src).ranges[0];
		const pos = must(positionRange(src, r, 2));
		expect(src.slice(pos.start, pos.end)).toBe('1,2');
		const geom = must(geomRange(src, r, 2));
		expect(src.slice(geom.start, geom.end)).toBe('1,2;8,4');
		expect(positionRange('formspec_version[6]list[a]', r, 2)).toBeNull();
	});

	it('converts between slot counts and formspec units', () => {
		expect(slotsToUnits(1)).toBe(1);
		expect(slotsToUnits(8)).toBe(9.75);
		expect(unitsToSlots(9.75)).toBe(8);
		expect(unitsToSlots(9.1)).toBe(7);
		expect(unitsToSlots(0.1)).toBe(1);
	});

	it('resizes by whole slots, holding the opposite edge on n and w', () => {
		const start = { x: 1, y: 1, w: slotsToUnits(4), h: slotsToUnits(2) };
		expect(resizeListGeom(start, { ...start, w: 6.4 }, 'e')).toEqual({
			x: 1,
			y: 1,
			w: 5,
			h: 2,
		});
		const g = resizeListGeom(start, { ...start, x: -0.2, w: 6 }, 'w');
		expect(g.w).toBe(5);
		expect(formatNumber(g.x)).toBe('-0.25');
		const n = resizeListGeom(start, { ...start, y: 2, h: 1.25 }, 'n');
		expect(n).toEqual({ x: 1, y: 2.25, w: 4, h: 1 });
	});

	it('ungroups a list by moving its X,Y, not its location', () => {
		const head = 'formspec_version[6]size[8,6]';
		const src = `${head}container[1,2]list[current_player;main;0,0;8,4]container_end[]`;
		const parsed = parseFormspec(src);
		const structure = containerStructure(parsed.formspec.elements);
		const edit = must(ungroupEdit(src, parsed, structure, 0));
		expect(applyEdit(src, edit).slice(head.length)).toBe(
			'list[current_player;main;1,2;8,4]',
		);
	});
});

describe('resizeBox', () => {
	const box = { x: 1, y: 2, w: 3, h: 1 };
	const fmt = (b: typeof box) => ({
		x: Number(formatNumber(b.x)),
		y: Number(formatNumber(b.y)),
		w: Number(formatNumber(b.w)),
		h: Number(formatNumber(b.h)),
	});

	it('resizes east and south edges and clamps to step', () => {
		expect(fmt(resizeBox(box, 'e', 0.44, 0, 0.1))).toEqual({
			x: 1,
			y: 2,
			w: 3.4,
			h: 1,
		});
		expect(fmt(resizeBox(box, 's', 0, -5, 0.1))).toEqual({
			x: 1,
			y: 2,
			w: 3,
			h: 0.1,
		});
	});

	it('resizes west and north edges while anchoring the opposite edge', () => {
		expect(fmt(resizeBox(box, 'w', -0.5, 0, 0.1))).toEqual({
			x: 0.5,
			y: 2,
			w: 3.5,
			h: 1,
		});
		expect(fmt(resizeBox(box, 'w', 10, 0, 0.1))).toEqual({
			x: 3.9,
			y: 2,
			w: 0.1,
			h: 1,
		});
		expect(fmt(resizeBox(box, 'n', 0, 0.3, 0.1))).toEqual({
			x: 1,
			y: 2.3,
			w: 3,
			h: 0.7,
		});
		expect(fmt(resizeBox(box, 'n', 0, 5, 0.1))).toEqual({
			x: 1,
			y: 2.9,
			w: 3,
			h: 0.1,
		});
	});
});

describe('formResizeSides', () => {
	it('omits sides pinned by anchor', () => {
		expect(formResizeSides({ x: 0.5, y: 0.5 })).toEqual(['n', 'e', 's', 'w']);
		expect(formResizeSides({ x: 0, y: 0 })).toEqual(['e', 's']);
		expect(formResizeSides({ x: 1, y: 1 })).toEqual(['n', 'w']);
		expect(formResizeSides({ x: 0, y: 0.5 })).toEqual(['n', 'e', 's']);
	});
});

describe('resizeFormSize', () => {
	const size = { w: 8, h: 6 };
	const fmt = (s: typeof size) => ({
		w: Number(formatNumber(s.w)),
		h: Number(formatNumber(s.h)),
	});

	it('tracks the dragged edge under default center anchor', () => {
		const center = { x: 0.5, y: 0.5 };
		expect(fmt(resizeFormSize(size, 'e', 0.5, 0, center, 0.1))).toEqual({
			w: 9,
			h: 6,
		});
		expect(fmt(resizeFormSize(size, 'w', -0.5, 0, center, 0.1))).toEqual({
			w: 9,
			h: 6,
		});
		expect(fmt(resizeFormSize(size, 's', 0, 0.25, center, 0.1))).toEqual({
			w: 8,
			h: 6.5,
		});
		expect(fmt(resizeFormSize(size, 'n', 0, -0.25, center, 0.1))).toEqual({
			w: 8,
			h: 6.5,
		});
	});

	it('tracks 1:1 on edge anchors and leaves pinned sides unchanged', () => {
		const topLeft = { x: 0, y: 0 };
		expect(fmt(resizeFormSize(size, 'e', 1.2, 0, topLeft, 0.1))).toEqual({
			w: 9.2,
			h: 6,
		});
		expect(fmt(resizeFormSize(size, 's', 0, -0.5, topLeft, 0.1))).toEqual({
			w: 8,
			h: 5.5,
		});
		expect(fmt(resizeFormSize(size, 'w', -1, 0, topLeft, 0.1))).toEqual(size);
		expect(fmt(resizeFormSize(size, 'n', 0, -1, topLeft, 0.1))).toEqual(size);

		const bottomRight = { x: 1, y: 1 };
		expect(fmt(resizeFormSize(size, 'w', -0.5, 0, bottomRight, 0.1))).toEqual({
			w: 8.5,
			h: 6,
		});
		expect(fmt(resizeFormSize(size, 'n', 0, 0.4, bottomRight, 0.1))).toEqual({
			w: 8,
			h: 5.6,
		});
		expect(fmt(resizeFormSize(size, 'e', 1, 0, bottomRight, 0.1))).toEqual(
			size,
		);
		expect(fmt(resizeFormSize(size, 's', 0, 1, bottomRight, 0.1))).toEqual(
			size,
		);
	});

	it('supports fine snapping and clamps to minimum step', () => {
		const center = { x: 0.5, y: 0.5 };
		expect(fmt(resizeFormSize(size, 'e', 0.123, 0, center, 0.01))).toEqual({
			w: 8.25,
			h: 6,
		});
		expect(fmt(resizeFormSize(size, 'e', -10, 0, center, 0.1))).toEqual({
			w: 0.1,
			h: 6,
		});
		expect(fmt(resizeFormSize(size, 'n', 0, 10, center, 0.01))).toEqual({
			w: 8,
			h: 0.01,
		});
	});
});

describe('header edits', () => {
	const edit = (
		src: string,
		key: Parameters<typeof headerEdit>[2],
		text: string | null,
	) => {
		const e = headerEdit(src, parseFormspec(src), key, text);
		return e ? applyEdit(src, e) : src;
	};
	const multi =
		'formspec_version[6]\nsize[ 8, 6 ]\nanchor[0,0]\nbutton[1,1;2,1;a;A]';

	it('replaces an element, leaving the rest as written', () => {
		expect(edit(multi, 'size', 'size[10,7]')).toBe(
			'formspec_version[6]\nsize[10,7]\nanchor[0,0]\nbutton[1,1;2,1;a;A]',
		);
	});

	it('inserts a missing element after the ones the engine reads before it', () => {
		expect(edit(multi, 'position', 'position[0,0]')).toBe(
			'formspec_version[6]\nsize[ 8, 6 ]\nposition[0,0]\nanchor[0,0]\nbutton[1,1;2,1;a;A]',
		);
		expect(edit(multi, 'padding', 'padding[0,0]')).toBe(
			'formspec_version[6]\nsize[ 8, 6 ]\nanchor[0,0]\npadding[0,0]\nbutton[1,1;2,1;a;A]',
		);
	});

	it('puts formspec_version first, keeping a one-line source on one line', () => {
		expect(
			edit('  size[8,6]button[1,1;2,1;a;A]', 'version', 'formspec_version[6]'),
		).toBe('  formspec_version[6]size[8,6]button[1,1;2,1;a;A]');
		expect(edit('', 'size', 'size[8,6]')).toBe('size[8,6]');
	});

	it('removes an element with its line', () => {
		expect(edit(multi, 'anchor', null)).toBe(
			'formspec_version[6]\nsize[ 8, 6 ]\nbutton[1,1;2,1;a;A]',
		);
		expect(edit(multi, 'version', null)).toBe(
			'size[ 8, 6 ]\nanchor[0,0]\nbutton[1,1;2,1;a;A]',
		);
		expect(edit(multi, 'position', null)).toBe(multi);
	});

	it('round-trips through the parser', () => {
		const out = edit(multi, 'position', 'position[0.25,1]');
		expect(parseFormspec(out).formspec.header).toMatchObject({
			version: 6,
			size: { w: 8, h: 6 },
			position: { x: 0.25, y: 1 },
			anchor: { x: 0, y: 0 },
		});
	});
});

describe('listcolors edits', () => {
	const edit = (src: string, text: string | null) => {
		const e = listcolorsEdit(src, parseFormspec(src), text);
		return e ? applyEdit(src, e) : src;
	};

	it('adds one after the header, changes the last one, removes it', () => {
		const src = 'formspec_version[6]\nsize[8,6]\ntooltip[1,1;1,1;x]';
		const added = edit(src, 'listcolors[#111;#222]');
		expect(added).toBe(
			'formspec_version[6]\nsize[8,6]\nlistcolors[#111;#222]\ntooltip[1,1;1,1;x]',
		);
		expect(edit(added, 'listcolors[#333;#444;#555]')).toBe(
			'formspec_version[6]\nsize[8,6]\nlistcolors[#333;#444;#555]\ntooltip[1,1;1,1;x]',
		);
		expect(edit(added, null)).toBe(src);
	});
});

describe('bgcolor edits', () => {
	const edit = (src: string, text: string | null) => {
		const e = bgcolorEdit(src, parseFormspec(src), text);
		return e ? applyEdit(src, e) : src;
	};

	it('adds one after the header, changes the last one, removes it', () => {
		const src = 'formspec_version[6]\nsize[8,6]\nlabel[1,1;x]';
		const added = edit(src, 'bgcolor[#f00]');
		expect(added).toBe(
			'formspec_version[6]\nsize[8,6]\nbgcolor[#f00]\nlabel[1,1;x]',
		);
		expect(edit(`${added}bgcolor[#0f0]`, 'bgcolor[#00f;true]')).toBe(
			'formspec_version[6]\nsize[8,6]\nbgcolor[#f00]\nlabel[1,1;x]bgcolor[#00f;true]',
		);
		expect(edit(added, null)).toBe(src);
	});
});

describe('mapOffset', () => {
	const src = 'size[8,6]\nlabel[1,1;a]\nbutton[1,2;2,1;b;B]';
	const at = src.indexOf('button');

	it('follows an element when text before it changes', () => {
		expect(
			mapOffset(src, src.replace('label[1,1;a]', 'label[1,1;abc]'), at),
		).toBe(at + 2);
		expect(mapOffset(src, src.replace('size[8,6]', ''), at)).toBe(at - 9);
	});

	it('stays put when text after or inside it changes', () => {
		expect(mapOffset(src, `${src}\nlabel[0,0;z]`, at)).toBe(at);
		expect(mapOffset(src, src.replace('button[1,2', 'button[3,2'), at)).toBe(
			at,
		);
	});

	it('gives null when the change covers it', () => {
		expect(mapOffset(src, src.replace('\nbutton', '\nbutton_exit'), at)).toBe(
			at,
		);
		expect(
			mapOffset(src, src.replace('label[1,1;a]\nbutton', 'x'), at),
		).toBeNull();
	});
});

describe('mapElementStart', () => {
	const src = 'size[8,6]\nfield[1,1;3,1;n;L;]\nlabel[1,3;a]';
	const at = src.indexOf('field');
	const range = { start: at, end: src.indexOf('\nlabel') };

	it('keeps the start when the type name changes', () => {
		expect(
			mapElementStart(src, src.replace('field[', 'textarea['), range),
		).toEqual([at]);
		expect(
			mapElementStart(src, src.replace('field[', 'pwdfield['), range),
		).toEqual([at + 3, at]);
	});

	it('prefers the shifted start when an element is inserted before it', () => {
		const after = src.replace('\nfield', '\nbutton[0,0;1,1;b;B]\nfield');
		expect(mapElementStart(src, after, range)[0]).toBe(after.indexOf('field'));
	});

	it('gives nothing when the change reaches past the element', () => {
		expect(
			mapElementStart(
				src,
				src.replace('field[1,1;3,1;n;L;]\nlabel', 'x'),
				range,
			),
		).toEqual([]);
	});
});

describe('elementEdit and moveElementEdit', () => {
	const src =
		'formspec_version[6]\nsize[8,6]\nbutton[1,1;2,1;a;A]\nlabel[1,3;Hello]\nbutton_exit[1,4;2,1;q;Quit]';

	it('replaces one element in place or removes it when null', () => {
		const e = elementEdit(
			src,
			parseFormspec(src),
			1,
			'label[1,3;2,1;Area label]',
		);
		if (!e) throw new Error('no edit');
		expect(applyEdit(src, e)).toBe(
			'formspec_version[6]\nsize[8,6]\nbutton[1,1;2,1;a;A]\nlabel[1,3;2,1;Area label]\nbutton_exit[1,4;2,1;q;Quit]',
		);
		const del = elementEdit(src, parseFormspec(src), 1, null);
		if (!del) throw new Error('no delete edit');
		expect(applyEdit(src, del)).toBe(
			'formspec_version[6]\nsize[8,6]\nbutton[1,1;2,1;a;A]\nbutton_exit[1,4;2,1;q;Quit]',
		);
	});

	it('reorders elements while preserving separators', () => {
		const down = moveElementEdit(src, parseFormspec(src), 0, 1);
		if (!down) throw new Error('no edit');
		const afterDown = applyEdit(src, down);
		expect(afterDown).toBe(
			'formspec_version[6]\nsize[8,6]\nlabel[1,3;Hello]\nbutton[1,1;2,1;a;A]\nbutton_exit[1,4;2,1;q;Quit]',
		);
		const up = moveElementEdit(afterDown, parseFormspec(afterDown), 2, 0);
		if (!up) throw new Error('no edit');
		expect(applyEdit(afterDown, up)).toBe(
			'formspec_version[6]\nsize[8,6]\nbutton_exit[1,4;2,1;q;Quit]\nlabel[1,3;Hello]\nbutton[1,1;2,1;a;A]',
		);
	});

	it('appends default elements at the bottom of the formspec', () => {
		const def = ELEMENT_DEFAULTS[0];
		const edit = appendElementEdit(
			src,
			parseFormspec(src),
			serializeElement(def.element),
		);
		expect(applyEdit(src, edit)).toBe(
			`${src}\nbutton[1,1;3,0.8;button;Button]`,
		);
		const emptyHeader = 'formspec_version[6]\nsize[8,6]';
		const labelDef = ELEMENT_DEFAULTS.find((d) => d.key === 'label');
		if (!labelDef) throw new Error('missing label default');
		const firstEdit = appendElementEdit(
			emptyHeader,
			parseFormspec(emptyHeader),
			serializeElement(labelDef.element),
		);
		expect(applyEdit(emptyHeader, firstEdit)).toBe(
			'formspec_version[6]\nsize[8,6]\nlabel[1,1;Label]',
		);
	});
});

describe('ELEMENT_DEFAULTS', () => {
	it('parses back to the element it was serialized from, with no diagnostics', () => {
		for (const def of ELEMENT_DEFAULTS) {
			const src = `formspec_version[6]\nsize[8,6]\n${serializeElement(def.element)}`;
			const { formspec, diagnostics } = parseFormspec(src);
			expect(diagnostics, def.key).toEqual([]);
			expect(formspec.elements, def.key).toEqual([def.element]);
		}
	});
});

describe('duplicateNames', () => {
	it('flags names shared by two or more elements and ignores tooltips and empty names', () => {
		const src = [
			'formspec_version[6]',
			'size[8,6]',
			'button[0,0;2,1;dup;A]',
			'button_url[0,1;2,1;dup;B;https://example.com]',
			'button_exit[0,2;2,1;uniq;E]',
			'button[0,3;2,1;;No name]',
			'button[0,4;2,1;;Also no name]',
			'tooltip[uniq;Does not conflict with button]',
		].join('\n');
		const { formspec } = parseFormspec(src);
		expect([...duplicateNames(formspec.elements)]).toEqual(['dup']);
	});
});

describe('associatedTooltips and mergeEdits', () => {
	it('links name tooltips to named elements, area tooltips to sized unnamed elements, and leaves orphans visible', () => {
		const src = [
			'formspec_version[6]',
			'size[10,8]',
			'button[0.5,0.5;2,1;b1;One]',
			'label[0.5,2;3,1;Area label]',
			'label[0.5,4;Point label]',
			'box[4,2;2,2;#fff4]',
			'checkbox[4,5;cb1;Check;true]',
			'tooltip[b1;Button tip]',
			'tooltip[cb1;Checkbox tip]',
			'tooltip[0.5,2;3,1;Label tip]',
			'tooltip[4,2;2,2;Box tip]',
			'tooltip[0.5,0.5;2,1;Standalone over button]',
			'tooltip[missing;Orphan tip]',
		].join('\n');
		const { formspec } = parseFormspec(src);
		const assoc = associatedTooltips(formspec.elements);
		expect(assoc.byOwner.get(0)).toBe(5);
		expect(assoc.byOwner.get(1)).toBe(7);
		expect(assoc.byOwner.has(2)).toBe(false);
		expect(assoc.byOwner.get(3)).toBe(8);
		expect(assoc.byOwner.get(4)).toBe(6);
		expect([...assoc.hidden].sort((a, b) => a - b)).toEqual([5, 6, 7, 8]);
	});

	it('links tooltips to textareas and textlists, by name or by area when nameless', () => {
		const src = [
			'formspec_version[6]',
			'size[10,8]',
			'textarea[0.5,0.5;3,2;notes;;Text]',
			'textarea[0.5,3;3,2;;;Read only]',
			'textlist[4,0.5;3,2;tl;A,B]',
			'tooltip[notes;Notes tip]',
			'tooltip[0.5,3;3,2;Read only tip]',
			'tooltip[tl;List tip]',
		].join('\n');
		const { formspec } = parseFormspec(src);
		const assoc = associatedTooltips(formspec.elements);
		expect(assoc.byOwner.get(0)).toBe(3);
		expect(assoc.byOwner.get(1)).toBe(4);
		expect(assoc.byOwner.get(2)).toBe(5);
	});

	it('merges non-overlapping edits into one enclosing SourceEdit', () => {
		const src = 'size[8,6]\nlabel[1,1;2,1;Hi]\ntooltip[1,1;2,1;Tip]';
		const parsed = parseFormspec(src);
		const e1 = elementEdit(src, parsed, 0, 'label[2,3;2,1;Hi]');
		const e2 = elementEdit(src, parsed, 1, 'tooltip[2,3;2,1;Tip]');
		if (!e1 || !e2) throw new Error('missing edits');
		const merged = mergeEdits(src, [e2, e1]);
		if (!merged) throw new Error('missing merged');
		expect(applyEdit(src, merged)).toBe(
			'size[8,6]\nlabel[2,3;2,1;Hi]\ntooltip[2,3;2,1;Tip]',
		);
	});
});

describe('containers', () => {
	const src =
		'formspec_version[6]size[8,6]label[0,0;a]container[1,1]label[0,0;b]container[1,1]label[0,0;c]container_end[]container_end[]label[0,0;d]';
	const parsed = parseFormspec(src);
	const els = parsed.formspec.elements;
	const structure = containerStructure(els);
	// 0 a, 1 container, 2 b, 3 container, 4 c, 5 end, 6 end, 7 d

	it('finds nesting, parents and block ends', () => {
		expect(structure.depth).toEqual([0, 0, 1, 1, 2, 1, 0, 0]);
		expect(structure.parent).toEqual([-1, -1, 1, 1, 3, 1, -1, -1]);
		expect(blockOf(structure, els.length, 1)).toEqual({ start: 1, end: 6 });
		expect(blockOf(structure, els.length, 3)).toEqual({ start: 3, end: 5 });
		expect(blockOf(structure, els.length, 0)).toEqual({ start: 0, end: 0 });
	});

	it('reports stray ends and unclosed containers', () => {
		const s = containerStructure(
			parseFormspec('container_end[]container[0,0]label[0,0;x]').formspec
				.elements,
		);
		expect([...s.orphanEnds]).toEqual([0]);
		expect([...s.unclosed]).toEqual([1]);
		expect(blockOf(s, 3, 1)).toEqual({ start: 1, end: 2 });
	});

	it('finds the sibling block at the same level', () => {
		const none = new Set<number>();
		const n = els.length;
		expect(siblingBlock(structure, n, none, { start: 0, end: 0 }, 1)).toEqual({
			start: 1,
			end: 6,
		});
		expect(siblingBlock(structure, n, none, { start: 7, end: 7 }, -1)).toEqual({
			start: 1,
			end: 6,
		});
		// b has the nested container after it, and cannot leave its parent
		expect(siblingBlock(structure, n, none, { start: 2, end: 2 }, 1)).toEqual({
			start: 3,
			end: 5,
		});
		expect(
			siblingBlock(structure, n, none, { start: 2, end: 2 }, -1),
		).toBeNull();
		expect(
			siblingBlock(structure, n, none, { start: 3, end: 5 }, 1),
		).toBeNull();
		expect(
			siblingBlock(structure, n, none, { start: 7, end: 7 }, 1),
		).toBeNull();
	});

	it('moves a whole block past a sibling', () => {
		const down = moveBlockEdit(
			src,
			parsed,
			{ start: 1, end: 6 },
			{ start: 7, end: 7 },
		);
		expect(down?.start).toBe(2);
		expect(applyEdit(src, must(down).edit)).toBe(
			'formspec_version[6]size[8,6]label[0,0;a]label[0,0;d]container[1,1]label[0,0;b]container[1,1]label[0,0;c]container_end[]container_end[]',
		);
		const up = moveBlockEdit(
			src,
			parsed,
			{ start: 7, end: 7 },
			{ start: 1, end: 6 },
		);
		expect(up?.start).toBe(1);
		expect(applyEdit(src, must(up).edit)).toBe(applyEdit(src, must(down).edit));
	});
});

describe('moving in and out of containers', () => {
	const head = 'formspec_version[6]size[8,6]';
	const step = (body: string, index: number, dir: -1 | 1) => {
		const src = head + body;
		const parsed = parseFormspec(src);
		const structure = containerStructure(parsed.formspec.elements);
		const r = moveStepEdit(
			src,
			parsed,
			structure,
			new Set(),
			blockOf(structure, parsed.formspec.elements.length, index),
			dir,
		);
		return (
			r && { text: applyEdit(src, r.edit).slice(head.length), start: r.start }
		);
	};

	it('enters the next container and keeps its place on screen', () => {
		const r = step(
			'box[2,2;1,1;#f00]container[1,0.5]box[0,0;1,1;#0f0]container_end[]',
			0,
			1,
		);
		expect(r).toEqual({
			text: 'container[1,0.5]box[1,1.5;1,1;#f00]box[0,0;1,1;#0f0]container_end[]',
			start: 1,
		});
	});

	it('leaves a container downward and upward, converting back', () => {
		const body =
			'container[1,0.5]box[0,0;1,1;#0f0]box[3,0;1,1;#f00]container_end[]box[6,6;1,1;#00f]';
		expect(step(body, 2, 1)).toEqual({
			text: 'container[1,0.5]box[0,0;1,1;#0f0]container_end[]box[4,0.5;1,1;#f00]box[6,6;1,1;#00f]',
			start: 3,
		});
		expect(step(body, 1, -1)).toEqual({
			text: 'box[1,0.5;1,1;#0f0]container[1,0.5]box[3,0;1,1;#f00]container_end[]box[6,6;1,1;#00f]',
			start: 0,
		});
	});

	it('enters a container from below as its last child', () => {
		const r = step(
			'container[1,1]box[0,0;1,1;#0f0]container_end[]box[4,4;1,1;#f00]',
			3,
			-1,
		);
		expect(r).toEqual({
			text: 'container[1,1]box[0,0;1,1;#0f0]box[3,3;1,1;#f00]container_end[]',
			start: 2,
		});
	});

	it('converts through nested offsets', () => {
		const r = step(
			'container[1,1]container[2,0]box[0,0;1,1;#0f0]container_end[]container_end[]',
			2,
			1,
		);
		expect(r?.text).toBe(
			'container[1,1]container[2,0]container_end[]box[2,0;1,1;#0f0]container_end[]',
		);
	});

	it('moves a container past another without entering, and out of its parent', () => {
		const two = step(
			'container[0,0]box[0,0;1,1;#f00]container_end[]container[2,2]container_end[]',
			0,
			1,
		);
		expect(two?.start).toBe(2);
		expect(
			two?.text.startsWith('container[2,2]container_end[]container[0,0]'),
		).toBe(true);
		const out = step(
			'container[1,1]container[2,2]box[0,0;1,1;#f00]container_end[]container_end[]',
			1,
			1,
		);
		expect(out?.text).toBe(
			'container[1,1]container_end[]container[3,3]box[0,0;1,1;#f00]container_end[]',
		);
	});

	it('cannot move past the ends of the list', () => {
		expect(step('box[0,0;1,1;#f00]', 0, 1)).toBeNull();
		expect(step('box[0,0;1,1;#f00]', 0, -1)).toBeNull();
	});
});

describe('ungroupEdit', () => {
	const head = 'formspec_version[6]size[8,6]';
	it('shifts direct children by the container offset and drops the pair', () => {
		const src = `${head}container[1,2]box[0,0;1,1;#f00]container[1,0]box[0,0;1,1;#0f0]container_end[]container_end[]box[5,5;1,1;#00f]`;
		const parsed = parseFormspec(src);
		const structure = containerStructure(parsed.formspec.elements);
		const edit = ungroupEdit(src, parsed, structure, 0);
		expect(applyEdit(src, edit as never).slice(head.length)).toBe(
			'box[1,2;1,1;#f00]container[2,2]box[0,0;1,1;#0f0]container_end[]box[5,5;1,1;#00f]',
		);
		expect(ungroupEdit(src, parsed, structure, 1)).toBeNull();
	});
});

describe('area tooltips inside containers', () => {
	it('pairs by position on screen, whichever container each is in', () => {
		const els = parseFormspec(
			'formspec_version[6]container[1,1]box[0,0;2,1;#fff]container_end[]tooltip[1,1;2,1;hi]',
		).formspec.elements;
		const assoc = associatedTooltips(els);
		expect(assoc.byOwner.get(1)).toBe(3);
		expect(assoc.hidden.has(3)).toBe(true);
		const apart = parseFormspec(
			'formspec_version[6]container[1,1]box[0,0;2,1;#fff]container_end[]tooltip[0,0;2,1;hi]',
		).formspec.elements;
		expect(associatedTooltips(apart).byOwner.size).toBe(0);
	});
});

describe('selectionBlock and groupEdit', () => {
	const head = 'formspec_version[6]size[8,6]';
	const setup = (body: string) => {
		const src = head + body;
		const parsed = parseFormspec(src);
		const structure = containerStructure(parsed.formspec.elements);
		return { src, parsed, structure, n: parsed.formspec.elements.length };
	};

	it('runs between two elements at one level and widens over containers', () => {
		const { structure, n } = setup(
			'box[0,0;1,1;#f00]container[1,1]box[0,0;1,1;#0f0]container_end[]box[2,2;1,1;#00f]',
		);
		expect(selectionBlock(structure, n, 0, 4)).toEqual({ start: 0, end: 4 });
		expect(selectionBlock(structure, n, 0, 1)).toEqual({ start: 0, end: 3 });
		expect(selectionBlock(structure, n, 0, 2)).toBeNull();
	});

	it('wraps a run at its top-left corner and converts the members', () => {
		const { src, parsed, structure } = setup(
			'box[3,2;1,1;#f00]box[5,1;1,1;#0f0]button[4,4;2,1;b;B]',
		);
		const r = groupEdit(src, parsed, structure, { start: 0, end: 1 });
		expect(r?.start).toBe(0);
		expect(applyEdit(src, r?.edit as never).slice(head.length)).toBe(
			'container[3,1]box[0,1;1,1;#f00]box[2,0;1,1;#0f0]container_end[]button[4,4;2,1;b;B]',
		);
	});

	it('keeps the source one-per-line, and shifts nested containers by their own offset only', () => {
		const { src, parsed, structure } = setup(
			'\nbox[1,1;1,1;#f00]\ncontainer[2,2]\nbox[0,0;1,1;#0f0]\ncontainer_end[]',
		);
		const r = groupEdit(src, parsed, structure, { start: 0, end: 3 });
		expect(applyEdit(src, r?.edit as never).slice(head.length + 1)).toBe(
			'container[1,1]\nbox[0,0;1,1;#f00]\ncontainer[1,1]\nbox[0,0;1,1;#0f0]\ncontainer_end[]\ncontainer_end[]',
		);
	});

	it('refuses a run that cuts a container in two', () => {
		const { src, parsed, structure } = setup(
			'box[0,0;1,1;#f00]container[1,1]box[0,0;1,1;#0f0]container_end[]',
		);
		expect(groupEdit(src, parsed, structure, { start: 0, end: 2 })).toBeNull();
	});

	it('moves a whole run into a container with every member converted', () => {
		const src = `${head}box[1,1;1,1;#f00]box[2,1;1,1;#0f0]container[1,1]container_end[]`;
		const parsed = parseFormspec(src);
		const structure = containerStructure(parsed.formspec.elements);
		const r = moveStepEdit(
			src,
			parsed,
			structure,
			new Set(),
			{ start: 0, end: 1 },
			1,
		);
		expect(applyEdit(src, r?.edit as never).slice(head.length)).toBe(
			'container[1,1]box[0,0;1,1;#f00]box[1,0;1,1;#0f0]container_end[]',
		);
		expect(r?.start).toBe(1);
	});
});

describe('allowCloseEdit', () => {
	it('adds allow_close[] after the header when missing', () => {
		const src = 'formspec_version[9]\nsize[8,6]\nlabel[1,1;Hi]';
		const edit = must(
			allowCloseEdit(src, parseFormspec(src), 'allow_close[false]'),
		);
		expect(applyEdit(src, edit)).toBe(
			'formspec_version[9]\nsize[8,6]\nallow_close[false]\nlabel[1,1;Hi]',
		);
	});

	it('rewrites the last one and removes the earlier ones, which do not count', () => {
		const src = 'size[8,6]\nallow_close[true]\nlabel[1,1;Hi]\nallow_close[no]';
		const parsed = parseFormspec(src);
		expect(
			applyEdit(src, must(allowCloseEdit(src, parsed, 'allow_close[false]'))),
		).toBe('size[8,6]\nlabel[1,1;Hi]\nallow_close[false]');
		expect(applyEdit(src, must(allowCloseEdit(src, parsed, null)))).toBe(
			'size[8,6]\nlabel[1,1;Hi]',
		);
	});

	it('does nothing when unset and absent', () => {
		const src = 'size[8,6]label[1,1;Hi]';
		expect(allowCloseEdit(src, parseFormspec(src), null)).toBeNull();
	});
});

describe('field flags', () => {
	const src = [
		'formspec_version[7]',
		'size[8,6]',
		'field[0.5,0.5;3,1;f1;F;]',
		'textarea[0.5,2;3,2;ta;;]',
		'field_close_on_enter[f1;true]',
		'field_close_on_enter[f1;false]',
		'field_enter_after_edit[ta;yes]',
		'field_close_on_enter[ta;false]',
		'field_close_on_enter[ghost;false]',
	].join('\n');

	it('links flags to the fields they act on and leaves the rest visible', () => {
		const { elements } = parseFormspec(src).formspec;
		const flags = associatedFieldFlags(elements);
		expect(flags.byOwner.get(0)).toEqual({ field_close_on_enter: [2, 3] });
		expect(flags.byOwner.get(1)).toEqual({ field_enter_after_edit: [4] });
		expect([...flags.hidden].sort((a, b) => a - b)).toEqual([2, 3, 4]);
		expect(
			fieldFlagValue(elements, flags.byOwner.get(0)?.field_close_on_enter),
		).toBe(false);
		expect(
			fieldFlagValue(elements, flags.byOwner.get(1)?.field_enter_after_edit),
		).toBe(true);
		expect(fieldFlagValue(elements, undefined)).toBeUndefined();
	});

	it('sets the last flag, removes earlier ones, and renames it with its field', () => {
		const parsed = parseFormspec(src);
		const own = associatedFieldFlags(parsed.formspec.elements).byOwner.get(0);
		const edits = fieldFlagEdits(
			src,
			parsed,
			0,
			own?.field_close_on_enter,
			'field_close_on_enter',
			'name',
			true,
		);
		const out = applyEdit(src, must(mergeEdits(src, edits)));
		expect(out).toContain('field_close_on_enter[name;true]');
		expect(out).not.toContain('field_close_on_enter[f1');
	});

	it('keeps a flag whose value is unchanged, and removes all of them when unset', () => {
		const parsed = parseFormspec(src);
		const own = associatedFieldFlags(parsed.formspec.elements).byOwner.get(1);
		expect(
			fieldFlagEdits(
				src,
				parsed,
				1,
				own?.field_enter_after_edit,
				'field_enter_after_edit',
				'ta',
				true,
			),
		).toEqual([]);
		const removed = fieldFlagEdits(
			src,
			parsed,
			1,
			own?.field_enter_after_edit,
			'field_enter_after_edit',
			'ta',
			undefined,
		);
		expect(applyEdit(src, must(mergeEdits(src, removed)))).not.toContain(
			'field_enter_after_edit',
		);
	});

	it('adds a missing flag right after its field, next to an edit of the field itself', () => {
		const s =
			'size[8,6]\nfield[0.5,0.5;3,1;f1;F;]\nfield_enter_after_edit[f1;true]\nlabel[1,4;Hi]';
		const parsed = parseFormspec(s);
		const own = associatedFieldFlags(parsed.formspec.elements).byOwner.get(0);
		const edits = [
			must(elementEdit(s, parsed, 0, 'field[1,1;3,1;f1;F;]')),
			...fieldFlagEdits(
				s,
				parsed,
				0,
				undefined,
				'field_close_on_enter',
				'f1',
				false,
			),
			...fieldFlagEdits(
				s,
				parsed,
				0,
				own?.field_enter_after_edit,
				'field_enter_after_edit',
				'f1',
				undefined,
			),
		];
		expect(applyEdit(s, must(mergeEdits(s, edits)))).toBe(
			'size[8,6]\nfield[1,1;3,1;f1;F;]\nfield_close_on_enter[f1;false]\nlabel[1,4;Hi]',
		);
	});
});

describe('referencedTextures and image tooltips', () => {
	it('collects unique referenced texture strings in first-seen order', () => {
		const src = [
			'formspec_version[6]',
			'size[8,6]',
			'background[0,0;8,6;bg.png;true]',
			'image[1,1;2,2;a.png]',
			'image_button[1,3;2,1;b.png;ib;Go;false;true;b_pressed.png]',
			'animated_image[4,1;1,1;an;a.png;4;200]',
			'image[5,1;1,1;]',
		].join('\n');
		const { elements } = parseFormspec(src).formspec;
		expect(referencedTextures(elements)).toEqual([
			'bg.png',
			'a.png',
			'b.png',
			'b_pressed.png',
		]);
	});

	it('associates area tooltips with sized images and name tooltips with image_buttons', () => {
		const src = [
			'formspec_version[6]',
			'size[8,6]',
			'image[1,1;2,2;a.png]',
			'image_button[4,1;2,1;b.png;ib;Go]',
			'tooltip[1,1;2,2;Image tip]',
			'tooltip[ib;Button tip]',
		].join('\n');
		const { elements } = parseFormspec(src).formspec;
		const assoc = associatedTooltips(elements);
		expect(assoc.byOwner.get(0)).toBe(2);
		expect(assoc.byOwner.get(1)).toBe(3);
		expect([...assoc.hidden].sort((a, b) => a - b)).toEqual([2, 3]);
	});
});
