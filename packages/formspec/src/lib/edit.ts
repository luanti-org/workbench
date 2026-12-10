// Source edits made from the preview: find the text to replace inside an element's source range.
import {
	type AnimatedImageElement,
	type AreaTooltip,
	type BackgroundElement,
	type BoxElement,
	type ButtonElement,
	type CheckboxElement,
	type DropdownElement,
	type Element,
	type FieldElement,
	type FieldFlagElement,
	type HeaderKey,
	type ImageButtonElement,
	type ImageElement,
	isButtonElement,
	isImageButtonElement,
	type LabelElement,
	type ListElement,
	type ParseResult,
	type PwdfieldElement,
	type ScrollbarElement,
	type ScrollbarOptionsElement,
	type SetFocusElement,
	type TabheaderElement,
	type TextareaElement,
	type TextlistElement,
	type VertlabelElement,
} from './parse';
import { formatNumber, serializeElement } from './serialize';
import { isYes } from './tokenize';

/** Sections of the add-element picker, in display order */
export const ELEMENT_GROUPS = [
	'Buttons',
	'Text',
	'Inputs',
	'Images',
	'Inventory',
] as const;
export type ElementGroup = (typeof ELEMENT_GROUPS)[number];

export interface ElementDefault {
	key:
		| 'button'
		| 'button_exit'
		| 'button_url'
		| 'button_url_exit'
		| 'image_button'
		| 'image_button_exit'
		| 'image'
		| 'animated_image'
		| 'background'
		| 'background9'
		| 'label'
		| 'vertlabel'
		| 'box'
		| 'field'
		| 'pwdfield'
		| 'textarea'
		| 'textlist'
		| 'checkbox'
		| 'scrollbar'
		| 'scrollbaroptions'
		| 'tabheader'
		| 'dropdown'
		| 'set_focus'
		| 'tooltip'
		| 'list';
	label: string;
	group: ElementGroup;
	/** One line for the add-element picker */
	hint: string;
	element:
		| ButtonElement
		| ImageButtonElement
		| ImageElement
		| AnimatedImageElement
		| BackgroundElement
		| LabelElement
		| VertlabelElement
		| BoxElement
		| FieldElement
		| PwdfieldElement
		| TextareaElement
		| TextlistElement
		| CheckboxElement
		| ScrollbarElement
		| ScrollbarOptionsElement
		| TabheaderElement
		| DropdownElement
		| SetFocusElement
		| AreaTooltip
		| ListElement;
}

export const ELEMENT_DEFAULTS: readonly ElementDefault[] = [
	{
		key: 'button',
		label: 'button[]',
		group: 'Buttons',
		hint: 'Sends a field to the server when pressed',
		element: {
			type: 'button',
			x: 1,
			y: 1,
			w: 3,
			h: 0.8,
			name: 'button',
			label: 'Button',
		},
	},
	{
		key: 'button_exit',
		label: 'button_exit[]',
		group: 'Buttons',
		hint: 'Button that also closes the form',
		element: {
			type: 'button_exit',
			x: 1,
			y: 1,
			w: 3,
			h: 0.8,
			name: 'exit',
			label: 'Exit',
		},
	},
	{
		key: 'button_url',
		label: 'button_url[]',
		group: 'Buttons',
		hint: 'Button that opens a web link',
		element: {
			type: 'button_url',
			x: 1,
			y: 1,
			w: 3,
			h: 0.8,
			name: 'link',
			label: 'Open link',
			url: 'https://example.com',
		},
	},
	{
		key: 'button_url_exit',
		label: 'button_url_exit[]',
		group: 'Buttons',
		hint: 'Opens a web link and closes the form',
		element: {
			type: 'button_url_exit',
			x: 1,
			y: 1,
			w: 3,
			h: 0.8,
			name: 'link_exit',
			label: 'Open & exit',
			url: 'https://example.com',
		},
	},
	{
		key: 'image_button',
		label: 'image_button[]',
		group: 'Buttons',
		hint: 'Button showing an image',
		element: {
			type: 'image_button',
			x: 1,
			y: 1,
			w: 3,
			h: 1,
			texture: 'preview_1.png',
			name: 'img_btn',
			label: 'Image button',
		},
	},
	{
		key: 'image_button_exit',
		label: 'image_button_exit[]',
		group: 'Buttons',
		hint: 'Image button that closes the form',
		element: {
			type: 'image_button_exit',
			x: 1,
			y: 1,
			w: 3,
			h: 1,
			texture: 'preview_2.png',
			name: 'img_exit',
			label: 'Exit',
		},
	},
	{
		key: 'image',
		label: 'image[]',
		group: 'Images',
		hint: 'Static texture',
		element: {
			type: 'image',
			x: 1,
			y: 1,
			w: 2,
			h: 2,
			texture: 'preview_1.png',
		},
	},
	{
		key: 'animated_image',
		label: 'animated_image[]',
		group: 'Images',
		hint: 'Texture played as frames',
		element: {
			type: 'animated_image',
			x: 1,
			y: 1,
			w: 1.5,
			h: 1.5,
			name: 'anim',
			texture: 'preview_anim.png',
			frameCount: 4,
			frameDuration: 300,
			frameStart: 1,
		},
	},
	{
		key: 'background',
		label: 'background[]',
		group: 'Images',
		hint: 'Texture behind the whole form',
		element: {
			type: 'background',
			x: 0,
			y: 0,
			w: 8,
			h: 6,
			texture: 'preview_bg.png',
			autoClip: true,
		},
	},
	{
		key: 'background9',
		label: 'background9[]',
		group: 'Images',
		hint: 'Background stretched by its 9-slice middle',
		element: {
			type: 'background9',
			x: 0,
			y: 0,
			w: 8,
			h: 6,
			texture: 'preview_panel9.png',
			autoClip: true,
			middle: '8',
		},
	},
	{
		key: 'label',
		label: 'label[]',
		group: 'Text',
		hint: 'Single line of text',
		element: {
			type: 'label',
			x: 1,
			y: 1,
			text: 'Label',
		},
	},
	{
		key: 'vertlabel',
		label: 'vertlabel[]',
		group: 'Text',
		hint: 'Text written top to bottom',
		element: {
			type: 'vertlabel',
			x: 1,
			y: 1,
			text: 'Vertical',
		},
	},
	{
		key: 'box',
		label: 'box[]',
		group: 'Images',
		hint: 'Solid coloured rectangle',
		element: {
			type: 'box',
			x: 1,
			y: 1,
			w: 3,
			h: 1.5,
			color: '#ffffff40',
		},
	},
	{
		key: 'field',
		label: 'field[]',
		group: 'Inputs',
		hint: 'Single-line text input',
		element: {
			type: 'field',
			x: 1,
			y: 1,
			w: 4,
			h: 0.8,
			name: 'field',
			label: 'Field',
			default: '',
		},
	},
	{
		key: 'pwdfield',
		label: 'pwdfield[]',
		group: 'Inputs',
		hint: 'Text input with hidden characters',
		element: {
			type: 'pwdfield',
			x: 1,
			y: 1,
			w: 4,
			h: 0.8,
			name: 'password',
			label: 'Password',
		},
	},
	{
		key: 'textarea',
		label: 'textarea[]',
		group: 'Inputs',
		hint: 'Multi-line text input, or read-only text',
		element: {
			type: 'textarea',
			x: 1,
			y: 1,
			w: 4,
			h: 2,
			name: 'textarea',
			label: 'Text area',
			default: '',
		},
	},
	{
		key: 'textlist',
		label: 'textlist[]',
		group: 'Inputs',
		hint: 'Scrollable list of selectable rows',
		element: {
			type: 'textlist',
			x: 1,
			y: 1,
			w: 4,
			h: 3,
			name: 'textlist',
			items: ['First', 'Second', 'Third'],
		},
	},
	{
		key: 'checkbox',
		label: 'checkbox[]',
		group: 'Inputs',
		hint: 'On/off toggle with a label',
		element: {
			type: 'checkbox',
			x: 1,
			y: 1,
			name: 'checkbox',
			label: 'Checkbox',
			selected: false,
		},
	},
	{
		key: 'scrollbar',
		label: 'scrollbar[]',
		group: 'Inputs',
		hint: 'Standalone scrollbar or slider',
		element: {
			type: 'scrollbar',
			x: 1,
			y: 1,
			w: 0.4,
			h: 3,
			orientation: 'vertical',
			name: 'scroll',
			value: 0,
		},
	},
	{
		key: 'scrollbaroptions',
		label: 'scrollbaroptions[]',
		group: 'Inputs',
		hint: 'Range and steps for the next scrollbars',
		element: {
			type: 'scrollbaroptions',
			min: 0,
			max: 1000,
			smallstep: 10,
			largestep: 100,
			thumbsize: 1,
			arrows: 'default',
		},
	},
	{
		key: 'tabheader',
		label: 'tabheader[]',
		group: 'Inputs',
		hint: 'Row of tabs',
		element: {
			type: 'tabheader',
			x: 0,
			y: 0,
			name: 'tabs',
			captions: ['Tab 1', 'Tab 2', 'Tab 3'],
			currentTab: 1,
			transparent: false,
			drawBorder: false,
		},
	},
	{
		key: 'dropdown',
		label: 'dropdown[]',
		group: 'Inputs',
		hint: 'Pick one item from a list',
		element: {
			type: 'dropdown',
			x: 1,
			y: 1,
			w: 3,
			h: 0.8,
			name: 'dropdown',
			items: ['Option 1', 'Option 2', 'Option 3'],
			selected: 1,
		},
	},
	{
		key: 'set_focus',
		label: 'set_focus[]',
		group: 'Inputs',
		hint: 'Element focused when the form opens',
		element: {
			type: 'set_focus',
			name: 'field',
			force: 'true',
		},
	},
	{
		key: 'tooltip',
		label: 'tooltip[]',
		group: 'Text',
		hint: 'Hover text for an element or area',
		element: {
			type: 'tooltip',
			mode: 'area',
			x: 1,
			y: 1,
			w: 3,
			h: 1,
			text: 'Tooltip',
		},
	},
	{
		key: 'list',
		label: 'list[]',
		group: 'Inventory',
		hint: 'Grid of inventory slots',
		element: {
			type: 'list',
			location: 'current_player',
			list: 'main',
			x: 1,
			y: 1,
			w: 8,
			h: 4,
		},
	},
];

export interface Range {
	start: number;
	end: number;
}

export function snap(value: number, step: number): number {
	return Math.round(value / step) * step;
}

/** An element's source range without the whitespace before its name */
export function elementRange(source: string, range: Range): Range {
	let start = range.start;
	while (start < range.end && /\s/.test(source[start])) start++;
	return { start, end: range.end };
}

/** How many arguments come before an element's X,Y: list[] starts with its location and list name */
export const positionArg = (el: Element | undefined) =>
	el?.type === 'list' ? 2 : 0;

/** The range of an element's X,Y: its first argument, or the one after `skip` others */
export function positionRange(
	source: string,
	range: Range,
	skip = 0,
): Range | null {
	const open = source.indexOf('[', range.start);
	if (open === -1 || open >= range.end) return null;
	let start = open + 1;
	let end = start;
	for (let k = 0; ; k++) {
		while (end < range.end && source[end] !== ';' && source[end] !== ']') {
			if (source[end] === '\\') end++;
			end++;
		}
		if (k === skip) break;
		if (end >= range.end || source[end] !== ';') return null;
		start = end + 1;
		end = start;
	}
	return { start, end };
}

/** The range of an element's X,Y;W,H */
export function geomRange(
	source: string,
	range: Range,
	skip = 0,
): Range | null {
	const pos = positionRange(source, range, skip);
	if (!pos || pos.end >= range.end || source[pos.end] !== ';') return null;
	let end = pos.end + 1;
	while (end < range.end && source[end] !== ';' && source[end] !== ']') end++;
	return { start: pos.start, end };
}

export type ResizeSide = 'n' | 'e' | 's' | 'w';

export interface BoxGeom {
	x: number;
	y: number;
	w: number;
	h: number;
}

/** Resizes one side of a box by (dx, dy) in formspec units, snapping the moved edge to `step` */
export function resizeBox(
	box: BoxGeom,
	side: ResizeSide,
	dx: number,
	dy: number,
	step: number,
): BoxGeom {
	let { x, y, w, h } = box;
	if (side === 'e') {
		w = Math.max(step, snap(box.w + dx, step));
	} else if (side === 's') {
		h = Math.max(step, snap(box.h + dy, step));
	} else if (side === 'w') {
		const right = box.x + box.w;
		x = Math.min(snap(right - step, step), snap(box.x + dx, step));
		w = Math.max(step, right - x);
	} else if (side === 'n') {
		const bottom = box.y + box.h;
		y = Math.min(snap(bottom - step, step), snap(box.y + dy, step));
		h = Math.max(step, bottom - y);
	}
	return { x, y, w, h };
}

/** Distance between list[] slots in formspec units: one slot plus a quarter of one */
export const SLOT_SPACING = 1.25;

/** Width or height in formspec units of `n` list[] slots */
export const slotsToUnits = (n: number) => n * SLOT_SPACING - 0.25;

/** The slot count whose width or height is nearest to `units`, at least 1 */
export const unitsToSlots = (units: number) =>
	Math.max(1, Math.round((units + 0.25) / SLOT_SPACING));

/** A list[] resized to `cur` (a box in formspec units): whole slots, with the opposite edge held for n and w */
export function resizeListGeom(
	start: BoxGeom,
	cur: BoxGeom,
	side: ResizeSide,
): BoxGeom {
	const w = unitsToSlots(cur.w);
	const h = unitsToSlots(cur.h);
	const x = side === 'w' ? start.x + start.w - slotsToUnits(w) : start.x;
	const y = side === 'n' ? start.y + start.h - slotsToUnits(h) : start.y;
	return { x, y, w, h };
}

export interface FormSize {
	w: number;
	h: number;
}

/** Form sides not pinned by `anchor` */
export function formResizeSides(anchor: {
	x: number;
	y: number;
}): ResizeSide[] {
	const sides: ResizeSide[] = [];
	if (anchor.y > 0) sides.push('n');
	if (anchor.x < 1) sides.push('e');
	if (anchor.y < 1) sides.push('s');
	if (anchor.x > 0) sides.push('w');
	return sides;
}

/** Resizes the form by (dx, dy) in formspec units so the dragged edge tracks the pointer */
export function resizeFormSize(
	size: FormSize,
	side: ResizeSide,
	dx: number,
	dy: number,
	anchor: { x: number; y: number },
	step: number,
): FormSize {
	let { w, h } = size;
	if (side === 'e' && anchor.x < 1) {
		w = Math.max(step, snap(size.w + dx / (1 - anchor.x), step));
	} else if (side === 'w' && anchor.x > 0) {
		w = Math.max(step, snap(size.w - dx / anchor.x, step));
	} else if (side === 's' && anchor.y < 1) {
		h = Math.max(step, snap(size.h + dy / (1 - anchor.y), step));
	} else if (side === 'n' && anchor.y > 0) {
		h = Math.max(step, snap(size.h - dy / anchor.y, step));
	}
	return { w, h };
}

/** One replacement in the source: [start, end) becomes text */
export interface SourceEdit {
	start: number;
	end: number;
	text: string;
}

const HEADER_ORDER: HeaderKey[] = [
	'version',
	'size',
	'position',
	'anchor',
	'padding',
];

const isSpace = (ch: string) => /\s/.test(ch);

/** Removes an element, with the whitespace before it, or after it when it is first */
function removal(source: string, range: Range): SourceEdit {
	const { start, end } = elementRange(source, range);
	if (source.slice(0, start).trim())
		return { start: range.start, end, text: '' };
	let after = end;
	while (after < source.length && isSpace(source[after])) after++;
	return { start, end: after, text: '' };
}

/** Puts one new element at `at`, matching the source's one-per-line style if it has one */
function insertion(source: string, at: number, text: string): SourceEdit {
	const sep = source.includes('\n') ? '\n' : '';
	if (source.slice(0, at).trim())
		return { start: at, end: at, text: sep + text };
	let start = at;
	while (start < source.length && isSpace(source[start])) start++;
	const rest = source.slice(start).trim();
	return { start, end: start, text: rest ? text + sep : text };
}

function replacement(
	source: string,
	range: Range | undefined,
	text: string | null,
	insertAt: number,
): SourceEdit | null {
	if (range) {
		if (text === null) return removal(source, range);
		const r = elementRange(source, range);
		return { ...r, text };
	}
	return text === null ? null : insertion(source, insertAt, text);
}

/**
 * Sets one header element to `text`, or removes it when null. A missing element is
 * inserted where the engine expects it: after the header elements that come before it.
 */
export function headerEdit(
	source: string,
	result: ParseResult,
	key: HeaderKey,
	text: string | null,
): SourceEdit | null {
	const before = HEADER_ORDER.slice(0, HEADER_ORDER.indexOf(key))
		.map((k) => result.headerRanges[k])
		.filter((r) => r !== undefined);
	const at = before.length ? Math.max(...before.map((r) => r.end)) : 0;
	return replacement(source, result.headerRanges[key], text, at);
}

/** Sets the last element of `type` to `text`, removes it when null, or adds one after the header */
function lastOfTypeEdit(
	source: string,
	result: ParseResult,
	type: 'bgcolor' | 'listcolors',
	text: string | null,
): SourceEdit | null {
	const i = result.formspec.elements.findLastIndex((el) => el.type === type);
	return replacement(
		source,
		i === -1 ? undefined : result.ranges[i],
		text,
		result.headerEnd,
	);
}

/** Sets the last bgcolor[] (the one that wins) to `text`, removes it when null, or adds one after the header */
export const bgcolorEdit = (
	source: string,
	result: ParseResult,
	text: string | null,
): SourceEdit | null => lastOfTypeEdit(source, result, 'bgcolor', text);

/** Sets the last listcolors[] to `text`, removes it when null, or adds one after the header, before any tooltip */
export const listcolorsEdit = (
	source: string,
	result: ParseResult,
	text: string | null,
): SourceEdit | null => lastOfTypeEdit(source, result, 'listcolors', text);

/** Sets allow_close[] to `text`, or removes it when null; earlier ones are removed, as only the last counts */
export function allowCloseEdit(
	source: string,
	result: ParseResult,
	text: string | null,
): SourceEdit | null {
	const found = result.formspec.elements.flatMap((el, i) =>
		el.type === 'allow_close' ? [i] : [],
	);
	const last = found.pop();
	const main = replacement(
		source,
		last === undefined ? undefined : result.ranges[last],
		text,
		result.headerEnd,
	);
	const edits = found.map((i) => removal(source, result.ranges[i]));
	if (main) edits.unshift(main);
	return mergeEdits(source, edits);
}

/** Replaces the element at `index` in result.formspec.elements with `text`, or removes it when null */
export function elementEdit(
	source: string,
	result: ParseResult,
	index: number,
	text: string | null,
): SourceEdit | null {
	const range = result.ranges[index];
	if (!range) return null;
	if (text === null) return removal(source, range);
	return { ...elementRange(source, range), text };
}

/** Moves the element at `from` to `to` in result.formspec.elements, keeping separators in place */
export function moveElementEdit(
	source: string,
	result: ParseResult,
	from: number,
	to: number,
): SourceEdit | null {
	const { ranges } = result;
	if (
		from === to ||
		from < 0 ||
		to < 0 ||
		from >= ranges.length ||
		to >= ranges.length
	)
		return null;
	const lo = Math.min(from, to);
	const hi = Math.max(from, to);
	const slots = ranges.slice(lo, hi + 1).map((r) => elementRange(source, r));
	const texts = slots.map((r) => source.slice(r.start, r.end));
	const [moved] = texts.splice(from - lo, 1);
	texts.splice(to - lo, 0, moved);
	let text = texts[0];
	for (let i = 0; i < slots.length - 1; i++) {
		text += source.slice(slots[i].end, slots[i + 1].start) + texts[i + 1];
	}
	return { start: slots[0].start, end: slots[slots.length - 1].end, text };
}

/** Moves the elements lo..hi into `order` (their indices, rearranged), keeping separators in place */
function reorderEdit(
	source: string,
	result: ParseResult,
	lo: number,
	hi: number,
	order: readonly number[],
	patches?: ReadonlyMap<number, string>,
): SourceEdit {
	const slots = result.ranges
		.slice(lo, hi + 1)
		.map((r) => elementRange(source, r));
	const texts = order.map((i) => {
		const r = slots[i - lo];
		return patches?.get(i) ?? source.slice(r.start, r.end);
	});
	let text = texts[0];
	for (let i = 0; i < slots.length - 1; i++) {
		text += source.slice(slots[i].end, slots[i + 1].start) + texts[i + 1];
	}
	return { start: slots[0].start, end: slots[slots.length - 1].end, text };
}

const span = (from: number, to: number) =>
	Array.from({ length: to - from + 1 }, (_, i) => from + i);

/** Moves an element block (a container with everything in it counts as one) past the sibling block next to it */
export function moveBlockEdit(
	source: string,
	result: ParseResult,
	block: ElementBlock,
	sibling: ElementBlock,
): { edit: SourceEdit; start: number } | null {
	if (sibling.start > block.end) {
		const order = [
			...span(block.end + 1, sibling.end),
			...span(block.start, block.end),
		];
		return {
			edit: reorderEdit(source, result, block.start, sibling.end, order),
			start: block.start + (sibling.end - block.end),
		};
	}
	if (sibling.end < block.start) {
		const order = [
			...span(block.start, block.end),
			...span(sibling.start, block.start - 1),
		];
		return {
			edit: reorderEdit(source, result, sibling.start, block.end, order),
			start: sibling.start,
		};
	}
	return null;
}

/** Where an element's X,Y are measured from: the summed offsets of the containers around it, `parent` being the innermost */
export function contextOffset(
	elements: readonly Element[],
	structure: ContainerStructure,
	parent: number,
): { x: number; y: number } {
	let x = 0;
	let y = 0;
	for (let p = parent; p >= 0; p = structure.parent[p]) {
		const c = elements[p];
		if (c?.type === 'container') {
			x += c.x;
			y += c.y;
		}
	}
	return { x, y };
}

/** The element with its X,Y moved by (dx, dy), or null when it has none */
function shiftedElement(el: Element, dx: number, dy: number): Element | null {
	if (!('x' in el) || !('y' in el) || (dx === 0 && dy === 0)) return null;
	return { ...el, x: el.x + dx, y: el.y + dy };
}

/**
 * One step of moving an element or container block up or down the list. Besides swapping with
 * the neighbor, an element enters a container it meets and leaves the one it is in, with its
 * X,Y converted so it stays where it is on screen. A container block never enters another.
 * `hidden` holds indices the list does not show; `start` is where the block starts afterwards.
 */
export function moveStepEdit(
	source: string,
	result: ParseResult,
	structure: ContainerStructure,
	hidden: ReadonlySet<number>,
	block: ElementBlock,
	dir: -1 | 1,
): { edit: SourceEdit; start: number } | null {
	const els = result.formspec.elements;
	const n = els.length;
	const level = structure.parent[block.start];
	const blockIdx = span(block.start, block.end);
	// Only these sit directly in the surrounding container; what a container holds is relative to it
	const direct = blockIdx.filter((i) => structure.parent[i] === level);
	const isBlockContainer = direct.some((i) => els[i].type === 'container');
	let j = dir === -1 ? block.start - 1 : block.end + 1;
	while (j >= 0 && j < n && hidden.has(j)) j += dir;
	if (j < 0 || j >= n) return null;

	// Where the block lands: the order of elements lo..hi, and the container it ends up in
	let lo: number;
	let hi: number;
	let order: number[];
	let newParent = level;
	let start: number;
	if (dir === 1) {
		const next = els[j];
		if (structure.startOf.has(j)) {
			// The parent's container_end: leave after it
			newParent = structure.parent[level];
			[lo, hi] = [block.start, j];
			order = [...span(block.end + 1, j), ...blockIdx];
		} else if (next.type === 'container' && !isBlockContainer) {
			newParent = j;
			[lo, hi] = [block.start, j];
			order = [...span(block.end + 1, j), ...blockIdx];
		} else {
			const sib = siblingBlock(structure, n, hidden, block, 1);
			if (!sib) return null;
			[lo, hi] = [block.start, sib.end];
			order = [...span(block.end + 1, sib.end), ...blockIdx];
		}
		start = block.start + (hi - block.end);
	} else {
		const prev = els[j];
		const prevStart = structure.startOf.get(j);
		if (prev.type === 'container' && j === level) {
			// The parent's container: leave before it
			newParent = structure.parent[level];
			[lo, hi] = [j, block.end];
			order = [...blockIdx, ...span(j, block.start - 1)];
			start = j;
		} else if (prevStart !== undefined && !isBlockContainer) {
			newParent = prevStart;
			[lo, hi] = [j, block.end];
			order = [...blockIdx, ...span(j, block.start - 1)];
			start = j;
		} else {
			const sib = siblingBlock(structure, n, hidden, block, -1);
			if (!sib) return null;
			[lo, hi] = [sib.start, block.end];
			order = [...blockIdx, ...span(sib.start, block.start - 1)];
			start = sib.start;
		}
	}
	// A block entering a container before the container's own start is the parent exit above
	if (newParent === level) {
		return { edit: reorderEdit(source, result, lo, hi, order), start };
	}
	const from = contextOffset(els, structure, level);
	const to = contextOffset(els, structure, newParent);
	const patches = new Map<number, string>();
	for (const i of direct) {
		const moved = shiftedElement(els[i], from.x - to.x, from.y - to.y);
		if (moved) patches.set(i, serializeElement(moved));
	}
	return { edit: reorderEdit(source, result, lo, hi, order, patches), start };
}

/** The blocks from `a` to `b` as one run, or null when they sit in different containers */
export function selectionBlock(
	structure: ContainerStructure,
	count: number,
	a: number,
	b: number,
): ElementBlock | null {
	if (structure.parent[a] !== structure.parent[b]) return null;
	const ba = blockOf(structure, count, a);
	const bb = blockOf(structure, count, b);
	return {
		start: Math.min(ba.start, bb.start),
		end: Math.max(ba.end, bb.end),
	};
}

/** Wraps a run of whole blocks in a new container at their top-left corner, so nothing moves on screen */
export function groupEdit(
	source: string,
	result: ParseResult,
	structure: ContainerStructure,
	block: ElementBlock,
): { edit: SourceEdit; start: number } | null {
	const els = result.formspec.elements;
	const level = structure.parent[block.start];
	for (let i = block.start; i <= block.end; ) {
		const b = blockOf(structure, els.length, i);
		if (b.end > block.end || structure.parent[i] !== level) return null;
		i = b.end + 1;
	}
	const direct = span(block.start, block.end).filter(
		(i) => structure.parent[i] === level,
	);
	const placed = direct.filter((i) => 'x' in els[i]);
	const at = { x: 0, y: 0 };
	if (placed.length) {
		at.x = Math.min(...placed.map((i) => (els[i] as { x: number }).x));
		at.y = Math.min(...placed.map((i) => (els[i] as { y: number }).y));
	}
	const slots = result.ranges
		.slice(block.start, block.end + 1)
		.map((r) => elementRange(source, r));
	const sep = source.includes('\n') ? '\n' : '';
	let text = serializeElement({ type: 'container', x: at.x, y: at.y }) + sep;
	for (let k = 0; k < slots.length; k++) {
		const i = block.start + k;
		const shifted = direct.includes(i)
			? shiftedElement(els[i], -at.x, -at.y)
			: null;
		text += shifted
			? serializeElement(shifted)
			: source.slice(slots[k].start, slots[k].end);
		if (k < slots.length - 1)
			text += source.slice(slots[k].end, slots[k + 1].start);
	}
	text += `${sep}container_end[]`;
	return {
		edit: {
			start: slots[0].start,
			end: slots[slots.length - 1].end,
			text,
		},
		start: block.start,
	};
}

/** Removes a container and its container_end, shifting what it held so it stays where it is on screen */
export function ungroupEdit(
	source: string,
	result: ParseResult,
	structure: ContainerStructure,
	index: number,
): SourceEdit | null {
	const els = result.formspec.elements;
	const c = els[index];
	if (c?.type !== 'container') return null;
	const edits: SourceEdit[] = [];
	const del = (i: number) => {
		const e = elementEdit(source, result, i, null);
		if (e) edits.push(e);
	};
	del(index);
	const end = structure.endOf.get(index);
	if (end !== undefined) del(end);
	const last = end ?? els.length;
	for (let i = index + 1; i < last; i++) {
		if (structure.parent[i] !== index) continue;
		const moved = shiftedElement(els[i], c.x, c.y);
		const range = result.ranges[i];
		const pos = range && positionRange(source, range, positionArg(els[i]));
		if (moved && pos && 'x' in moved) {
			edits.push({
				...pos,
				text: `${formatNumber(moved.x)},${formatNumber(moved.y)}`,
			});
		}
	}
	return mergeEdits(source, edits);
}

/** Appends a new body element after the last existing element, or after the header when none exist */
export function appendElementEdit(
	source: string,
	result: ParseResult,
	text: string,
): SourceEdit {
	const last = result.ranges[result.ranges.length - 1];
	const at = last ? last.end : result.headerEnd;
	return insertion(source, at, text);
}

/** Replaces every listring[] with one explicit listring[location;list] per entry, after the last other element */
export function ringEdit(
	source: string,
	result: ParseResult,
	entries: readonly { location: string; list: string }[],
): SourceEdit | null {
	const els = result.formspec.elements;
	const removals: SourceEdit[] = [];
	let at = result.headerEnd;
	els.forEach((el, i) => {
		if (el.type === 'listring')
			removals.push(removal(source, result.ranges[i]));
		else at = result.ranges[i].end;
	});
	const sep = source.includes('\n') ? '\n' : '';
	const text = entries
		.map((e) => serializeElement({ type: 'listring', ...e }))
		.join(sep);
	// The insertion goes first: a removal may start where it does
	const edits = text ? [insertion(source, at, text), ...removals] : removals;
	return mergeEdits(source, edits);
}

export function applyEdit(source: string, edit: SourceEdit): string {
	return source.slice(0, edit.start) + edit.text + source.slice(edit.end);
}

/** Merges non-overlapping edits into one enclosing SourceEdit for a single undo step */
export function mergeEdits(
	source: string,
	edits: readonly SourceEdit[],
): SourceEdit | null {
	if (edits.length === 0) return null;
	if (edits.length === 1) return edits[0];
	// An insertion goes before a removal that starts where it does
	const sorted = [...edits].sort(
		(a, b) => a.start - b.start || a.end - a.start - (b.end - b.start),
	);
	const start = sorted[0].start;
	const end = sorted[sorted.length - 1].end;
	let text = '';
	let cursor = start;
	for (const e of sorted) {
		text += source.slice(cursor, e.start) + e.text;
		cursor = e.end;
	}
	text += source.slice(cursor, end);
	return { start, end, text };
}

/** Returns the formspec field name owned by an element, if it is a named element */
export function elementName(el: Element): string | undefined {
	if (
		isButtonElement(el) ||
		isImageButtonElement(el) ||
		el.type === 'animated_image' ||
		el.type === 'field' ||
		el.type === 'pwdfield' ||
		el.type === 'textarea' ||
		el.type === 'textlist' ||
		el.type === 'checkbox' ||
		el.type === 'scrollbar' ||
		el.type === 'tabheader' ||
		el.type === 'dropdown'
	) {
		return el.name || undefined;
	}
	return undefined;
}

/** Unique non-empty texture strings referenced by image elements, in first-seen order */
export function referencedTextures(elements: readonly Element[]): string[] {
	const seen = new Set<string>();
	const out: string[] = [];
	const add = (tex: string | undefined) => {
		if (!tex || seen.has(tex)) return;
		seen.add(tex);
		out.push(tex);
	};
	for (const el of elements) {
		if (
			el.type === 'image' ||
			el.type === 'animated_image' ||
			el.type === 'background' ||
			el.type === 'background9'
		) {
			add(el.texture);
		} else if (isImageButtonElement(el)) {
			add(el.texture);
			add(el.pressedTexture);
		}
	}
	return out;
}

/** Sized unnamed element (area label, image, box, or unnamed field) that pairs with an area tooltip */
export function unnamedSizedBox(el: Element): BoxGeom | null {
	if (
		(el.type === 'label' || el.type === 'image') &&
		el.w !== undefined &&
		el.h !== undefined &&
		(el.w !== 0 || el.h !== 0)
	) {
		return { x: el.x, y: el.y, w: el.w, h: el.h };
	}
	if (el.type === 'box' && (el.w !== 0 || el.h !== 0)) {
		return { x: el.x, y: el.y, w: el.w, h: el.h };
	}
	if (
		(el.type === 'field' || el.type === 'textarea') &&
		!el.name &&
		(el.w !== 0 || el.h !== 0)
	) {
		return { x: el.x, y: el.y, w: el.w, h: el.h };
	}
	return null;
}

/** Element names used by more than one element in the formspec */
export function duplicateNames(elements: readonly Element[]): Set<string> {
	const seen = new Set<string>();
	const dups = new Set<string>();
	for (const el of elements) {
		const name = elementName(el);
		if (!name) continue;
		if (seen.has(name)) dups.add(name);
		else seen.add(name);
	}
	return dups;
}

/** Inclusive element indices of one element, or of a container with all it holds */
export interface ElementBlock {
	start: number;
	end: number;
}

export interface ContainerStructure {
	/** Nesting depth per element; a container and its container_end sit at the outer depth */
	depth: number[];
	/** Enclosing container per element, -1 at the top */
	parent: number[];
	/** container index -> its container_end index; unclosed containers are absent */
	endOf: Map<number, number>;
	/** container_end index -> its container index */
	startOf: Map<number, number>;
	/** container_end elements without a container */
	orphanEnds: Set<number>;
	/** containers without a container_end */
	unclosed: Set<number>;
}

export function containerStructure(
	elements: readonly Element[],
): ContainerStructure {
	const depth: number[] = [];
	const parent: number[] = [];
	const endOf = new Map<number, number>();
	const startOf = new Map<number, number>();
	const orphanEnds = new Set<number>();
	const open: number[] = [];
	for (let i = 0; i < elements.length; i++) {
		const el = elements[i];
		if (el.type === 'container_end') {
			const start = open.pop();
			if (start === undefined) {
				orphanEnds.add(i);
			} else {
				endOf.set(start, i);
				startOf.set(i, start);
			}
		}
		depth.push(open.length);
		parent.push(open.length ? open[open.length - 1] : -1);
		if (el.type === 'container') open.push(i);
	}
	return { depth, parent, endOf, startOf, orphanEnds, unclosed: new Set(open) };
}

/** The block an element starts: a container runs to its end, or to the last element when unclosed */
export function blockOf(
	structure: ContainerStructure,
	count: number,
	i: number,
): ElementBlock {
	if (i >= count) return { start: i, end: i };
	if (structure.unclosed.has(i)) return { start: i, end: count - 1 };
	return { start: i, end: structure.endOf.get(i) ?? i };
}

/**
 * The block next to `block` in the list at the same nesting level, or null at the edge.
 * `hidden` holds indices the list does not show (associated tooltips), which are stepped over.
 */
export function siblingBlock(
	structure: ContainerStructure,
	count: number,
	hidden: ReadonlySet<number>,
	block: ElementBlock,
	dir: -1 | 1,
): ElementBlock | null {
	const level = structure.parent[block.start];
	let j = dir === -1 ? block.start - 1 : block.end + 1;
	while (j >= 0 && j < count && hidden.has(j)) j += dir;
	if (j < 0 || j >= count) return null;
	const start = structure.startOf.get(j);
	if (start !== undefined) {
		// A container_end next to the block is its parent's (down) or a sibling's (up)
		return dir === -1 && structure.parent[start] === level
			? blockOf(structure, count, start)
			: null;
	}
	if (structure.parent[j] !== level) return null;
	return blockOf(structure, count, j);
}

export interface TooltipAssociations {
	/** Element index -> its associated tooltip index */
	byOwner: Map<number, number>;
	/** Tooltip indices associated with an element (hidden from the Elements list) */
	hidden: Set<number>;
}

/**
 * Links tooltip[] elements to their owning elements for the editor:
 * - named elements link to the last tooltip[name;...] with the same name
 * - sized unnamed elements (area labels) link to the first unclaimed area tooltip with matching X,Y,W,H
 */
export function associatedTooltips(
	elements: readonly Element[],
): TooltipAssociations {
	const byOwner = new Map<number, number>();
	const hidden = new Set<number>();
	// Areas are matched where they are on screen, so a tooltip outside the owner's container still pairs
	const structure = containerStructure(elements);
	const offsetAt = (i: number) =>
		contextOffset(elements, structure, structure.parent[i]);
	const same = (a: number, b: number) =>
		Math.round(a * 10000) === Math.round(b * 10000);

	const lastByName = new Map<string, number>();
	const allByName = new Map<string, number[]>();
	for (let i = 0; i < elements.length; i++) {
		const el = elements[i];
		if (el.type === 'tooltip' && el.mode === 'name') {
			lastByName.set(el.name, i);
			const list = allByName.get(el.name);
			if (list) list.push(i);
			else allByName.set(el.name, [i]);
		}
	}

	for (let i = 0; i < elements.length; i++) {
		const el = elements[i];
		const name = elementName(el);
		if (name) {
			const ttIdx = lastByName.get(name);
			if (ttIdx !== undefined) {
				byOwner.set(i, ttIdx);
				for (const idx of allByName.get(name) ?? []) hidden.add(idx);
			}
		} else {
			const box = unnamedSizedBox(el);
			if (box) {
				const at = offsetAt(i);
				for (let j = 0; j < elements.length; j++) {
					if (hidden.has(j)) continue;
					const tt = elements[j];
					if (tt.type !== 'tooltip' || tt.mode !== 'area') continue;
					const ttAt = offsetAt(j);
					if (
						same(tt.x + ttAt.x, box.x + at.x) &&
						same(tt.y + ttAt.y, box.y + at.y) &&
						tt.w === box.w &&
						tt.h === box.h
					) {
						byOwner.set(i, j);
						hidden.add(j);
						break;
					}
				}
			}
		}
	}
	return { byOwner, hidden };
}

export type FieldFlagType = FieldFlagElement['type'];

export const FIELD_FLAG_TYPES: readonly FieldFlagType[] = [
	'field_close_on_enter',
	'field_enter_after_edit',
];

/** Whether a field flag can act on `el`: a multi-line textarea never sends Enter, so only the Android flag reaches it */
export function fieldFlagApplies(type: FieldFlagType, el: Element | undefined) {
	if (el?.type === 'field' || el?.type === 'pwdfield') return true;
	return type === 'field_enter_after_edit' && el?.type === 'textarea';
}

export interface FieldFlagAssociations {
	/** Element index -> the indices of its flags of each type, in source order (the last one wins) */
	byOwner: Map<number, Partial<Record<FieldFlagType, number[]>>>;
	/** Flag indices that belong to an element (hidden from the Elements list) */
	hidden: Set<number>;
}

/** Links field_close_on_enter[] and field_enter_after_edit[] to the named fields they act on */
export function associatedFieldFlags(
	elements: readonly Element[],
): FieldFlagAssociations {
	const byName = new Map<string, Partial<Record<FieldFlagType, number[]>>>();
	elements.forEach((el, i) => {
		if (
			el.type !== 'field_close_on_enter' &&
			el.type !== 'field_enter_after_edit'
		)
			return;
		const flags = byName.get(el.name) ?? {};
		const list = flags[el.type] ?? [];
		list.push(i);
		flags[el.type] = list;
		byName.set(el.name, flags);
	});
	const byOwner = new Map<number, Partial<Record<FieldFlagType, number[]>>>();
	const hidden = new Set<number>();
	elements.forEach((el, i) => {
		const name = elementName(el);
		const flags = name === undefined ? undefined : byName.get(name);
		if (!flags) return;
		const own: Partial<Record<FieldFlagType, number[]>> = {};
		for (const type of FIELD_FLAG_TYPES) {
			if (!flags[type] || !fieldFlagApplies(type, el)) continue;
			own[type] = flags[type];
			for (const j of flags[type]) hidden.add(j);
		}
		if (Object.keys(own).length) byOwner.set(i, own);
	});
	return { byOwner, hidden };
}

/** A field flag's effective value: the last one's, or undefined when there is none */
export function fieldFlagValue(
	elements: readonly Element[],
	indices: readonly number[] | undefined,
): boolean | undefined {
	const el = indices?.length
		? elements[indices[indices.length - 1]]
		: undefined;
	return el?.type === 'field_close_on_enter' ||
		el?.type === 'field_enter_after_edit'
		? isYes(el.value)
		: undefined;
}

/**
 * Edits that set one flag of the element at `owner` (named `name`) to `value`, or remove it when
 * undefined. The last existing flag is rewritten and earlier ones removed; a new flag goes right
 * after the element.
 */
export function fieldFlagEdits(
	source: string,
	result: ParseResult,
	owner: number,
	indices: readonly number[] | undefined,
	type: FieldFlagType,
	name: string,
	value: boolean | undefined,
): SourceEdit[] {
	const els = result.formspec.elements;
	const found = [...(indices ?? [])];
	const last = found.pop();
	const edits = found.map((i) => removal(source, result.ranges[i]));
	if (value === undefined) {
		if (last !== undefined) edits.push(removal(source, result.ranges[last]));
		return edits;
	}
	const cur = last === undefined ? undefined : els[last];
	const keep =
		(cur?.type === 'field_close_on_enter' ||
			cur?.type === 'field_enter_after_edit') &&
		cur.name === name &&
		isYes(cur.value) === value;
	if (keep) return edits;
	const text = serializeElement({ type, name, value: String(value) });
	if (last !== undefined) {
		edits.push({ ...elementRange(source, result.ranges[last]), text });
		return edits;
	}
	edits.push(insertion(source, result.ranges[owner].end, text));
	return edits;
}

/** The one span that differs between two texts: [start, oldEnd) in `before` became [start, newEnd) in `after` */
export function diffSpan(
	before: string,
	after: string,
): { start: number; oldEnd: number; newEnd: number } {
	let start = 0;
	const max = Math.min(before.length, after.length);
	while (start < max && before[start] === after[start]) start++;
	let tail = 0;
	while (
		tail < max - start &&
		before[before.length - 1 - tail] === after[after.length - 1 - tail]
	)
		tail++;
	return { start, oldEnd: before.length - tail, newEnd: after.length - tail };
}

/** Where an offset in `before` lands in `after`, or null when the change covers it */
export function mapOffset(
	before: string,
	after: string,
	offset: number,
): number | null {
	const { start, oldEnd, newEnd } = diffSpan(before, after);
	if (offset < start) return offset;
	if (offset >= oldEnd) return offset + newEnd - oldEnd;
	return null;
}

/** Where an element in `before` may start in `after`, likeliest first: an edit that begins at its start and stays inside it (a new type name) keeps it there */
export function mapElementStart(
	before: string,
	after: string,
	range: Range,
): number[] {
	const out: number[] = [];
	const mapped = mapOffset(before, after, range.start);
	if (mapped !== null) out.push(mapped);
	const { start, oldEnd } = diffSpan(before, after);
	if (start === range.start && oldEnd <= range.end && mapped !== start)
		out.push(start);
	return out;
}
