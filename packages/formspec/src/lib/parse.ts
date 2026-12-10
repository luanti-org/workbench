// Formspec string -> elements, following GUIFormSpecMenu::regenerateGui and the parse* functions.
import { parseColor } from './color';
import type { ArrowVisibility } from './scrollbar';
import { parseMiddleRect } from './textures';
import {
	atof,
	atoi,
	isNumber,
	isYes,
	splitEscaped,
	trim,
	unescapeString,
} from './tokenize';

/** formspec_version the engine knows; newer forms may carry extra element args */
export const FORMSPEC_API_VERSION = 12;

export interface Vec2 {
	x: number;
	y: number;
}

export interface Header {
	/** formspec_version[], 1 when absent */
	version: number;
	size?: { w: number; h: number; fixed: boolean };
	position?: Vec2;
	anchor?: Vec2;
	padding?: Vec2;
	noPrepend: boolean;
	/** Explicit real_coordinates[] in the header */
	realCoordinates?: boolean;
}

export type ButtonType =
	| 'button'
	| 'button_exit'
	| 'button_url'
	| 'button_url_exit';

const BUTTON_TYPES: ReadonlySet<string> = new Set<ButtonType>([
	'button',
	'button_exit',
	'button_url',
	'button_url_exit',
]);

export function isButtonType(type: string): type is ButtonType {
	return BUTTON_TYPES.has(type);
}

export function isButtonElement(el: Element | undefined): el is ButtonElement {
	return el !== undefined && BUTTON_TYPES.has(el.type);
}

export function isUrlButtonType(
	type: string,
): type is 'button_url' | 'button_url_exit' {
	return type === 'button_url' || type === 'button_url_exit';
}

export type ImageButtonType = 'image_button' | 'image_button_exit';

export function isImageButtonType(type: string): type is ImageButtonType {
	return type === 'image_button' || type === 'image_button_exit';
}

export function isImageButtonElement(
	el: Element | undefined,
): el is ImageButtonElement {
	return el !== undefined && isImageButtonType(el.type);
}

export interface ImageElement {
	type: 'image';
	x: number;
	y: number;
	/** Undefined for the 2-argument form image[X,Y;texture] */
	w?: number;
	h?: number;
	/** Unescaped texture name */
	texture: string;
	/** Optional 9-slice middle rect (formspec_version >= 6) */
	middle?: string;
}

export interface AnimatedImageElement {
	type: 'animated_image';
	x: number;
	y: number;
	w: number;
	h: number;
	name: string;
	/** Unescaped texture name */
	texture: string;
	frameCount: number;
	frameDuration: number;
	/** Optional 1-based starting frame */
	frameStart?: number;
	/** Optional 9-slice middle rect (formspec_version >= 6) */
	middle?: string;
}

export interface BackgroundElement {
	type: 'background' | 'background9';
	x: number;
	y: number;
	w: number;
	h: number;
	/** Unescaped texture name */
	texture: string;
	/** Undefined when the 4th argument is omitted */
	autoClip?: boolean;
	/** Optional 9-slice middle rect */
	middle?: string;
}

export interface ImageButtonElement {
	type: ImageButtonType;
	x: number;
	y: number;
	w: number;
	h: number;
	/** Unescaped texture name */
	texture: string;
	name: string;
	/** Unescaped label */
	label: string;
	/** Undefined when omitted (5-arg syntax) */
	noclip?: boolean;
	/** Undefined when omitted (5-arg syntax) */
	drawBorder?: boolean;
	/** Unescaped pressed texture name; undefined when 8th arg omitted */
	pressedTexture?: string;
}

export interface ButtonElement {
	type: ButtonType;
	x: number;
	y: number;
	w: number;
	h: number;
	name: string;
	/** Unescaped display text */
	label: string;
	/** URL for button_url and button_url_exit */
	url?: string;
}

export interface BgcolorElement {
	type: 'bgcolor';
	/** Raw args; undefined when omitted */
	color?: string;
	fullscreen?: string;
	fbgcolor?: string;
}

/** label[X,Y;text], or the area form label[X,Y;W,H;text] when w and h are set */
export interface LabelElement {
	type: 'label';
	x: number;
	y: number;
	w?: number;
	h?: number;
	/** Unescaped text */
	text: string;
}

export interface VertlabelElement {
	type: 'vertlabel';
	x: number;
	y: number;
	/** Unescaped text */
	text: string;
}

export interface BoxElement {
	type: 'box';
	x: number;
	y: number;
	w: number;
	h: number;
	color: string;
}

export interface FieldElement {
	type: 'field';
	x: number;
	y: number;
	w: number;
	h: number;
	name: string;
	/** Unescaped label */
	label: string;
	/** Unescaped default text */
	default: string;
}

/** Multi-line field; without a name it is a read-only multi-line label */
export interface TextareaElement {
	type: 'textarea';
	x: number;
	y: number;
	w: number;
	h: number;
	name: string;
	/** Unescaped label */
	label: string;
	/** Unescaped default text */
	default: string;
}

export interface TextlistElement {
	type: 'textlist';
	x: number;
	y: number;
	w: number;
	h: number;
	name: string;
	/** Unescaped items; a "#RRGGBB" prefix is kept as text */
	items: string[];
	/** 1-based row from the 5th argument; undefined when it is omitted or empty */
	selected?: number;
	/** Undefined when the 6th argument is omitted */
	transparent?: boolean;
}

export interface PwdfieldElement {
	type: 'pwdfield';
	x: number;
	y: number;
	w: number;
	h: number;
	name: string;
	/** Unescaped label */
	label: string;
}

export interface SetFocusElement {
	type: 'set_focus';
	name: string;
	force?: string;
}

/** allow_close[]: the whole body is read with is_yes() */
export interface AllowCloseElement {
	type: 'allow_close';
	value: string;
}

/** field_close_on_enter[] / field_enter_after_edit[]: a flag the engine looks up by field name */
export interface FieldFlagElement {
	type: 'field_close_on_enter' | 'field_enter_after_edit';
	name: string;
	value: string;
}

/** list[location;list;X,Y;W,H;start]: W,H count slots */
export interface ListElement {
	type: 'list';
	location: string;
	list: string;
	x: number;
	y: number;
	w: number;
	h: number;
	/** Index of the first slot shown; undefined when omitted or empty */
	start?: number;
}

/** listring[], or listring[location;list] when both are given */
export interface ListringElement {
	type: 'listring';
	location?: string;
	list?: string;
}

/** listcolors[]: raw colour strings, kept even when invalid since the engine then keeps the previous colour */
export interface ListcolorsElement {
	type: 'listcolors';
	slotBg: string;
	slotBgHover: string;
	slotBorder?: string;
	/** Only with all five arguments */
	tooltipBg?: string;
	tooltipText?: string;
}

export interface CheckboxElement {
	type: 'checkbox';
	x: number;
	y: number;
	name: string;
	/** Unescaped label */
	label: string;
	/** Undefined when the 4th argument is omitted */
	selected?: boolean;
}

export interface ElementTooltip {
	type: 'tooltip';
	mode: 'name';
	name: string;
	/** Unescaped text */
	text: string;
	bgcolor?: string;
	fontcolor?: string;
}

export interface AreaTooltip {
	type: 'tooltip';
	mode: 'area';
	x: number;
	y: number;
	w: number;
	h: number;
	/** Unescaped text */
	text: string;
	bgcolor?: string;
	fontcolor?: string;
}

export type TooltipElement = ElementTooltip | AreaTooltip;

/** A scroll_container: clips what it holds to W,H, scrolled by the scrollbar of that name */
export interface ScrollSpec {
	w: number;
	h: number;
	scrollbar: string;
	/** Verbatim: the engine only warns about values other than vertical/horizontal */
	orientation: string;
	/** Raw text, empty or absent for the default of 0.1 */
	factor?: string;
	/** Raw text, absent when not given */
	padding?: string;
}

/** Offsets the positions of the elements up to its container_end; a scroll_container when `scroll` is set */
export interface ContainerElement {
	type: 'container';
	x: number;
	y: number;
	scroll?: ScrollSpec;
}

/** `scroll` marks a scroll_container_end[] */
export interface ContainerEndElement {
	type: 'container_end';
	scroll?: true;
}

/** scrollbar[X,Y;W,H;orientation;name;value] */
export interface ScrollbarElement {
	type: 'scrollbar';
	x: number;
	y: number;
	w: number;
	h: number;
	/** Verbatim: engine treats 'vertical' as vertical, anything else as horizontal */
	orientation: string;
	name: string;
	value: number;
}

/** scrollbaroptions[opt1;opt2;...], stateful for following scrollbar[] elements */
export interface ScrollbarOptionsElement {
	type: 'scrollbaroptions';
	min?: number;
	max?: number;
	smallstep?: number;
	largestep?: number;
	thumbsize?: number;
	arrows?: ArrowVisibility;
}

/** tabheader[X,Y;[W,][H;]name;cap1,...;current_tab[;transparent;draw_border]] */
export interface TabheaderElement {
	type: 'tabheader';
	x: number;
	y: number;
	/** Undefined when width is automatic (form width) */
	w?: number;
	/** Undefined when height is default (btnHeight * 2) */
	h?: number;
	name: string;
	/** Unescaped tab captions */
	captions: string[];
	/** 1-based selected tab index */
	currentTab: number;
	/** Undefined when omitted (4-arg syntax) */
	transparent?: boolean;
	/** Undefined when omitted (4-arg syntax) */
	drawBorder?: boolean;
}

/** dropdown[X,Y;W[,H];name;item1,item2,...;selected_idx[;index_event]] */
export interface DropdownElement {
	type: 'dropdown';
	x: number;
	y: number;
	w: number;
	/** Undefined when only W is given (defaults to 1 in real coordinates) */
	h?: number;
	name: string;
	/** Unescaped items */
	items: string[];
	/** 1-based selected index (0 for none); undefined when empty */
	selected?: number;
	/** Undefined when the 6th argument is omitted */
	indexEvent?: boolean;
}

/** Anything the preview does not model, kept verbatim for serializing */
export interface RawElement {
	type: 'raw';
	name: string;
	body: string;
}

export type Element =
	| ButtonElement
	| ImageButtonElement
	| ImageElement
	| AnimatedImageElement
	| BackgroundElement
	| LabelElement
	| VertlabelElement
	| BoxElement
	| FieldElement
	| TextareaElement
	| TextlistElement
	| PwdfieldElement
	| SetFocusElement
	| AllowCloseElement
	| FieldFlagElement
	| ListElement
	| ListringElement
	| ListcolorsElement
	| CheckboxElement
	| BgcolorElement
	| TooltipElement
	| ContainerElement
	| ContainerEndElement
	| ScrollbarElement
	| ScrollbarOptionsElement
	| TabheaderElement
	| DropdownElement
	| RawElement;

export interface Formspec {
	header: Header;
	elements: Element[];
}

export interface Diagnostic {
	level: 'error' | 'warning' | 'info';
	message: string;
	/** Source offsets of the element string the diagnostic is about */
	start: number;
	end: number;
}

export type HeaderKey = 'version' | 'size' | 'position' | 'anchor' | 'padding';

export interface ParseResult {
	formspec: Formspec;
	diagnostics: Diagnostic[];
	/** Source range of each entry in formspec.elements */
	ranges: { start: number; end: number }[];
	/** Source range of the header element that set each header value (the last one when repeated) */
	headerRanges: Partial<Record<HeaderKey, { start: number; end: number }>>;
	/** Where the header ends and body elements start */
	headerEnd: number;
}

/** Element names in GUIFormSpecMenu::element_parsers */
const ENGINE_ELEMENTS = new Set(
	(
		'container container_end list listring checkbox image animated_image item_image button button_exit ' +
		'button_url button_url_exit button_key background background9 tableoptions tablecolumns table textlist ' +
		'dropdown field_enter_after_edit field_close_on_enter pwdfield field textarea hypertext label vertlabel ' +
		'item_image_button image_button image_button_exit tabheader box bgcolor listcolors listimages tooltip ' +
		'hypertip scrollbar real_coordinates style style_type scrollbaroptions scroll_container ' +
		'scroll_container_end set_focus model allow_close'
	).split(' '),
);

/** Elements the preview models; failed ones are kept raw but already reported */
const SUPPORTED = new Set([
	'button',
	'button_exit',
	'button_url',
	'button_url_exit',
	'image',
	'animated_image',
	'background',
	'background9',
	'image_button',
	'image_button_exit',
	'label',
	'vertlabel',
	'box',
	'field',
	'textarea',
	'textlist',
	'pwdfield',
	'set_focus',
	'allow_close',
	'field_close_on_enter',
	'field_enter_after_edit',
	'list',
	'listring',
	'listcolors',
	'checkbox',
	'bgcolor',
	'tooltip',
	'container',
	'container_end',
	'scroll_container',
	'scroll_container_end',
	'scrollbar',
	'scrollbaroptions',
	'tabheader',
	'dropdown',
]);

const HEADER_ELEMENTS = new Set([
	'size',
	'invsize',
	'position',
	'anchor',
	'padding',
	'no_prepend',
]);

interface Piece {
	text: string;
	start: number;
	end: number;
}

class Parser {
	readonly diagnostics: Diagnostic[] = [];
	readonly elements: Element[] = [];
	readonly ranges: { start: number; end: number }[] = [];
	readonly header: Header = { version: 1, noPrepend: false };
	private piece: Piece = { text: '', start: 0, end: 0 };

	report(level: Diagnostic['level'], message: string) {
		this.diagnostics.push({
			level,
			message,
			start: this.piece.start,
			end: this.piece.end,
		});
	}

	at(piece: Piece) {
		this.piece = piece;
	}

	/** precheckElement() */
	args(name: string, body: string, min: number, max: number): string[] | null {
		const parts = splitEscaped(body, ';');
		if (
			parts.length >= min &&
			(parts.length <= max || this.header.version > FORMSPEC_API_VERSION)
		)
			return parts;
		const want = min === max ? `${min}` : `${min} to ${max}`;
		this.report(
			'error',
			`${name}: expected ${want} arguments separated by ';', got ${parts.length}; skipped`,
		);
		return null;
	}

	vec2(name: string, what: string, text: string): Vec2 | null {
		const v = splitEscaped(text, ',');
		if (v.length !== 2) {
			this.report(
				'error',
				`${name}: invalid ${what} "${text}", expected X,Y; skipped`,
			);
			return null;
		}
		return { x: atof(v[0]), y: atof(v[1]) };
	}

	push(el: Element) {
		this.elements.push(el);
		this.ranges.push({ start: this.piece.start, end: this.piece.end });
	}

	raw(name: string, body: string) {
		this.push({ type: 'raw', name, body });
	}
}

/** Splits on ']' and keeps each piece's source offsets (escapes are kept, so lengths match) */
function pieces(src: string): Piece[] {
	const out: Piece[] = [];
	let start = 0;
	for (const text of splitEscaped(src, ']')) {
		const end = start + text.length;
		out.push({ text, start, end: Math.min(end + 1, src.length) });
		start = end + 1;
	}
	return out;
}

/** split(element, '[') with the type trimmed, as the *Direct() header parsers do */
function headerParts(text: string): { type: string; parts: string[] } {
	const parts = splitEscaped(text, '[');
	return { type: trim(parts[0]), parts };
}

function parseSize(p: Parser, description: string) {
	// parseSize splits on ',' only, so a ';' ends the second number
	const parts = splitEscaped(description, ',');
	if (
		parts.length === 2 ||
		parts.length === 3 ||
		(parts.length > 3 && p.header.version > FORMSPEC_API_VERSION)
	) {
		const h = parts[1].includes(';')
			? parts[1].slice(0, parts[1].indexOf(';'))
			: parts[1];
		p.header.size = {
			w: Math.max(0, atof(parts[0])),
			h: Math.max(0, atof(h)),
			fixed: parts.length === 3 && parts[2] === 'true',
		};
		return;
	}
	p.report(
		'error',
		`size: expected W,H or W,H,fixed, got ${parts.length} values; skipped`,
	);
}

function parseVec2Header(
	p: Parser,
	name: 'position' | 'anchor' | 'padding',
	description: string,
) {
	const args = p.args(name, description, 1, 1);
	if (!args) return;
	const v = p.vec2(name, 'value', args[0]);
	if (v) p.header[name] = v;
}

function parseButton(
	p: Parser,
	type: ButtonElement['type'],
	body: string,
): boolean {
	const haveUrl = isUrlButtonType(type);
	const expected = haveUrl ? 5 : 4;
	const args = p.args(type, body, expected, expected);
	if (!args) return false;
	const pos = p.vec2(type, 'position', args[0]);
	if (!pos) return false;
	const geom = p.vec2(type, 'size', args[1]);
	if (!geom) return false;
	if (!p.header.size)
		p.report('warning', `${type}: used without a size[] element`);
	const el: ButtonElement = {
		type,
		x: pos.x,
		y: pos.y,
		w: geom.x,
		h: geom.y,
		name: args[2],
		label: unescapeString(args[3]),
	};
	if (haveUrl) el.url = args[4];
	p.push(el);
	return true;
}

function parseLabel(p: Parser, body: string): boolean {
	const args = p.args('label', body, 2, 3);
	if (!args) return false;
	const pos = p.vec2('label', 'position', args[0]);
	if (!pos) return false;
	if (!p.header.size)
		p.report('warning', 'label: used without a size[] element');
	if (args.length === 3) {
		const geom = p.vec2('label', 'size', args[1]);
		if (!geom) return false;
		p.push({
			type: 'label',
			x: pos.x,
			y: pos.y,
			w: geom.x,
			h: geom.y,
			text: unescapeString(args[2]),
		});
	} else {
		p.push({
			type: 'label',
			x: pos.x,
			y: pos.y,
			text: unescapeString(args[1]),
		});
	}
	return true;
}

function parseVertlabel(p: Parser, body: string): boolean {
	const args = p.args('vertlabel', body, 2, 2);
	if (!args) return false;
	const pos = p.vec2('vertlabel', 'position', args[0]);
	if (!pos) return false;
	if (!p.header.size)
		p.report('warning', 'vertlabel: used without a size[] element');
	p.push({
		type: 'vertlabel',
		x: pos.x,
		y: pos.y,
		text: unescapeString(args[1]),
	});
	return true;
}

function parseBox(p: Parser, body: string): boolean {
	const args = p.args('box', body, 3, 3);
	if (!args) return false;
	const pos = p.vec2('box', 'position', args[0]);
	if (!pos) return false;
	const geom = p.vec2('box', 'size', args[1]);
	if (!geom) return false;
	if (args[2] && !parseColor(args[2], 0x8c))
		p.report('warning', `box: invalid color "${args[2]}"; drawn transparent`);
	p.push({
		type: 'box',
		x: pos.x,
		y: pos.y,
		w: geom.x,
		h: geom.y,
		color: args[2],
	});
	return true;
}

/** field[] and textarea[] share parseField(): 3 or 4 arguments make the unpositioned form */
function parseField(
	p: Parser,
	type: 'field' | 'textarea',
	body: string,
): boolean {
	const args = p.args(type, body, 3, 5);
	if (!args) return false;
	if (args.length === 3 || args.length === 4) {
		p.report(
			'warning',
			`${type}: unpositioned 3/4-argument form is not supported in the preview`,
		);
		return false;
	}
	const pos = p.vec2(type, 'position', args[0]);
	if (!pos) return false;
	const geom = p.vec2(type, 'size', args[1]);
	if (!geom) return false;
	if (!p.header.size)
		p.report('warning', `${type}: used without a size[] element`);
	p.push({
		type,
		x: pos.x,
		y: pos.y,
		w: geom.x,
		h: geom.y,
		name: args[2],
		label: unescapeString(args[3]),
		default: unescapeString(args[4]),
	});
	return true;
}

function parseTextlist(p: Parser, body: string): boolean {
	const args = p.args('textlist', body, 4, 6);
	if (!args) return false;
	const pos = p.vec2('textlist', 'position', args[0]);
	if (!pos) return false;
	const geom = p.vec2('textlist', 'size', args[1]);
	if (!geom) return false;
	if (!p.header.size)
		p.report('warning', 'textlist: used without a size[] element');
	const items = args[3]
		? splitEscaped(args[3], ',').map((item) => unescapeString(item))
		: [];
	if (items.some((item) => /^#[0-9a-fA-F]{6}/.test(item)))
		p.report(
			'info',
			'textlist: #RRGGBB item colors are not shown in the preview yet',
		);
	const el: TextlistElement = {
		type: 'textlist',
		x: pos.x,
		y: pos.y,
		w: geom.x,
		h: geom.y,
		name: args[2],
		items,
	};
	if (args.length >= 5 && args[4] !== '') el.selected = atoi(args[4]);
	if (args.length >= 6) el.transparent = isYes(args[5]);
	p.push(el);
	return true;
}

function parsePwdfield(p: Parser, body: string): boolean {
	const args = p.args('pwdfield', body, 4, 4);
	if (!args) return false;
	const pos = p.vec2('pwdfield', 'position', args[0]);
	if (!pos) return false;
	const geom = p.vec2('pwdfield', 'size', args[1]);
	if (!geom) return false;
	p.push({
		type: 'pwdfield',
		x: pos.x,
		y: pos.y,
		w: geom.x,
		h: geom.y,
		name: args[2],
		label: unescapeString(args[3]),
	});
	return true;
}

function parseSetFocus(p: Parser, body: string): boolean {
	const args = p.args('set_focus', body, 1, 2);
	if (!args) return false;
	const el: SetFocusElement = { type: 'set_focus', name: args[0] };
	if (args.length >= 2) el.force = args[1];
	p.push(el);
	return true;
}

function parseFieldFlag(
	p: Parser,
	type: FieldFlagElement['type'],
	body: string,
): boolean {
	const args = p.args(type, body, 2, 2);
	if (!args) return false;
	p.push({ type, name: args[0], value: args[1] });
	return true;
}

function parseList(p: Parser, body: string): boolean {
	const args = p.args('list', body, 4, 5);
	if (!args) return false;
	const pos = p.vec2('list', 'position', args[2]);
	if (!pos) return false;
	if (!p.vec2('list', 'size', args[3])) return false;
	// Slot counts are read with stoi, so 2.5 is 2
	const [w, h] = splitEscaped(args[3], ',').map(atoi);
	const start = args.length === 5 && args[4] !== '' ? atoi(args[4]) : undefined;
	if (w <= 0 || h <= 0 || (start ?? 0) < 0) {
		p.report(
			'error',
			'list: slot counts must be at least 1 and the start index at least 0; skipped',
		);
		return false;
	}
	if (!p.header.size)
		p.report('warning', 'list: used without a size[] element');
	const el: ListElement = {
		type: 'list',
		location: args[0],
		list: args[1],
		x: pos.x,
		y: pos.y,
		w,
		h,
	};
	if (start !== undefined) el.start = start;
	p.push(el);
	return true;
}

function parseListring(p: Parser, body: string): boolean {
	if (body === '') {
		p.push({ type: 'listring' });
		return true;
	}
	const parts = splitEscaped(body, ';');
	if (parts.length !== 2) {
		p.report(
			'error',
			`listring: expected no arguments or 2 separated by ';', got ${parts.length}; skipped`,
		);
		return false;
	}
	p.push({ type: 'listring', location: parts[0], list: parts[1] });
	return true;
}

function parseListcolors(p: Parser, body: string): boolean {
	const args = p.args('listcolors', body, 2, 5);
	if (!args) return false;
	if (args.length === 4) {
		p.report(
			'error',
			"listcolors: expected 2, 3 or 5 arguments separated by ';', got 4; skipped",
		);
		return false;
	}
	const names = [
		'slot',
		'hovered slot',
		'slot border',
		'tooltip background',
		'tooltip text',
	];
	for (let k = 0; k < Math.min(args.length, 5); k++) {
		if (!parseColor(args[k]))
			p.report(
				'warning',
				`listcolors: invalid ${names[k]} colour "${args[k]}"; the previous one is kept`,
			);
	}
	const el: ListcolorsElement = {
		type: 'listcolors',
		slotBg: args[0],
		slotBgHover: args[1],
	};
	if (args.length >= 3) el.slotBorder = args[2];
	if (args.length >= 5) {
		el.tooltipBg = args[3];
		el.tooltipText = args[4];
	}
	p.push(el);
	return true;
}

function parseCheckbox(p: Parser, body: string): boolean {
	const args = p.args('checkbox', body, 3, 4);
	if (!args) return false;
	const pos = p.vec2('checkbox', 'position', args[0]);
	if (!pos) return false;
	const el: CheckboxElement = {
		type: 'checkbox',
		x: pos.x,
		y: pos.y,
		name: args[1],
		label: unescapeString(args[2]),
	};
	if (args.length >= 4) el.selected = isYes(args[3]);
	p.push(el);
	return true;
}

function parseContainer(p: Parser, body: string): boolean {
	// The engine splits on ',' only, so a ';' ends the Y value
	const parts = splitEscaped(body, ',');
	if (parts.length < 2) {
		p.report(
			'error',
			`container: expected X,Y, got ${parts.length} values; skipped`,
		);
		return false;
	}
	const y = parts[1].includes(';')
		? parts[1].slice(0, parts[1].indexOf(';'))
		: parts[1];
	p.push({ type: 'container', x: atof(parts[0]), y: atof(y) });
	return true;
}

function parseScrollContainer(p: Parser, body: string): boolean {
	const args = p.args('scroll_container', body, 4, 6);
	if (!args) return false;
	const pos = p.vec2('scroll_container', 'position', args[0]);
	const geom = p.vec2('scroll_container', 'size', args[1]);
	if (!pos || !geom) return false;
	const scroll: ScrollSpec = {
		w: geom.x,
		h: geom.y,
		scrollbar: args[2],
		orientation: args[3],
	};
	if (args.length > 4) scroll.factor = args[4];
	if (args.length > 5) scroll.padding = args[5];
	p.push({ type: 'container', x: pos.x, y: pos.y, scroll });
	return true;
}

function parseScrollBar(p: Parser, body: string): boolean {
	const args = p.args('scrollbar', body, 5, 5);
	if (!args) return false;
	const pos = p.vec2('scrollbar', 'position', args[0]);
	const geom = p.vec2('scrollbar', 'size', args[1]);
	if (!pos || !geom) return false;
	p.push({
		type: 'scrollbar',
		x: pos.x,
		y: pos.y,
		w: geom.x,
		h: geom.y,
		orientation: args[2],
		name: args[3],
		value: atoi(args[4]),
	});
	return true;
}

function parseScrollBarOptions(p: Parser, body: string): boolean {
	const el: ScrollbarOptionsElement = { type: 'scrollbaroptions' };
	if (!body) {
		p.report('warning', 'scrollbaroptions: empty option list');
		p.push(el);
		return true;
	}
	const parts = body.split(';');
	for (const part of parts) {
		const eq = part.split('=');
		if (eq.length !== 2) {
			p.report('warning', `scrollbaroptions: invalid option syntax "${part}"`);
			continue;
		}
		const [key, rawVal] = eq;
		if (key === 'min') {
			el.min = atoi(rawVal);
		} else if (key === 'max') {
			el.max = atoi(rawVal);
		} else if (key === 'smallstep') {
			el.smallstep = atoi(rawVal);
		} else if (key === 'largestep') {
			el.largestep = atoi(rawVal);
		} else if (key === 'thumbsize') {
			el.thumbsize = atoi(rawVal);
		} else if (key === 'arrows') {
			const v = trim(rawVal);
			if (v === 'hide' || v === 'show' || v === 'default') {
				el.arrows = v;
			} else {
				el.arrows = 'default';
				p.report(
					'warning',
					`scrollbaroptions: unknown arrows value "${v}", using default`,
				);
			}
		} else {
			p.report('warning', `scrollbaroptions: unknown option "${key}"`);
		}
	}
	p.push(el);
	return true;
}

function parseBgcolor(p: Parser, body: string): boolean {
	const args = p.args('bgcolor', body, 1, 3);
	if (!args) return false;
	if (args.length > 2 && p.header.version < 3) {
		p.report(
			'error',
			'bgcolor: the third argument needs formspec_version 3 or later; skipped',
		);
		return false;
	}
	const el: BgcolorElement = { type: 'bgcolor' };
	if (args.length >= 1) el.color = args[0];
	if (args.length >= 2) el.fullscreen = args[1];
	if (args.length >= 3) el.fbgcolor = args[2];
	p.push(el);
	return true;
}

function parseTooltip(p: Parser, body: string): boolean {
	const args = p.args('tooltip', body, 2, 5);
	if (!args) return false;
	const rectMode = args[0].includes(',');
	const baseSize = rectMode ? 3 : 2;
	if (args.length !== baseSize && args.length !== baseSize + 2) {
		p.report(
			'error',
			`tooltip: expected ${baseSize} or ${baseSize + 2} arguments separated by ';', got ${args.length}; skipped`,
		);
		return false;
	}
	let bgcolor: string | undefined;
	let fontcolor: string | undefined;
	if (args.length === baseSize + 2) {
		if (!parseColor(args[baseSize]) || !parseColor(args[baseSize + 1])) {
			p.report(
				'error',
				`tooltip: invalid color "${args[baseSize]}" or "${args[baseSize + 1]}"; skipped`,
			);
			return false;
		}
		bgcolor = args[baseSize];
		fontcolor = args[baseSize + 1];
	}
	const colors =
		bgcolor !== undefined && fontcolor !== undefined
			? { bgcolor, fontcolor }
			: {};
	if (rectMode) {
		const pos = p.vec2('tooltip', 'position', args[0]);
		if (!pos) return false;
		const geom = p.vec2('tooltip', 'size', args[1]);
		if (!geom) return false;
		p.push({
			type: 'tooltip',
			mode: 'area',
			x: pos.x,
			y: pos.y,
			w: geom.x,
			h: geom.y,
			text: unescapeString(args[2]),
			...colors,
		});
	} else {
		p.push({
			type: 'tooltip',
			mode: 'name',
			name: args[0],
			text: unescapeString(args[1]),
			...colors,
		});
	}
	return true;
}

/** parseVersionDirect(): note the number is not trimmed */
function versionOf(text: string): number | null {
	if (!text) return null;
	const parts = splitEscaped(text, '[');
	if (
		parts.length < 2 ||
		trim(parts[0]) !== 'formspec_version' ||
		!isNumber(parts[1])
	)
		return null;
	return Number.parseInt(parts[1], 10);
}

function parseTabheader(p: Parser, body: string): boolean {
	const args = p.args('tabheader', body, 4, 7);
	if (!args) return false;
	if (args.length === 5) {
		p.report(
			'error',
			"tabheader: expected 4, 6, or 7 arguments separated by ';', got 5; skipped",
		);
		return false;
	}
	const pos = p.vec2('tabheader', 'position', args[0]);
	if (!pos) return false;
	let i = 0;
	let w: number | undefined;
	let h: number | undefined;
	if (args.length >= 7) {
		i = 1;
		const g = splitEscaped(args[1], ',');
		if (g.length === 1) {
			h = atof(g[0]);
		} else if (g.length === 2) {
			w = atof(g[0]);
			h = atof(g[1]);
		} else {
			p.report(
				'error',
				`tabheader: invalid size "${args[1]}", expected H or W,H; skipped`,
			);
			return false;
		}
	}
	const name = args[i + 1];
	const captions = args[i + 2]
		? splitEscaped(args[i + 2], ',').map((c) => unescapeString(c))
		: [];
	const currentTab = atoi(args[i + 3]);
	const el: TabheaderElement = {
		type: 'tabheader',
		x: pos.x,
		y: pos.y,
		name,
		captions,
		currentTab,
	};
	if (w !== undefined) el.w = w;
	if (h !== undefined) el.h = h;
	if (args.length >= 6 + i) {
		el.transparent = args[4 + i] === 'true';
		el.drawBorder = args[5 + i] !== 'false';
	}
	p.push(el);
	return true;
}

function parseDropdown(p: Parser, body: string): boolean {
	const args = p.args('dropdown', body, 5, 6);
	if (!args) return false;
	const pos = p.vec2('dropdown', 'position', args[0]);
	if (!pos) return false;
	const g = splitEscaped(args[1], ',');
	let w: number;
	let h: number | undefined;
	if (g.length === 1) {
		w = atof(g[0]);
	} else if (g.length === 2) {
		w = atof(g[0]);
		h = atof(g[1]);
	} else {
		p.report(
			'error',
			`dropdown: invalid size "${args[1]}", expected W or W,H; skipped`,
		);
		return false;
	}
	const items = args[3]
		? splitEscaped(args[3], ',').map((item) => unescapeString(item))
		: [];
	const el: DropdownElement = {
		type: 'dropdown',
		x: pos.x,
		y: pos.y,
		w,
		name: args[2],
		items,
	};
	if (h !== undefined) el.h = h;
	if (args[4] !== '') el.selected = atoi(args[4]);
	if (args.length >= 6) el.indexEvent = isYes(args[5]);
	p.push(el);
	return true;
}

function parseImage(p: Parser, body: string): boolean {
	const args = p.args('image', body, 2, 4);
	if (!args) return false;
	const pos = p.vec2('image', 'position', args[0]);
	if (!pos) return false;
	let geom: Vec2 | null = null;
	if (args.length >= 3) {
		geom = p.vec2('image', 'size', args[1]);
		if (!geom) return false;
	}
	if (!p.header.size)
		p.report('warning', 'image: used without a size[] element');
	const texture = unescapeString(args[args.length >= 3 ? 2 : 1]);
	const el: ImageElement = {
		type: 'image',
		x: pos.x,
		y: pos.y,
		texture,
	};
	if (geom) {
		el.w = geom.x;
		el.h = geom.y;
	}
	if (args.length >= 4) {
		el.middle = args[3];
		if (args[3] && !parseMiddleRect(args[3]))
			p.report(
				'warning',
				`image: invalid middle rect "${args[3]}", expected X, X,Y, or X1,Y1,X2,Y2`,
			);
	}
	p.push(el);
	return true;
}

function parseAnimatedImage(p: Parser, body: string): boolean {
	const args = p.args('animated_image', body, 6, 8);
	if (!args) return false;
	const pos = p.vec2('animated_image', 'position', args[0]);
	if (!pos) return false;
	const geom = p.vec2('animated_image', 'size', args[1]);
	if (!geom) return false;
	if (!p.header.size)
		p.report('warning', 'animated_image: used without a size[] element');
	const el: AnimatedImageElement = {
		type: 'animated_image',
		x: pos.x,
		y: pos.y,
		w: geom.x,
		h: geom.y,
		name: args[2],
		texture: unescapeString(args[3]),
		frameCount: atoi(args[4]),
		frameDuration: atoi(args[5]),
	};
	if (args.length >= 7 && args[6] !== '') el.frameStart = atoi(args[6]);
	if (args.length >= 8) {
		el.middle = args[7];
		if (args[7] && !parseMiddleRect(args[7]))
			p.report(
				'warning',
				`animated_image: invalid middle rect "${args[7]}", expected X, X,Y, or X1,Y1,X2,Y2`,
			);
	}
	p.push(el);
	return true;
}

function parseBackground(
	p: Parser,
	type: 'background' | 'background9',
	body: string,
): boolean {
	const args = p.args(type, body, 3, 5);
	if (!args) return false;
	const pos = p.vec2(type, 'position', args[0]);
	if (!pos) return false;
	const geom = p.vec2(type, 'size', args[1]);
	if (!geom) return false;
	const autoClip = args.length >= 4 ? isYes(args[3]) : undefined;
	if (!p.header.size && !autoClip)
		p.report('warning', `${type}: used without a size[] element`);
	const el: BackgroundElement = {
		type,
		x: pos.x,
		y: pos.y,
		w: geom.x,
		h: geom.y,
		texture: unescapeString(args[2]),
	};
	if (autoClip !== undefined) el.autoClip = autoClip;
	if (args.length >= 5) {
		el.middle = args[4];
		if (args[4] && !parseMiddleRect(args[4]))
			p.report(
				'warning',
				`${type}: invalid middle rect "${args[4]}", expected X, X,Y, or X1,Y1,X2,Y2`,
			);
	}
	p.push(el);
	return true;
}

function parseImageButton(
	p: Parser,
	type: ImageButtonType,
	body: string,
): boolean {
	const args = p.args(type, body, 5, 8);
	if (!args) return false;
	if (args.length === 6) {
		p.report(
			'error',
			`${type}: expected 5, 7, or 8 arguments separated by ';', got 6; skipped`,
		);
		return false;
	}
	const pos = p.vec2(type, 'position', args[0]);
	if (!pos) return false;
	const geom = p.vec2(type, 'size', args[1]);
	if (!geom) return false;
	if (!p.header.size)
		p.report('warning', `${type}: used without a size[] element`);
	const el: ImageButtonElement = {
		type,
		x: pos.x,
		y: pos.y,
		w: geom.x,
		h: geom.y,
		texture: unescapeString(args[2]),
		name: args[3],
		label: unescapeString(args[4]),
	};
	if (args.length >= 7) {
		el.noclip = args[5] === '' ? false : isYes(args[5]);
		el.drawBorder = args[6] === '' ? true : isYes(args[6]);
	}
	if (args.length >= 8) el.pressedTexture = unescapeString(args[7]);
	p.push(el);
	return true;
}

function parseBodyElement(p: Parser, text: string) {
	if (!text) return;
	if (versionOf(text) !== null) {
		p.report(
			'warning',
			'formspec_version[] should be the first element; the preview ignores this one',
		);
		p.raw('formspec_version', text.slice(text.indexOf('[') + 1));
		return;
	}
	const bracket = text.indexOf('[');
	if (bracket === -1) {
		if (trim(text))
			p.report('warning', `ignored text without '[': "${trim(text)}"`);
		return;
	}
	const name = trim(text.slice(0, bracket));
	const body = text.slice(bracket + 1);

	let handled = false;
	if (isButtonType(name)) handled = parseButton(p, name, body);
	else if (isImageButtonType(name)) handled = parseImageButton(p, name, body);
	else if (name === 'image') handled = parseImage(p, body);
	else if (name === 'animated_image') handled = parseAnimatedImage(p, body);
	else if (name === 'background' || name === 'background9')
		handled = parseBackground(p, name, body);
	else if (name === 'label') handled = parseLabel(p, body);
	else if (name === 'vertlabel') handled = parseVertlabel(p, body);
	else if (name === 'box') handled = parseBox(p, body);
	else if (name === 'field' || name === 'textarea')
		handled = parseField(p, name, body);
	else if (name === 'textlist') handled = parseTextlist(p, body);
	else if (name === 'pwdfield') handled = parsePwdfield(p, body);
	else if (name === 'set_focus') handled = parseSetFocus(p, body);
	else if (name === 'checkbox') handled = parseCheckbox(p, body);
	else if (name === 'allow_close') {
		p.push({ type: 'allow_close', value: body });
		handled = true;
	} else if (
		name === 'field_close_on_enter' ||
		name === 'field_enter_after_edit'
	)
		handled = parseFieldFlag(p, name, body);
	else if (name === 'list') handled = parseList(p, body);
	else if (name === 'listring') handled = parseListring(p, body);
	else if (name === 'listcolors') handled = parseListcolors(p, body);
	else if (name === 'container') handled = parseContainer(p, body);
	else if (name === 'scroll_container') handled = parseScrollContainer(p, body);
	else if (name === 'scrollbar') handled = parseScrollBar(p, body);
	else if (name === 'scrollbaroptions')
		handled = parseScrollBarOptions(p, body);
	else if (name === 'tabheader') handled = parseTabheader(p, body);
	else if (name === 'dropdown') handled = parseDropdown(p, body);
	else if (name === 'container_end' || name === 'scroll_container_end') {
		p.push(
			name === 'container_end'
				? { type: 'container_end' }
				: { type: 'container_end', scroll: true },
		);
		handled = true;
	} else if (name === 'bgcolor') handled = parseBgcolor(p, body);
	else if (name === 'tooltip') handled = parseTooltip(p, body);
	if (handled) return;

	if (HEADER_ELEMENTS.has(name)) {
		p.report(
			'warning',
			`${name}[] is ignored here: header elements must come first, in the order size, position, anchor, padding, no_prepend, real_coordinates`,
		);
	} else if (name === 'real_coordinates') {
		if (!isYes(body))
			p.report(
				'warning',
				'real_coordinates[false] is not supported; the preview uses real coordinates',
			);
	} else if (!ENGINE_ELEMENTS.has(name)) {
		p.report('warning', `unknown element "${name}" is ignored by the engine`);
	} else if (!SUPPORTED.has(name)) {
		p.report('info', `${name}[] is not shown in the preview yet`);
	}
	p.raw(name, body);
}

export function parseFormspec(src: string): ParseResult {
	const p = new Parser();
	const list = pieces(src);
	let i = 0;
	const headerRanges: ParseResult['headerRanges'] = {};
	const range = ({ start, end }: Piece) => ({ start, end });

	if (list.length > 0) {
		const version = versionOf(list[0].text);
		if (version !== null) {
			p.header.version = version;
			headerRanges.version = range(list[0]);
			i++;
		}
	}

	// The engine reads these header elements in this order only; the first mismatch ends each step
	for (; i < list.length; i++) {
		p.at(list[i]);
		const { type, parts } = headerParts(list[i].text);
		if (
			!list[i].text ||
			parts.length < 2 ||
			(type !== 'size' && type !== 'invsize')
		)
			break;
		if (type === 'invsize')
			p.report('warning', 'invsize[] is deprecated, use size[]');
		parseSize(p, trim(parts[1]));
		headerRanges.size = range(list[i]);
	}
	for (const name of ['position', 'anchor', 'padding'] as const) {
		for (; i < list.length; i++) {
			p.at(list[i]);
			const { type, parts } = headerParts(list[i].text);
			if (!list[i].text || parts.length !== 2 || type !== name) break;
			parseVec2Header(p, name, trim(parts[1]));
			headerRanges[name] = range(list[i]);
		}
	}
	for (; i < list.length; i++) {
		if (!list[i].text || headerParts(list[i].text).type !== 'no_prepend') break;
		p.header.noPrepend = true;
	}
	for (; i < list.length; i++) {
		p.at(list[i]);
		const { type, parts } = headerParts(list[i].text);
		if (type !== 'real_coordinates' || parts.length !== 2) break;
		p.header.realCoordinates = isYes(trim(parts[1]));
	}

	const headerEnd = i > 0 ? list[i - 1].end : 0;
	const rc = p.header.realCoordinates ?? p.header.version >= 2;
	if (p.header.version < 2) {
		p.at({ text: '', start: 0, end: 0 });
		p.report(
			'warning',
			'formspec_version 2 or later is expected; the preview uses real coordinates',
		);
	} else if (!rc) {
		p.at({ text: '', start: 0, end: 0 });
		p.report(
			'warning',
			'real_coordinates[false] is not supported; the preview uses real coordinates',
		);
	}

	for (; i < list.length; i++) {
		p.at(list[i]);
		parseBodyElement(p, list[i].text);
	}

	return {
		formspec: { header: p.header, elements: p.elements },
		diagnostics: p.diagnostics,
		ranges: p.ranges,
		headerRanges,
		headerEnd,
	};
}
