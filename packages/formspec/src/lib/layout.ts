// Pixel rects for a parsed formspec, ported from regenerateGui, calculateImgsize and the parse* rect code.
// Math.fround marks where the engine computes in f32; Math.trunc is its float -> int conversion.
import { type Color, parseColor } from './color';
import { containerStructure, type ResizeSide } from './edit';
import {
	type FontMetrics,
	fontPixelSize,
	getFont,
	type MeasureChar,
	textDimension,
} from './font';
import {
	type AnimatedImageElement,
	type AreaTooltip,
	type BackgroundElement,
	type BoxElement,
	type ButtonElement,
	type CheckboxElement,
	type ContainerElement,
	type DropdownElement,
	type Element,
	type FieldElement,
	type Formspec,
	type ImageButtonElement,
	type ImageElement,
	isButtonElement,
	isImageButtonElement,
	type LabelElement,
	type ListElement,
	type PwdfieldElement,
	type ScrollbarElement,
	type TabheaderElement,
	type TextareaElement,
	type TextlistElement,
	type VertlabelElement,
} from './parse';
import {
	type ArrowVisibility,
	layoutScrollbar,
	type ScrollbarLayout,
	scrollbarWidth,
} from './scrollbar';
import {
	DEFAULT_FONT_SIZE,
	FORM_BGCOLOR,
	TEXT_DISTANCE_X,
	TOOLTIP_BGCOLOR,
	TOOLTIP_TEXT,
} from './skin';
import { type Align, breakEditText, textOrigin, wrapText } from './text';
import {
	builtinTextureSize,
	middleRectArea,
	type PixelRect,
	parseMiddleRect,
} from './textures';
import { atof, isYes } from './tokenize';

const f = Math.fround;

export interface Screen {
	/** Window size in px */
	width: number;
	height: number;
	/** gui_scaling setting */
	guiScaling: number;
	/** RenderingEngine::getDisplayDensity(): monitor dpi / 96 * display_density_factor */
	density: number;
}

/** Irrlicht rect: lower-right corner exclusive */
export interface Rect {
	x1: number;
	y1: number;
	x2: number;
	y2: number;
}

export interface ButtonLayout {
	kind: 'button';
	element: ButtonElement;
	rect: Rect;
	clip: Rect;
}

export interface ImageButtonLayout {
	kind: 'image_button';
	element: ImageButtonElement;
	rect: Rect;
	clip: Rect;
	drawBorder: boolean;
}

export interface ImageLayout {
	kind: 'image';
	element: ImageElement;
	rect: Rect;
	clip: Rect;
	middle: PixelRect | null;
}

export interface AnimatedImageLayout {
	kind: 'animated_image';
	element: AnimatedImageElement;
	rect: Rect;
	clip: Rect;
	frameCount: number;
	frameDuration: number;
	frameIndex: number;
	middle: PixelRect | null;
}

export interface BackgroundLayout {
	kind: 'background';
	element: BackgroundElement;
	rect: Rect;
	clip: Rect;
	/** GUIBackgroundImage draws with no clip rect, so 9-slice pieces can spill past rect */
	drawClip: Rect;
	autoClip: boolean;
	middle: PixelRect | null;
}

/** One StaticText: the text is already broken into lines */
export interface TextBlock {
	rect: Rect;
	clip: Rect;
	text: string;
	halign: Align;
	valign: Align;
}

export interface LabelLayout {
	kind: 'label';
	element: LabelElement | VertlabelElement;
	/** Bounds of all blocks, for hit testing */
	rect: Rect;
	blocks: TextBlock[];
}

export interface BoxLayout {
	kind: 'box';
	element: BoxElement;
	rect: Rect;
	clip: Rect;
	color: Color;
}

/** GUIInventoryList::Options::slotbg_n */
export const SLOT_BG: Color = { r: 128, g: 128, b: 128, a: 255 };
/** GUIInventoryList::Options::slotbg_h */
export const SLOT_BG_HOVER: Color = { r: 192, g: 192, b: 192, a: 255 };

/** Slot colours from listcolors[]; the last state applies to every list, earlier ones included */
export interface ListColors {
	slot: Color;
	hover: Color;
	/** null while no listcolors[] has given a valid border colour */
	border: Color | null;
}

export interface TooltipColors {
	bgcolor: Color;
	fontcolor: Color;
}

/** Slots of an inventory list; the preview has no inventory, so every slot is drawn empty */
export interface ListLayout {
	kind: 'list';
	element: ListElement;
	rect: Rect;
	clip: Rect;
	slots: Rect[];
	/** m_slot_spacing in px, for slotAt */
	spacing: number;
	slotColor: Color;
	hoverColor: Color;
	borderColor: Color | null;
}

export interface FieldLayout {
	kind: 'field';
	element: FieldElement | PwdfieldElement;
	rect: Rect;
	clip: Rect;
	/** False for unnamed field[], which renders label inside rect without a box */
	editable: boolean;
	text: TextBlock;
	cursorX: number;
	labelAbove: TextBlock | null;
}

export interface TextareaLayout {
	kind: 'textarea';
	element: TextareaElement;
	rect: Rect;
	clip: Rect;
	/** False for a nameless textarea: no box, no cursor */
	editable: boolean;
	/** The text shown: the label of a nameless textarea without default text */
	value: string;
	/** One block per wrapped line, already moved by the scroll position */
	lines: TextBlock[];
	/** The '_' at the start of the text; null when read-only */
	cursor: TextBlock | null;
	labelAbove: TextBlock | null;
	/** Null when the text fits */
	scrollbar: ScrollbarLayout | null;
	scrollbarClip: Rect;
}

export interface TextlistRow {
	rect: Rect;
	selected: boolean;
	text: TextBlock;
}

export interface TextlistLayout {
	kind: 'textlist';
	element: TextlistElement;
	rect: Rect;
	clip: Rect;
	/** No background and no border */
	transparent: boolean;
	rowHeight: number;
	/** Rows at least partly in view */
	rows: TextlistRow[];
	/** Where the rows draw: the rect inside the border, without the scrollbar */
	clientClip: Rect;
	scrollbar: ScrollbarLayout | null;
	scrollbarClip: Rect;
}

export type CheckboxIconKind = 'builtin' | '16' | '32' | '64';

export interface CheckboxLayout {
	kind: 'checkbox';
	element: CheckboxElement;
	rect: Rect;
	clip: Rect;
	boxRect: Rect;
	icon: CheckboxIconKind;
	label: TextBlock | null;
}

export interface TooltipSpec {
	text: string;
	bgcolor: Color;
	fontcolor: Color;
}

export interface AreaTooltipLayout {
	kind: 'tooltip';
	element: AreaTooltip;
	rect: Rect;
	clip: Rect;
	bgcolor: Color;
	fontcolor: Color;
}

export interface ScrollbarElementLayout {
	kind: 'scrollbar';
	element: ScrollbarElement;
	rect: Rect;
	clip: Rect;
	scrollbar: ScrollbarLayout;
}

export interface TabItemLayout {
	index: number;
	caption: string;
	rect: Rect;
	active: boolean;
}

export interface TabheaderLayout {
	kind: 'tabheader';
	element: TabheaderElement;
	rect: Rect;
	clip: Rect;
	tabs: TabItemLayout[];
	activeIndex: number;
	scrollIndex: number;
	scrollLeft: { rect: Rect; enabled: boolean } | null;
	scrollRight: { rect: Rect; enabled: boolean } | null;
	drawBorder: boolean;
}

export interface DropdownListRow {
	index: number;
	rect: Rect;
	highlighted: boolean;
	text: TextBlock;
}

export interface DropdownListLayout {
	rect: Rect;
	clip: Rect;
	rowHeight: number;
	rows: DropdownListRow[];
	clientClip: Rect;
	scrollbar: ScrollbarLayout | null;
	scrollbarClip: Rect;
}

export interface DropdownLayout {
	kind: 'dropdown';
	element: DropdownElement;
	rect: Rect;
	clip: Rect;
	buttonRect: Rect;
	text: TextBlock;
	selectedIndex: number;
	list: DropdownListLayout | null;
}

/** Draws nothing; `members` are the elements it offsets, container_end excluded */
export interface ContainerLayout {
	kind: 'container';
	element: ContainerElement;
	members: number[];
	/** The clipped area of a scroll_container */
	area?: Rect;
	/** Index of the linked scrollbar[] element, if any */
	scrollbarIndex?: number;
}

export type ElementLayout =
	| ButtonLayout
	| ImageButtonLayout
	| ImageLayout
	| AnimatedImageLayout
	| BackgroundLayout
	| LabelLayout
	| BoxLayout
	| ListLayout
	| FieldLayout
	| TextareaLayout
	| TextlistLayout
	| CheckboxLayout
	| AreaTooltipLayout
	| ScrollbarElementLayout
	| TabheaderLayout
	| DropdownLayout
	| ContainerLayout;

export interface Layout {
	screen: Screen;
	imgsize: number;
	/** m_btn_height: used for tooltip padding and pointer offset */
	btnHeight: number;
	font: FontMetrics;
	form: Rect;
	formBg: Color | null;
	fullscreenBg: Color | null;
	/** Focused element index from set_focus[] or setInitialFocus() */
	initialFocus: number | null;
	/** Last tooltip[name;...] per element name */
	nameTooltips: Record<string, TooltipSpec>;
	/** Parallel to formspec.elements; null for elements that are not drawn */
	elements: (ElementLayout | null)[];
	/** Formspec-unit origins (including container offsets), parallel to elements */
	origins: ({ x: number; y: number } | null)[];
	/** Element indices in the order the engine draws them */
	drawOrder: number[];
}

export const DEFAULT_POSITION = { x: 0.5, y: 0.5 };
export const DEFAULT_ANCHOR = { x: 0.5, y: 0.5 };
export const DEFAULT_PADDING = { x: 0.05, y: 0.05 };
/** formspec_fullscreen_bg_opacity / _color defaults */
export const DEFAULT_FULLSCREEN_BG: Color = { r: 0, g: 0, b: 0, a: 140 };

export function intersect(a: Rect, b: Rect): Rect {
	const r = {
		x1: Math.max(a.x1, b.x1),
		y1: Math.max(a.y1, b.y1),
		x2: Math.min(a.x2, b.x2),
		y2: Math.min(a.y2, b.y2),
	};
	if (r.x2 < r.x1) r.x2 = r.x1;
	if (r.y2 < r.y1) r.y2 = r.y1;
	return r;
}

/** getFixedImgsize */
function fixedImgsize(dpi: number, guiScaling: number): number {
	return 0.5555 * dpi * guiScaling;
}

/** calculateImgsize for real_coordinates; `locked` is size[...,true] */
export function calculateImgsize(
	screen: { width: number; height: number },
	invsize: { w: number; h: number },
	padding: { x: number; y: number },
	density: number,
	guiScalingSetting: number,
	locked = false,
): number {
	const dpi = f(f(density) * 96);
	const guiScaling = Math.min(Math.max(f(guiScalingSetting), 0.5), 42);
	if (locked) return fixedImgsize(dpi, guiScaling);

	const paddedX = f(f(screen.width) * f(1 - f(f(padding.x) * 2)));
	const paddedY = f(f(screen.height) * f(1 - f(f(padding.y) * 2)));
	const fitX = f(paddedX / f(invsize.w));
	const fitY = f(paddedY / f(invsize.h));

	// getImgsize: integer division of the smaller padded side by 15
	const minDim = Math.min(Math.trunc(paddedX), Math.trunc(paddedY));
	const prefer = Math.max(
		Math.trunc(minDim / 15) * guiScaling,
		fixedImgsize(dpi, guiScaling),
	);
	return Math.min(prefer, Math.min(fitX, fitY));
}

/** `clip` is the form's clipping rect: the form rect inside the screen */
function layoutButton(
	el: ButtonElement,
	imgsize: number,
	form: Rect,
	clip: Rect,
): ButtonLayout {
	const x = Math.trunc(f(f(el.x) * imgsize));
	const y = Math.trunc(f(f(el.y) * imgsize));
	const w = Math.trunc(f(f(el.w) * imgsize));
	const h = Math.trunc(f(f(el.h) * imgsize));
	const rect = {
		x1: form.x1 + x,
		y1: form.y1 + y,
		x2: form.x1 + x + w,
		y2: form.y1 + y + h,
	};
	return { kind: 'button', element: el, rect, clip: intersect(rect, clip) };
}

function layoutImageButton(
	el: ImageButtonElement,
	imgsize: number,
	form: Rect,
	clip: Rect,
	screenRect: Rect,
): ImageButtonLayout {
	const x = Math.trunc(f(f(el.x) * imgsize));
	const y = Math.trunc(f(f(el.y) * imgsize));
	const w = Math.trunc(f(f(el.w) * imgsize));
	const h = Math.trunc(f(f(el.h) * imgsize));
	const rect = {
		x1: form.x1 + x,
		y1: form.y1 + y,
		x2: form.x1 + x + w,
		y2: form.y1 + y + h,
	};
	return {
		kind: 'image_button',
		element: el,
		rect,
		clip: intersect(rect, el.noclip ? screenRect : clip),
		drawBorder: el.drawBorder !== false,
	};
}

function layoutImage(
	el: ImageElement,
	imgsize: number,
	form: Rect,
	clip: Rect,
	textureSize?: (name: string) => { width: number; height: number } | null,
): ImageLayout {
	const x = Math.trunc(f(f(el.x) * imgsize));
	const y = Math.trunc(f(f(el.y) * imgsize));
	let w: number;
	let h: number;
	if (el.w !== undefined && el.h !== undefined) {
		w = Math.trunc(f(f(el.w) * imgsize));
		h = Math.trunc(f(f(el.h) * imgsize));
	} else {
		const dim = el.texture
			? (textureSize?.(el.texture) ?? builtinTextureSize(el.texture))
			: null;
		w = dim?.width ?? 0;
		h = dim?.height ?? 0;
	}
	const rect = {
		x1: form.x1 + x,
		y1: form.y1 + y,
		x2: form.x1 + x + w,
		y2: form.y1 + y + h,
	};
	const parsedMiddle = el.middle ? parseMiddleRect(el.middle) : null;
	// parseImage enables 9-slice only when middle.getArea() > 0
	const middle =
		parsedMiddle && middleRectArea(parsedMiddle) > 0 ? parsedMiddle : null;
	return {
		kind: 'image',
		element: el,
		rect,
		clip: intersect(rect, clip),
		middle,
	};
}

function layoutAnimatedImage(
	el: AnimatedImageElement,
	imgsize: number,
	form: Rect,
	clip: Rect,
): AnimatedImageLayout {
	const x = Math.trunc(f(f(el.x) * imgsize));
	const y = Math.trunc(f(f(el.y) * imgsize));
	const w = Math.trunc(f(f(el.w) * imgsize));
	const h = Math.trunc(f(f(el.h) * imgsize));
	const rect = {
		x1: form.x1 + x,
		y1: form.y1 + y,
		x2: form.x1 + x + w,
		y2: form.y1 + y + h,
	};
	const frameCount = Math.max(1, Math.trunc(el.frameCount));
	const frameDuration = Math.max(0, Math.trunc(el.frameDuration));
	const frameIndex = Math.min(
		Math.max(0, (el.frameStart ?? 1) - 1),
		frameCount - 1,
	);
	const parsedMiddle = el.middle ? parseMiddleRect(el.middle) : null;
	const middle =
		parsedMiddle && middleRectArea(parsedMiddle) !== 0 ? parsedMiddle : null;
	return {
		kind: 'animated_image',
		element: el,
		rect,
		clip: intersect(rect, clip),
		frameCount,
		frameDuration,
		frameIndex,
		middle,
	};
}

function layoutBackground(
	el: BackgroundElement,
	imgsize: number,
	form: Rect,
	formClip: Rect,
	screenRect: Rect,
): BackgroundLayout {
	const x = Math.trunc(f(f(el.x) * imgsize));
	const y = Math.trunc(f(f(el.y) * imgsize));
	const autoClip = Boolean(el.autoClip);
	let rect: Rect;
	if (autoClip) {
		rect = {
			x1: formClip.x1 + x,
			y1: formClip.y1 + y,
			x2: formClip.x2 - x,
			y2: formClip.y2 - y,
		};
	} else {
		const w = Math.trunc(f(f(el.w) * imgsize));
		const h = Math.trunc(f(f(el.h) * imgsize));
		rect = {
			x1: form.x1 + x,
			y1: form.y1 + y,
			x2: form.x1 + x + w,
			y2: form.y1 + y + h,
		};
	}
	const parsedMiddle = el.middle ? parseMiddleRect(el.middle) : null;
	const middle =
		parsedMiddle && middleRectArea(parsedMiddle) !== 0 ? parsedMiddle : null;
	return {
		kind: 'background',
		element: el,
		rect,
		clip: intersect(rect, screenRect),
		drawClip: screenRect,
		autoClip,
		middle,
	};
}

/** A tooltip's own colours, or the defaults listcolors[] had set when it was parsed */
function resolveTooltipColors(
	el: { bgcolor?: string; fontcolor?: string },
	defaults: TooltipColors,
): TooltipColors {
	return {
		bgcolor: (el.bgcolor && parseColor(el.bgcolor)) || defaults.bgcolor,
		fontcolor: (el.fontcolor && parseColor(el.fontcolor)) || defaults.fontcolor,
	};
}

function layoutAreaTooltip(
	el: AreaTooltip,
	imgsize: number,
	form: Rect,
	clip: Rect,
	defaults: TooltipColors,
): AreaTooltipLayout {
	const x = Math.trunc(f(f(el.x) * imgsize));
	const y = Math.trunc(f(f(el.y) * imgsize));
	const w = Math.trunc(f(f(el.w) * imgsize));
	const h = Math.trunc(f(f(el.h) * imgsize));
	const rect = {
		x1: form.x1 + x,
		y1: form.y1 + y,
		x2: form.x1 + x + w,
		y2: form.y1 + y + h,
	};
	return {
		kind: 'tooltip',
		element: el,
		rect,
		clip: intersect(rect, clip),
		...resolveTooltipColors(el, defaults),
	};
}

/** EnrichedString::getNextLine loop: split on '\n', no line after a trailing break */
export function labelLines(text: string): string[] {
	const lines: string[] = [];
	let pos = 0;
	while (pos < text.length) {
		let nl = text.indexOf('\n', pos);
		if (nl === -1) nl = text.length;
		lines.push(text.slice(pos, nl));
		pos = nl + 1;
	}
	return lines;
}

function layoutLabel(
	el: LabelElement,
	imgsize: number,
	font: FontMetrics,
	form: Rect,
	clip: Rect,
): LabelLayout {
	const x = form.x1 + Math.trunc(f(f(el.x) * imgsize));
	const y = Math.trunc(f(f(el.y) * imgsize));
	const w = el.w === undefined ? 0 : Math.trunc(f(f(el.w) * imgsize));
	const h = el.h === undefined ? 0 : Math.trunc(f(f(el.h) * imgsize));
	const blocks: TextBlock[] = [];

	if (w === 0 && h === 0) {
		// Each line is its own label, Y is the center of the first line, lines 1/2 imgsize apart
		labelLines(el.text).forEach((line, i) => {
			const offset = f(f(imgsize / -2) + f(f(imgsize * i) / 2));
			const y1 = form.y1 + Math.trunc(f(y + offset));
			const rect = {
				x1: x,
				y1,
				x2: x + textDimension(font, line).width,
				y2: y1 + imgsize,
			};
			blocks.push({
				rect,
				clip: intersect(rect, clip),
				text: line,
				halign: 'start',
				valign: 'center',
			});
		});
	} else {
		const rect = { x1: x, y1: form.y1 + y, x2: x + w, y2: form.y1 + y + h };
		blocks.push({
			rect,
			clip: intersect(rect, clip),
			text: wrapText(font, el.text, w),
			halign: 'start',
			valign: 'start',
		});
	}

	const rect = blocks.length
		? {
				x1: Math.min(...blocks.map((b) => b.rect.x1)),
				y1: Math.min(...blocks.map((b) => b.rect.y1)),
				x2: Math.max(...blocks.map((b) => b.rect.x2)),
				y2: Math.max(...blocks.map((b) => b.rect.y2)),
			}
		: { x1: x, y1: form.y1 + y, x2: x, y2: form.y1 + y };
	return { kind: 'label', element: el, rect, blocks };
}

function layoutVertlabel(
	el: VertlabelElement,
	imgsize: number,
	font: FontMetrics,
	form: Rect,
	clip: Rect,
): LabelLayout {
	const vlabel = Array.from(el.text, (ch) => `${ch}\n`).join('');
	const dim = textDimension(font, vlabel);
	const x =
		form.x1 + Math.trunc(f(f(el.x) * imgsize)) - Math.trunc(imgsize / 2);
	const y = form.y1 + Math.trunc(f(f(el.y) * imgsize));
	const rect = { x1: x, y1: y, x2: x + imgsize, y2: y + dim.height };
	const blocks: TextBlock[] = [
		{
			rect,
			clip: intersect(rect, clip),
			text: vlabel,
			halign: 'center',
			valign: 'center',
		},
	];
	return { kind: 'label', element: el, rect, blocks };
}

function layoutBox(
	el: BoxElement,
	imgsize: number,
	form: Rect,
	clip: Rect,
): BoxLayout {
	const x = Math.trunc(f(f(el.x) * imgsize));
	const y = Math.trunc(f(f(el.y) * imgsize));
	const w = Math.trunc(f(f(el.w) * imgsize));
	const h = Math.trunc(f(f(el.h) * imgsize));
	const rect = {
		x1: form.x1 + x,
		y1: form.y1 + y,
		x2: form.x1 + x + w,
		y2: form.y1 + y + h,
	};
	const color = (el.color && parseColor(el.color, 0x8c)) || {
		r: 0,
		g: 0,
		b: 0,
		a: 0,
	};
	return { kind: 'box', element: el, rect, clip: intersect(rect, clip), color };
}

/** parseList with real coordinates: slots one imgsize wide, a quarter imgsize apart */
function layoutList(
	el: ListElement,
	imgsize: number,
	form: Rect,
	clip: Rect,
	colors: ListColors,
): ListLayout {
	const spacing = f(f(imgsize * 0.25) + imgsize);
	const x = form.x1 + Math.trunc(f(f(el.x) * imgsize));
	const y = form.y1 + Math.trunc(f(f(el.y) * imgsize));
	const rect = {
		x1: x,
		y1: y,
		x2: Math.trunc(f(f(x + f((el.w - 1) * spacing)) + imgsize)),
		y2: Math.trunc(f(f(y + f((el.h - 1) * spacing)) + imgsize)),
	};
	const slots: Rect[] = [];
	for (let i = 0; i < el.w * el.h; i++) {
		const sx = x + Math.trunc(f((i % el.w) * spacing));
		const sy = y + Math.trunc(f(Math.trunc(i / el.w) * spacing));
		slots.push({ x1: sx, y1: sy, x2: sx + imgsize, y2: sy + imgsize });
	}
	return {
		kind: 'list',
		element: el,
		rect,
		clip: intersect(rect, clip),
		slots,
		spacing,
		slotColor: colors.slot,
		hoverColor: colors.hover,
		borderColor: colors.border,
	};
}

function layoutField(
	el: FieldElement | PwdfieldElement,
	imgsize: number,
	font: FontMetrics,
	form: Rect,
	clip: Rect,
): FieldLayout {
	const x = Math.trunc(f(f(el.x) * imgsize));
	const y = Math.trunc(f(f(el.y) * imgsize));
	const w = Math.trunc(f(f(el.w) * imgsize));
	const h = Math.trunc(f(f(el.h) * imgsize));
	const rect = {
		x1: form.x1 + x,
		y1: form.y1 + y,
		x2: form.x1 + x + w,
		y2: form.y1 + y + h,
	};
	const boxClip = intersect(rect, clip);

	if (el.type === 'field' && el.name === '') {
		return {
			kind: 'field',
			element: el,
			rect,
			clip: boxClip,
			editable: false,
			text: {
				rect,
				clip: boxClip,
				text: el.label,
				halign: 'start',
				valign: 'start',
			},
			cursorX: rect.x1,
			labelAbove: null,
		};
	}

	const value = el.type === 'field' ? el.default : '';
	const insetX = TEXT_DISTANCE_X + 1;
	const frameRect = {
		x1: rect.x1 + insetX,
		y1: rect.y1 + 1,
		x2: rect.x2 - insetX,
		y2: rect.y2 - 1,
	};
	const localClip = intersect(frameRect, boxClip);
	const txtWidth = textDimension(font, value).width;
	const cursorWidth = textDimension(font, '_').width;
	const frameW = frameRect.x2 - frameRect.x1;
	// KEY_END moves cursor to Text.size() and scrolls so text + '_' fit inside FrameRect
	const hScroll =
		txtWidth + cursorWidth > frameW ? txtWidth + cursorWidth - frameW : 0;
	const boxH = rect.y2 - rect.y1;
	// createTextField sets VAlign=UPPERLEFT on field[]; pwdfield keeps CGUIEditBox's CENTER default
	const textY1 =
		el.type === 'field'
			? frameRect.y1
			: frameRect.y1 +
				Math.trunc((frameRect.y2 - frameRect.y1) / 2) -
				Math.trunc(boxH / 2);
	const textRect = {
		x1: frameRect.x1 - hScroll,
		y1: textY1,
		x2: frameRect.x1 - hScroll + txtWidth,
		y2: textY1 + boxH,
	};
	const cps = Array.from(value, (c) => c.codePointAt(0) ?? 0);
	const lastCp = cps.length > 0 ? cps[cps.length - 1] : 0;
	const cursorX = textRect.x1 + txtWidth + font.kerning(0x5f, lastCp);

	let labelAbove: TextBlock | null = null;
	if (el.label !== '') {
		const labelRect = {
			x1: rect.x1,
			y1: rect.y1 - font.lineHeight,
			x2: rect.x2,
			y2: rect.y1,
		};
		labelAbove = {
			rect: labelRect,
			clip: intersect(labelRect, clip),
			text: el.label,
			halign: 'start',
			valign: 'start',
		};
	}

	return {
		kind: 'field',
		element: el,
		rect,
		clip: boxClip,
		editable: true,
		text: {
			rect: textRect,
			clip: localClip,
			text: value,
			halign: 'start',
			valign: 'font-center',
		},
		cursorX,
		labelAbove,
	};
}

/** The skin scale of config_guienv(): gui_scaling clamped 0.5..20 times the display density */
export function skinScale(screen: Screen): number {
	return f(
		Math.min(Math.max(f(screen.guiScaling), 0.5), 20) * f(screen.density),
	);
}

function layoutTextarea(
	el: TextareaElement,
	imgsize: number,
	font: FontMetrics,
	screen: Screen,
	form: Rect,
	clip: Rect,
	scrollPos: number,
): TextareaLayout {
	const x = Math.trunc(f(f(el.x) * imgsize));
	const y = Math.trunc(f(f(el.y) * imgsize));
	const w = Math.trunc(f(f(el.w) * imgsize));
	const h = Math.trunc(f(f(el.h) * imgsize));
	const rect = {
		x1: form.x1 + x,
		y1: form.y1 + y,
		x2: form.x1 + x + w,
		y2: form.y1 + y + h,
	};
	const boxClip = intersect(rect, clip);
	const editable = el.name !== '';
	let { label, default: value } = el;
	// createTextField swaps them for a nameless textarea without default text
	if (!editable && value === '' && label !== '') {
		value = label;
		label = '';
	}

	const barWidth = scrollbarWidth(skinScale(screen));
	// The scrollbar's width is taken off even while it is hidden
	const lines = breakEditText(font, value, w - 10 - barWidth);
	const frame = editable
		? {
				x1: rect.x1 + TEXT_DISTANCE_X + 1,
				y1: rect.y1 + 1,
				x2: rect.x2 - TEXT_DISTANCE_X - 1,
				y2: rect.y2 - 1,
			}
		: { ...rect };
	const lineHeight = font.lineHeight;
	const textHeight = lines.length * lineHeight;
	const frameHeight = frame.y2 - frame.y1;

	let scrollbar: ScrollbarLayout | null = null;
	let pos = 0;
	const barRect = {
		x1: rect.x2 - barWidth,
		y1: rect.y1,
		x2: rect.x2,
		y2: rect.y2,
	};
	if (textHeight > frameHeight) {
		frame.x2 -= barWidth;
		scrollbar = layoutScrollbar(
			barRect,
			{
				max: textHeight - frameHeight,
				pageSize: textHeight,
				smallStep: 3 * lineHeight,
				largeStep: 10 * lineHeight,
			},
			scrollPos,
		);
		pos = scrollbar.pos;
	}

	const textClip = intersect(frame, boxClip);
	const blocks: TextBlock[] = lines.map((text, i) => {
		const y1 = frame.y1 + lineHeight * i - pos;
		const lineRect = {
			x1: frame.x1,
			y1,
			x2: frame.x1 + textDimension(font, text).width,
			y2: y1 + lineHeight,
		};
		return {
			rect: lineRect,
			clip: textClip,
			text,
			halign: 'start',
			valign: 'font-center',
		};
	});

	let labelAbove: TextBlock | null = null;
	if (label !== '') {
		const labelRect = {
			x1: rect.x1,
			y1: rect.y1 - lineHeight,
			x2: rect.x2,
			y2: rect.y1,
		};
		labelAbove = {
			rect: labelRect,
			clip: intersect(labelRect, clip),
			text: label,
			halign: 'start',
			valign: 'start',
		};
	}

	return {
		kind: 'textarea',
		element: el,
		rect,
		clip: boxClip,
		editable,
		value,
		lines: blocks,
		cursor: editable ? { ...blocks[0], text: '_' } : null,
		labelAbove,
		scrollbar,
		scrollbarClip: intersect(barRect, clip),
	};
}

/** GUITable::setTextList, draw() and autoScroll(): rows of font height + 4 */
function layoutTextlist(
	el: TextlistElement,
	imgsize: number,
	font: FontMetrics,
	screen: Screen,
	form: Rect,
	clip: Rect,
	scrollPos: number | undefined,
): TextlistLayout {
	const x = Math.trunc(f(f(el.x) * imgsize));
	const y = Math.trunc(f(f(el.y) * imgsize));
	const w = Math.trunc(f(f(el.w) * imgsize));
	const h = Math.trunc(f(f(el.h) * imgsize));
	const rect = {
		x1: form.x1 + x,
		y1: form.y1 + y,
		x2: form.x1 + x + w,
		y2: form.y1 + y + h,
	};
	const boxClip = intersect(rect, clip);
	const rowHeight = Math.max(font.lineHeight + 4, 1);
	const count = el.items.length;
	const totalHeight = rowHeight * count;
	const scrollMax = Math.max(0, totalHeight - h);
	const barWidth = scrollbarWidth(skinScale(screen));

	// setSelected(): index is 1-based and clamped to the last row
	let selected = -1;
	if (el.selected !== undefined && count > 0 && el.selected - 1 >= 0)
		selected = Math.min(el.selected - 1, count - 1);
	let pos = scrollPos;
	if (pos === undefined) {
		// autoScroll() from position 0 brings the selected row into view
		const minPos = selected * rowHeight - (h - rowHeight);
		pos = selected >= 0 && minPos > 0 ? minPos : 0;
	}

	let scrollbar: ScrollbarLayout | null = null;
	const barRect = {
		x1: rect.x2 - barWidth,
		y1: rect.y1,
		x2: rect.x2,
		y2: rect.y2,
	};
	if (scrollMax > 0) {
		scrollbar = layoutScrollbar(
			barRect,
			{
				max: scrollMax,
				pageSize: totalHeight,
				smallStep: rowHeight,
				largeStep: 2 * rowHeight,
			},
			pos,
		);
		pos = scrollbar.pos;
	} else {
		pos = 0;
	}

	const clientClip = intersect(
		{
			x1: rect.x1 + 1,
			y1: rect.y1 + 1,
			x2: scrollbar ? barRect.x1 : rect.x2 - 1,
			y2: rect.y2 - 1,
		},
		boxClip,
	);
	const rowMin = Math.trunc(pos / rowHeight);
	const rowMax = Math.min(Math.trunc((pos + h - 1) / rowHeight) + 1, count);
	const rows: TextlistRow[] = [];
	let rowY = rect.y1 + rowMin * rowHeight - pos;
	for (let i = rowMin; i < rowMax; i++) {
		const rowRect = {
			x1: rect.x1,
			y1: rowY,
			x2: scrollbar ? rect.x2 - barWidth : rect.x2,
			y2: rowY + rowHeight,
		};
		const item = el.items[i];
		rows.push({
			rect: rowRect,
			selected: i === selected,
			text: {
				rect: {
					x1: rowRect.x1 + 6,
					y1: rowRect.y1,
					x2: rowRect.x1 + 0x7fff,
					y2: rowRect.y2,
				},
				clip: clientClip,
				// A leading "##" is an escaped "#"
				text: item.startsWith('##') ? item.slice(1) : item,
				halign: 'start',
				valign: 'font-center',
			},
		});
		rowY += rowHeight;
	}

	return {
		kind: 'textlist',
		element: el,
		rect,
		clip: boxClip,
		transparent: el.transparent ?? false,
		rowHeight,
		rows,
		clientClip,
		scrollbar,
		scrollbarClip: intersect(barRect, clip),
	};
}

function layoutCheckbox(
	el: CheckboxElement,
	imgsize: number,
	font: FontMetrics,
	screen: Screen,
	form: Rect,
	clip: Rect,
): CheckboxLayout {
	const scale = skinScale(screen);
	const cbSize = Math.trunc(f(17 * scale));
	const icon: CheckboxIconKind =
		scale > 3.5 ? '64' : scale > 2 ? '32' : scale > 1.5 ? '16' : 'builtin';
	const labelDim = textDimension(font, el.label);
	const yCenter = Math.trunc((Math.max(labelDim.height, cbSize) + 1) / 2);
	const posX = form.x1 + Math.trunc(f(f(el.x) * imgsize));
	const posY = form.y1 + Math.trunc(f(f(el.y) * imgsize));
	const rect = {
		x1: posX,
		y1: posY - yCenter,
		x2: posX + labelDim.width + cbSize + 7,
		y2: posY + yCenter,
	};
	const elClip = intersect(rect, clip);
	const boxY1 = rect.y1 + Math.trunc((rect.y2 - rect.y1 - cbSize) / 2);
	const boxRect = {
		x1: rect.x1,
		y1: boxY1,
		x2: rect.x1 + cbSize,
		y2: boxY1 + cbSize,
	};
	const label: TextBlock | null = el.label
		? {
				rect: {
					x1: rect.x1 + cbSize + 5,
					y1: rect.y1,
					x2: rect.x2,
					y2: rect.y2,
				},
				clip: elClip,
				text: el.label,
				halign: 'start',
				valign: 'font-center',
			}
		: null;
	return {
		kind: 'checkbox',
		element: el,
		rect,
		clip: elClip,
		boxRect,
		icon,
		label,
	};
}

/** GUIFormSpecMenu::setInitialFocus() when set_focus[] did not focus a descendant */
function resolveInitialFocus(
	fsElements: readonly Element[],
	laidOut: readonly (ElementLayout | null)[],
): number | null {
	let targetName: string | null = null;
	let focused: number | null = null;
	for (let i = 0; i < fsElements.length; i++) {
		const el = fsElements[i];
		if (el.type === 'set_focus') {
			targetName = el.name;
			continue;
		}
		if (targetName === null) continue;
		if (isButtonElement(el) && el.name === targetName) focused = i;
		else if (isImageButtonElement(el) && el.name === targetName) focused = i;
		else if (el.type === 'field' && el.name !== '' && el.name === targetName)
			focused = i;
		else if (el.type === 'pwdfield' && el.name === targetName) focused = i;
		else if (el.type === 'textarea' && el.name !== '' && el.name === targetName)
			focused = i;
		else if (el.type === 'textlist' && el.name === targetName) focused = i;
		else if (el.type === 'checkbox' && el.name === targetName) focused = i;
		else if (el.type === 'scrollbar' && el.name === targetName) focused = i;
		else if (el.type === 'dropdown' && el.name === targetName) focused = i;
	}
	if (focused !== null) return focused;

	// 1. first empty editbox (a textarea is one even without a name)
	for (let i = 0; i < laidOut.length; i++) {
		const l = laidOut[i];
		if (l?.kind === 'field' && l.editable && l.text.text === '') return i;
		if (l?.kind === 'textarea' && l.value === '') return i;
	}
	// 2. first editbox
	for (let i = 0; i < laidOut.length; i++) {
		const l = laidOut[i];
		if ((l?.kind === 'field' && l.editable) || l?.kind === 'textarea') return i;
	}
	// 3. first table
	for (let i = 0; i < laidOut.length; i++) {
		if (laidOut[i]?.kind === 'textlist') return i;
	}
	// 4. last button
	for (let i = laidOut.length - 1; i >= 0; i--) {
		const k = laidOut[i]?.kind;
		if (k === 'button' || k === 'image_button') return i;
	}
	// 5. first focusable (not statictext, not tabheader, not click-through images)
	for (let i = 0; i < laidOut.length; i++) {
		const l = laidOut[i];
		if (
			l &&
			l.kind !== 'label' &&
			l.kind !== 'tooltip' &&
			l.kind !== 'image' &&
			l.kind !== 'animated_image' &&
			l.kind !== 'background' &&
			l.kind !== 'container'
		)
			return i;
	}
	return null;
}

/** legacySortElements priorities for formspec_version < 3 */
function legacyPriority(el: Element): number {
	if (el.type === 'box') return -2;
	if (el.type === 'image') return 1;
	if (el.type === 'list') return 3;
	if (el.type === 'label') return 4;
	return 0;
}

/**
 * parseListColors: the slot colours every list ends up with, and the tooltip defaults in effect
 * at each element (parallel to elements). A colour that does not parse keeps the previous one.
 */
export function listcolorsState(elements: readonly Element[]): {
	colors: ListColors;
	tooltipDefaults: TooltipColors[];
} {
	const colors: ListColors = {
		slot: SLOT_BG,
		hover: SLOT_BG_HOVER,
		border: null,
	};
	let defaults: TooltipColors = {
		bgcolor: TOOLTIP_BGCOLOR,
		fontcolor: TOOLTIP_TEXT,
	};
	const tooltipDefaults = elements.map((el) => {
		if (el.type === 'listcolors') {
			colors.slot = parseColor(el.slotBg) ?? colors.slot;
			colors.hover = parseColor(el.slotBgHover) ?? colors.hover;
			if (el.slotBorder !== undefined)
				colors.border = parseColor(el.slotBorder) ?? colors.border;
			defaults = {
				bgcolor:
					(el.tooltipBg !== undefined && parseColor(el.tooltipBg)) ||
					defaults.bgcolor,
				fontcolor:
					(el.tooltipText !== undefined && parseColor(el.tooltipText)) ||
					defaults.fontcolor,
			};
		}
		return defaults;
	});
	return { colors, tooltipDefaults };
}

function bgcolorState(
	elements: Element[],
	version: number,
	fullscreenDefault: Color,
) {
	let formBg: Color = FORM_BGCOLOR;
	let fullscreenBg = fullscreenDefault;
	let nonFullscreen = true;
	let fullscreen = false;
	for (const el of elements) {
		if (el.type !== 'bgcolor') continue;
		if (el.color) formBg = parseColor(el.color) ?? formBg;
		if (el.fullscreen !== undefined) {
			if (el.fullscreen === 'both') {
				nonFullscreen = true;
				fullscreen = true;
			} else if (el.fullscreen === 'neither') {
				nonFullscreen = false;
				fullscreen = false;
			} else if (el.fullscreen !== '' || version < 3) {
				fullscreen = isYes(el.fullscreen);
				nonFullscreen = !fullscreen;
			}
		}
		if (el.fbgcolor) fullscreenBg = parseColor(el.fbgcolor) ?? fullscreenBg;
	}
	return {
		formBg: nonFullscreen ? formBg : null,
		fullscreenBg: fullscreen ? fullscreenBg : null,
	};
}

export interface LayoutOptions {
	/** Scroll position in px of a textarea or textlist, by element index; the form's own start otherwise */
	scroll?: ReadonlyMap<number, number>;
	/** Active tab override (0-based) per tabheader element index */
	activeTab?: ReadonlyMap<number, number>;
	/** First visible tab index per tabheader element index */
	tabScroll?: ReadonlyMap<number, number>;
	/** Selected item override (0-based, or -1) per dropdown element index */
	dropdownSelected?: ReadonlyMap<number, number>;
	/** Index of the currently open dropdown in View mode */
	openDropdown?: number | null;
	/** Hovered 0-based row index inside the open dropdown list */
	dropdownHoveredRow?: number | null;
	/** Fullscreen bg from formspec_fullscreen_bg_opacity / _color */
	fullscreenBg?: Color;
	/** Pixel dimensions for unsized image[X,Y;texture] */
	textureSize?: (name: string) => { width: number; height: number } | null;
	measure?: MeasureChar;
}

const TAB_EXTRA_WIDTH = 20;

function layoutTabheader(
	el: TabheaderElement,
	imgsize: number,
	btnHeight: number,
	font: FontMetrics,
	screen: Screen,
	form: Rect,
	screenRect: Rect,
	activeOverride?: number,
	scrollOverride?: number,
): TabheaderLayout {
	const tabHeight =
		el.h !== undefined ? Math.trunc(f(f(el.h) * imgsize)) : btnHeight * 2;
	const x = form.x1 + Math.trunc(f(f(el.x) * imgsize));
	const y = form.y1 + Math.trunc(f(f(el.y) * imgsize)) - tabHeight;
	const w =
		el.w !== undefined ? Math.trunc(f(f(el.w) * imgsize)) : form.x2 - form.x1;
	const rect: Rect = { x1: x, y1: y, x2: x + w, y2: y + tabHeight };
	const clip = intersect(rect, screenRect);

	const widths = el.captions.map(
		(c) => textDimension(font, c).width + TAB_EXTRA_WIDTH,
	);
	let activeIndex = -1;
	if (el.captions.length > 0) {
		const raw =
			activeOverride !== undefined ? activeOverride : el.currentTab - 1;
		activeIndex = raw >= 0 && raw < el.captions.length ? raw : 0;
	}

	const buttonSize = Math.min(Math.trunc(f(15 * skinScale(screen))), tabHeight);
	const buttonHeight = tabHeight - 2 >= 0 ? tabHeight - 2 : tabHeight;
	const buttonX = rect.x1 + w - Math.trunc(f(2.5 * buttonSize)) - 1;
	const buttonY =
		rect.y1 + 2 + Math.trunc(tabHeight / 2) - Math.trunc(buttonHeight / 2);
	const leftRect: Rect = {
		x1: buttonX,
		y1: buttonY,
		x2: buttonX + buttonSize,
		y2: buttonY + buttonHeight,
	};
	const rightRect: Rect = {
		x1: buttonX + buttonSize + 1,
		y1: buttonY,
		x2: buttonX + buttonSize * 2 + 1,
		y2: buttonY + buttonHeight,
	};

	const needScroll = (startIndex: number, withButtons: boolean) => {
		let pos = rect.x1 + 2;
		const rightLimit = withButtons ? leftRect.x1 - 2 : rect.x2;
		for (let i = startIndex; i < widths.length; i++) {
			pos += widths[i];
			if (pos > rightLimit) return { needed: true, rightmost: pos };
		}
		return { needed: false, rightmost: pos };
	};

	const overflow = needScroll(0, false).needed;
	let scrollIndex = 0;
	if (scrollOverride !== undefined && widths.length > 0) {
		scrollIndex = Math.max(0, Math.min(scrollOverride, widths.length - 1));
	} else if (overflow && activeIndex >= 0) {
		const posLeft = rect.x1 + 2;
		const posRight = leftRect.x1 - 2;
		let posCl = Math.trunc((posLeft + posRight) / 2);
		let idx = activeIndex;
		for (; idx > 0; idx--) {
			let len = widths[idx];
			if (idx === activeIndex) len = Math.trunc(len / 2);
			if (posCl - len < posLeft) break;
			posCl -= len;
		}
		if (idx > 0) {
			const res = needScroll(idx, true);
			if (!res.needed) {
				let posRr = res.rightmost;
				for (idx--; idx > 0; idx--) {
					posRr += widths[idx];
					if (posRr > posRight) break;
				}
				idx += 1;
			}
		}
		scrollIndex = idx;
	}

	const scrollControl = overflow || scrollIndex > 0;
	const tabs: TabItemLayout[] = [];
	let pos = rect.x1 + 2;
	let needRightScroll = false;
	for (let i = scrollIndex; i < el.captions.length && !needRightScroll; i++) {
		let len = widths[i];
		if (scrollControl) {
			const space = leftRect.x1 - 2 - pos;
			if (space < len) {
				needRightScroll = true;
				len = Math.max(0, space);
			}
		}
		tabs.push({
			index: i,
			caption: el.captions[i],
			rect: {
				x1: pos,
				y1: rect.y1 + 2,
				x2: pos + len,
				y2: rect.y1 + 2 + tabHeight,
			},
			active: i === activeIndex,
		});
		pos += len;
	}

	return {
		kind: 'tabheader',
		element: el,
		rect,
		clip,
		tabs,
		activeIndex,
		scrollIndex,
		scrollLeft: scrollControl
			? { rect: leftRect, enabled: scrollIndex > 0 }
			: null,
		scrollRight: scrollControl
			? { rect: rightRect, enabled: needRightScroll }
			: null,
		drawBorder: el.drawBorder !== false,
	};
}

const DROPDOWN_MAX_ROWS = 5;

function layoutDropdown(
	el: DropdownElement,
	imgsize: number,
	font: FontMetrics,
	screen: Screen,
	form: Rect,
	clip: Rect,
	screenRect: Rect,
	selectedOverride?: number,
	isOpen = false,
	hoveredRow?: number | null,
	listScroll?: number,
): DropdownLayout {
	const x = Math.trunc(f(f(el.x) * imgsize));
	const y = Math.trunc(f(f(el.y) * imgsize));
	const w = Math.trunc(f(f(el.w) * imgsize));
	const h = Math.trunc(f(f(el.h ?? 1) * imgsize));
	const rect: Rect = {
		x1: form.x1 + x,
		y1: form.y1 + y,
		x2: form.x1 + x + w,
		y2: form.y1 + y + h,
	};
	const elClip = intersect(rect, clip);
	const btnW = scrollbarWidth(skinScale(screen));
	const buttonRect: Rect = {
		x1: rect.x2 - btnW - 2,
		y1: rect.y1 + 2,
		x2: rect.x2 - 2,
		y2: rect.y2 - 2,
	};
	const textRect: Rect = {
		x1: rect.x1 + 2,
		y1: rect.y1 + 2,
		x2: rect.x2 - (btnW + 2),
		y2: rect.y2 - 2,
	};

	let selectedIndex = el.items.length > 0 ? 0 : -1;
	if (selectedOverride !== undefined) {
		selectedIndex =
			selectedOverride >= -1 && selectedOverride < el.items.length
				? selectedOverride
				: -1;
	} else if (el.selected !== undefined) {
		const idx = el.selected - 1;
		if (idx >= -1 && idx < el.items.length) selectedIndex = idx;
	}
	const selectedText =
		selectedIndex >= 0 && selectedIndex < el.items.length
			? el.items[selectedIndex]
			: '';

	let list: DropdownListLayout | null = null;
	if (isOpen) {
		const rowHeight = Math.max(textDimension(font, 'A').height + 4, 1);
		const visibleRows = Math.max(
			1,
			Math.min(el.items.length, DROPDOWN_MAX_ROWS),
		);
		const listH = visibleRows * rowHeight;
		let y1 = rect.y2;
		let y2 = rect.y2 + listH;
		if (y2 > screen.height) {
			y1 = rect.y1 - listH;
			y2 = rect.y1;
		}
		const listRect: Rect = { x1: rect.x1, y1, x2: rect.x2, y2 };
		const listClip = intersect(listRect, screenRect);
		const totalHeight = el.items.length * rowHeight;
		const barRect: Rect = {
			x1: listRect.x2 - btnW - 1,
			y1: listRect.y1 + 1,
			x2: listRect.x2 - 1,
			y2: listRect.y2 - 1,
		};
		let scrollbar: ScrollbarLayout | null = null;
		let pos = listScroll ?? 0;
		if (totalHeight > listH) {
			scrollbar = layoutScrollbar(
				barRect,
				{
					min: 0,
					max: Math.max(0, totalHeight - listH),
					pageSize: totalHeight,
					smallStep: rowHeight,
					largeStep: 2 * rowHeight,
				},
				pos,
			);
			pos = scrollbar.pos;
		} else {
			pos = 0;
		}
		const clientClip = intersect(
			{
				x1: listRect.x1 + 1,
				y1: listRect.y1 + 1,
				x2: scrollbar ? barRect.x1 : listRect.x2 - 1,
				y2: listRect.y2 - 1,
			},
			listClip,
		);
		const rowMin = Math.trunc(pos / rowHeight);
		const rowMax = Math.min(
			Math.trunc((pos + listH - 1) / rowHeight) + 1,
			el.items.length,
		);
		const activeRow =
			hoveredRow !== undefined && hoveredRow !== null
				? hoveredRow
				: selectedIndex;
		const rows: DropdownListRow[] = [];
		let rowY = listRect.y1 + rowMin * rowHeight - pos;
		for (let i = rowMin; i < rowMax; i++) {
			const rowRect: Rect = {
				x1: listRect.x1 + 1,
				y1: rowY,
				x2: scrollbar ? barRect.x1 : listRect.x2 - 1,
				y2: rowY + rowHeight,
			};
			rows.push({
				index: i,
				rect: rowRect,
				highlighted: i === activeRow,
				text: {
					rect: {
						x1: rowRect.x1 + 3,
						y1: rowRect.y1,
						x2: rowRect.x2,
						y2: rowRect.y2,
					},
					clip: clientClip,
					text: el.items[i],
					halign: 'start',
					valign: 'center',
				},
			});
			rowY += rowHeight;
		}
		list = {
			rect: listRect,
			clip: listClip,
			rowHeight,
			rows,
			clientClip,
			scrollbar,
			scrollbarClip: intersect(barRect, listClip),
		};
	}

	return {
		kind: 'dropdown',
		element: el,
		rect,
		clip: elClip,
		buttonRect,
		text: {
			rect: textRect,
			clip: intersect(textRect, elClip),
			text: selectedText,
			halign: 'start',
			valign: 'center',
		},
		selectedIndex,
		list,
	};
}

export function layoutFormspec(
	fs: Formspec,
	screen: Screen,
	options: LayoutOptions = {},
): Layout {
	const { header } = fs;
	const position = header.position ?? DEFAULT_POSITION;
	const anchor = header.anchor ?? DEFAULT_ANCHOR;
	const padding = header.padding ?? DEFAULT_PADDING;
	const font = getFont(
		fontPixelSize(DEFAULT_FONT_SIZE, screen.density, screen.guiScaling),
		options.measure,
	);

	let imgsize: number;
	let btnHeight: number;
	let form: Rect;
	const sx = Math.trunc(f(f(screen.width) * f(position.x)));
	const sy = Math.trunc(f(f(screen.height) * f(position.y)));
	if (header.size) {
		const locked = header.size.fixed;
		// Locked forms are laid out on 800x600 and then centered
		const area = locked ? { width: 800, height: 600 } : screen;
		const offX =
			locked && screen.width > 800 ? Math.trunc((screen.width - 800) / 2) : 0;
		const offY =
			locked && screen.height > 600 ? Math.trunc((screen.height - 600) / 2) : 0;
		const useImgsize = calculateImgsize(
			area,
			header.size,
			padding,
			screen.density,
			screen.guiScaling,
			locked,
		);
		imgsize = Math.trunc(useImgsize);
		btnHeight = Math.trunc(((useImgsize * 15) / 13) * 0.35);
		const w = Math.trunc(f(f(header.size.w) * imgsize));
		const h = Math.trunc(f(f(header.size.h) * imgsize));
		const ax = Math.trunc(f(f(area.width) * f(position.x)));
		const ay = Math.trunc(f(f(area.height) * f(position.y)));
		form = {
			x1: ax - Math.trunc(f(f(anchor.x) * w)) + offX,
			y1: ay - Math.trunc(f(f(anchor.y) * h)) + offY,
			x2: ax + Math.trunc((1 - f(anchor.x)) * w) + offX,
			y2: ay + Math.trunc((1 - f(anchor.y)) * h) + offY,
		};
	} else {
		// No size[]: the engine uses a 580x300 placeholder rect
		imgsize = Math.trunc(
			calculateImgsize(
				screen,
				{ w: 0, h: 0 },
				padding,
				screen.density,
				screen.guiScaling,
			),
		);
		btnHeight = Math.trunc(font.lineHeight * 0.875);
		form = {
			x1: sx - Math.trunc(f(anchor.x) * 580),
			y1: sy - Math.trunc(f(anchor.y) * 300),
			x2: sx + Math.trunc((1 - f(anchor.x)) * 580),
			y2: sy + Math.trunc((1 - f(anchor.y)) * 300),
		};
	}

	const screenRect = {
		x1: 0,
		y1: 0,
		x2: screen.width,
		y2: screen.height,
	};
	const formClip = intersect(form, screenRect);
	const nameTooltips: Record<string, TooltipSpec> = {};

	interface ScrollbarOptionsState {
		min: number;
		max: number;
		smallstep: number;
		largestep: number;
		thumbsize: number;
		arrows: ArrowVisibility;
	}

	const structure = containerStructure(fs.elements);
	const listcolors = listcolorsState(fs.elements);

	const runPass = (
		scrollOffsets: ReadonlyMap<number, { dx: number; dy: number }>,
		barOverrides: ReadonlyMap<number, ScrollbarLayout>,
	): {
		elements: (ElementLayout | null)[];
		origins: ({ x: number; y: number } | null)[];
	} => {
		let scrollClip: Rect | null = null;
		const withScroll = (r: Rect) => (scrollClip ? intersect(r, scrollClip) : r);
		const clipNow = () => withScroll(formClip);
		const sbOpts: ScrollbarOptionsState = {
			min: 0,
			max: 1000,
			smallstep: 10,
			largestep: 100,
			thumbsize: 1,
			arrows: 'default',
		};

		const layoutOne = (el: Element, i: number): ElementLayout | null => {
			if (isButtonElement(el))
				return layoutButton(el, imgsize, form, clipNow());
			if (isImageButtonElement(el))
				return layoutImageButton(el, imgsize, form, clipNow(), screenRect);
			if (el.type === 'image')
				return layoutImage(
					el,
					imgsize,
					form,
					header.version < 3 ? screenRect : clipNow(),
					options.textureSize,
				);
			if (el.type === 'animated_image')
				return layoutAnimatedImage(el, imgsize, form, clipNow());
			if (el.type === 'background' || el.type === 'background9')
				return layoutBackground(el, imgsize, form, formClip, screenRect);
			if (el.type === 'label')
				return layoutLabel(el, imgsize, font, form, clipNow());
			if (el.type === 'vertlabel')
				return layoutVertlabel(el, imgsize, font, form, clipNow());
			if (el.type === 'box')
				return layoutBox(
					el,
					imgsize,
					form,
					header.version < 3 ? withScroll(screenRect) : clipNow(),
				);
			if (el.type === 'list')
				return layoutList(el, imgsize, form, clipNow(), listcolors.colors);
			if (el.type === 'field' || el.type === 'pwdfield')
				return layoutField(el, imgsize, font, form, clipNow());
			if (el.type === 'textarea')
				return layoutTextarea(
					el,
					imgsize,
					font,
					screen,
					form,
					clipNow(),
					options.scroll?.get(i) ?? 0,
				);
			if (el.type === 'textlist')
				return layoutTextlist(
					el,
					imgsize,
					font,
					screen,
					form,
					clipNow(),
					options.scroll?.get(i),
				);
			if (el.type === 'checkbox')
				return layoutCheckbox(el, imgsize, font, screen, form, clipNow());
			if (el.type === 'scrollbaroptions') {
				if (el.min !== undefined) sbOpts.min = el.min;
				if (el.max !== undefined) sbOpts.max = el.max;
				if (el.smallstep !== undefined)
					sbOpts.smallstep = el.smallstep < 0 ? 10 : el.smallstep;
				if (el.largestep !== undefined)
					sbOpts.largestep = el.largestep < 0 ? 100 : el.largestep;
				if (el.thumbsize !== undefined)
					sbOpts.thumbsize = el.thumbsize <= 0 ? 1 : el.thumbsize;
				if (el.arrows !== undefined) sbOpts.arrows = el.arrows;
				return null;
			}
			if (el.type === 'scrollbar') {
				const x = Math.trunc(f(f(el.x) * imgsize));
				const y = Math.trunc(f(f(el.y) * imgsize));
				const w = Math.trunc(f(f(el.w) * imgsize));
				const h = Math.trunc(f(f(el.h) * imgsize));
				const rect = {
					x1: form.x1 + x,
					y1: form.y1 + y,
					x2: form.x1 + x + w,
					y2: form.y1 + y + h,
				};
				const override = barOverrides.get(i);
				let scrollbar: ScrollbarLayout;
				if (override) {
					scrollbar = override;
				} else {
					const horizontal = el.orientation !== 'vertical';
					const barSize = horizontal ? rect.x2 - rect.x1 : rect.y2 - rect.y1;
					const pageSize = Math.trunc(
						(barSize * (sbOpts.max - sbOpts.min + 1)) / sbOpts.thumbsize,
					);
					const pos = options.scroll?.get(i) ?? el.value;
					scrollbar = layoutScrollbar(
						rect,
						{
							min: sbOpts.min,
							max: sbOpts.max,
							pageSize,
							smallStep: sbOpts.smallstep,
							largeStep: sbOpts.largestep,
							horizontal,
							arrows: sbOpts.arrows,
						},
						pos,
					);
				}
				return {
					kind: 'scrollbar',
					element: el,
					rect,
					clip: intersect(rect, clipNow()),
					scrollbar,
				};
			}
			if (el.type === 'tabheader') {
				return layoutTabheader(
					el,
					imgsize,
					btnHeight,
					font,
					screen,
					form,
					screenRect,
					options.activeTab?.get(i),
					options.tabScroll?.get(i),
				);
			}
			if (el.type === 'dropdown') {
				const isOpen = options.openDropdown === i;
				return layoutDropdown(
					el,
					imgsize,
					font,
					screen,
					form,
					clipNow(),
					screenRect,
					options.dropdownSelected?.get(i),
					isOpen,
					isOpen ? options.dropdownHoveredRow : null,
					isOpen ? options.scroll?.get(i) : undefined,
				);
			}
			if (el.type === 'tooltip') {
				const defaults = listcolors.tooltipDefaults[i];
				if (el.mode === 'area')
					return layoutAreaTooltip(el, imgsize, form, clipNow(), defaults);
				nameTooltips[el.name] = {
					text: el.text,
					...resolveTooltipColors(el, defaults),
				};
			}
			return null;
		};

		// pos_offset of the engine: containers add up in f32, a stray container_end is ignored
		let offX = 0;
		let offY = 0;
		const offsets: [number, number, Rect | null][] = [];
		const origins: ({ x: number; y: number } | null)[] = [];
		const elements = fs.elements.map((original, i) => {
			if (original.type === 'container') {
				offsets.push([offX, offY, scrollClip]);
				const px = f(offX + f(original.x));
				const py = f(offY + f(original.y));
				origins.push({ x: px, y: py });
				let area: Rect | undefined;
				let sx = 0;
				let sy = 0;
				if (original.scroll) {
					const x = form.x1 + Math.trunc(f(px * imgsize));
					const y = form.y1 + Math.trunc(f(py * imgsize));
					area = withScroll(
						intersect(
							{
								x1: x,
								y1: y,
								x2: x + Math.trunc(f(f(original.scroll.w) * imgsize)),
								y2: y + Math.trunc(f(f(original.scroll.h) * imgsize)),
							},
							formClip,
						),
					);
					scrollClip = area;
					const delta = scrollOffsets.get(i);
					if (delta) {
						sx = delta.dx;
						sy = delta.dy;
					}
				}
				offX = f(px + sx);
				offY = f(py + sy);
				const end = structure.endOf.get(i) ?? fs.elements.length;
				const members: number[] = [];
				for (let m = i + 1; m < end; m++) members.push(m);
				return {
					kind: 'container',
					element: original,
					members,
					area,
				} as ContainerLayout;
			}
			if (original.type === 'container_end') {
				const back = offsets.pop();
				if (back) [offX, offY, scrollClip] = back;
				origins.push(null);
				return null;
			}
			const hasPos = 'x' in original && 'y' in original;
			origins.push(
				hasPos ? { x: original.x + offX, y: original.y + offY } : null,
			);
			const shifted = (offX !== 0 || offY !== 0) && hasPos;
			const laid = layoutOne(
				shifted
					? {
							...original,
							x: f(f(original.x) + offX),
							y: f(f(original.y) + offY),
						}
					: original,
				i,
			);
			if (laid && shifted) (laid as { element: Element }).element = original;
			return laid;
		});
		return { elements, origins };
	};

	const emptyOffsets = new Map<number, { dx: number; dy: number }>();
	const barOverrides = new Map<number, ScrollbarLayout>();
	let { elements, origins } = runPass(emptyOffsets, barOverrides);

	// Link scroll_containers to their named scrollbars (first match, as in regenerateGui)
	const scrollbarByName = new Map<string, number>();
	for (let i = 0; i < elements.length; i++) {
		const el = elements[i];
		if (el?.kind === 'scrollbar' && !scrollbarByName.has(el.element.name)) {
			scrollbarByName.set(el.element.name, i);
		}
	}

	const scrollOffsets = new Map<number, { dx: number; dy: number }>();
	const containerLinks = new Map<number, number>();
	for (let i = 0; i < elements.length; i++) {
		const c = elements[i];
		if (c?.kind !== 'container' || !c.element.scroll) continue;
		const sc = c.element.scroll;
		const barIdx = scrollbarByName.get(sc.scrollbar);
		if (barIdx === undefined) continue;
		const bar = elements[barIdx];
		if (bar?.kind !== 'scrollbar') continue;
		c.scrollbarIndex = barIdx;
		containerLinks.set(i, barIdx);

		const factor =
			sc.factor !== undefined && sc.factor !== '' ? atof(sc.factor) : 0.1;
		const vertical = sc.orientation === 'vertical';
		const horizontal = sc.orientation === 'horizontal';

		// GUIScrollContainer::setScrollBar: auto-calculate min/max/pageSize when content padding is set
		if (
			sc.padding !== undefined &&
			sc.padding !== '' &&
			factor !== 0 &&
			c.area &&
			(vertical || horizontal)
		) {
			const paddingPx = Math.trunc(f(f(atof(sc.padding)) * imgsize));
			let maxX2 = 0;
			let maxY2 = 0;
			for (const m of c.members) {
				// Skip elements inside a nested scroll_container (its area bounds them)
				let p = structure.parent[m];
				let insideNestedScroll = false;
				while (p !== i && p >= 0) {
					const pe = fs.elements[p];
					if (pe?.type === 'container' && pe.scroll) {
						insideNestedScroll = true;
						break;
					}
					p = structure.parent[p];
				}
				if (insideNestedScroll) continue;
				const child = elements[m];
				if (!child) continue;
				if (child.kind === 'container') {
					if (child.area) {
						maxX2 = Math.max(maxX2, child.area.x2);
						maxY2 = Math.max(maxY2, child.area.y2);
					}
				} else if (child.kind === 'label') {
					for (const b of child.blocks) {
						maxX2 = Math.max(maxX2, b.rect.x2);
						maxY2 = Math.max(maxY2, b.rect.y2);
					}
				} else {
					maxX2 = Math.max(maxX2, child.rect.x2);
					maxY2 = Math.max(maxY2, child.rect.y2);
				}
			}
			const visiblePx = vertical
				? c.area.y2 - c.area.y1
				: c.area.x2 - c.area.x1;
			const totalPx =
				paddingPx + (vertical ? maxY2 - c.area.y1 : maxX2 - c.area.x1);
			const hiddenPx = Math.max(0, totalPx - visiblePx);
			const scrollFactorPx = Math.abs(f(f(factor) * -imgsize));
			const max = scrollFactorPx > 0 ? Math.ceil(hiddenPx / scrollFactorPx) : 0;
			const barPx = bar.scrollbar.horizontal
				? bar.rect.x2 - bar.rect.x1
				: bar.rect.y2 - bar.rect.y1;
			const pageSize =
				visiblePx > 0 ? Math.trunc((totalPx * barPx) / visiblePx) : 0;
			const pos = options.scroll?.get(barIdx) ?? bar.element.value;
			const updated = layoutScrollbar(
				bar.rect,
				{
					...bar.scrollbar,
					min: 0,
					max,
					pageSize,
				},
				pos,
			);
			bar.scrollbar = updated;
			barOverrides.set(barIdx, updated);
		}

		const pos = bar.scrollbar.pos;
		if (pos !== 0 && factor !== 0) {
			const delta = f(-pos * f(factor));
			if (vertical) scrollOffsets.set(i, { dx: 0, dy: delta });
			else if (horizontal) scrollOffsets.set(i, { dx: delta, dy: 0 });
		}
	}

	if (scrollOffsets.size > 0) {
		({ elements, origins } = runPass(scrollOffsets, barOverrides));
		for (const [cIdx, barIdx] of containerLinks) {
			const c = elements[cIdx];
			if (c?.kind === 'container') c.scrollbarIndex = barIdx;
		}
	}

	const drawOrder = fs.elements.map((_, i) => i);
	// background[] / background9[] sit under background_parent, drawn before all other elements in every version
	const isBg = (el: Element) =>
		el.type === 'background' || el.type === 'background9';
	if (header.version < 3) {
		drawOrder.sort((a, b) => {
			const ea = fs.elements[a];
			const eb = fs.elements[b];
			const pa = isBg(ea) ? -10 : legacyPriority(ea);
			const pb = isBg(eb) ? -10 : legacyPriority(eb);
			return pa - pb;
		});
	} else {
		drawOrder.sort((a, b) => {
			const ba = isBg(fs.elements[a]) ? 0 : 1;
			const bb = isBg(fs.elements[b]) ? 0 : 1;
			return ba - bb;
		});
	}

	const bg = bgcolorState(
		fs.elements,
		header.version,
		options.fullscreenBg ?? DEFAULT_FULLSCREEN_BG,
	);
	const initialFocus = resolveInitialFocus(fs.elements, elements);
	return {
		screen,
		imgsize,
		btnHeight,
		font,
		form,
		...bg,
		initialFocus,
		nameTooltips,
		elements,
		origins,
		drawOrder,
	};
}

/** rect::isPointInside, which includes the lower-right edge */
function pointInside(r: Rect, x: number, y: number): boolean {
	return r.x1 <= x && r.y1 <= y && r.x2 >= x && r.y2 >= y;
}

/**
 * getElementFromPoint: the topmost element whose clip rect holds the point, by index.
 * Labels are skipped: the engine keeps them (and images) invisible except while drawing.
 */
export function elementAt(layout: Layout, x: number, y: number): number | null {
	for (let k = layout.drawOrder.length - 1; k >= 0; k--) {
		const i = layout.drawOrder[k];
		const el = layout.elements[i];
		if (
			(el?.kind === 'button' ||
				el?.kind === 'image_button' ||
				el?.kind === 'box' ||
				el?.kind === 'field' ||
				el?.kind === 'textarea' ||
				el?.kind === 'textlist' ||
				el?.kind === 'checkbox' ||
				el?.kind === 'scrollbar' ||
				el?.kind === 'tabheader' ||
				el?.kind === 'dropdown') &&
			pointInside(el.clip, x, y)
		)
			return i;
		// GUIInventoryList::isPointInside: only the slots, not the gaps
		if (el?.kind === 'list' && slotAt(el, x, y) !== null) return i;
	}
	return null;
}

/**
 * GUIInventoryList::getItemIndexAtPos: the slot under (x, y), or null. Only the one slot the
 * division picks is checked, so a slot's first column can miss where its start was rounded down.
 */
export function slotAt(list: ListLayout, x: number, y: number): number | null {
	if (isEmpty(list.clip) || !pointInside(list.clip, x, y)) return null;
	const { w } = list.element;
	const i =
		Math.trunc(f((x - list.rect.x1) / list.spacing)) +
		Math.trunc(f((y - list.rect.y1) / list.spacing)) * w;
	const slot = list.slots[i];
	if (!slot) return null;
	const c = intersect(slot, list.clip);
	return !isEmpty(c) && pointInside(c, x, y) ? i : null;
}

export type TabheaderHit =
	| { kind: 'left' }
	| { kind: 'right' }
	| { kind: 'tab'; index: number };

/** Hit-test a tabheader's scroll buttons and tabs */
export function tabheaderPartAt(
	th: TabheaderLayout,
	x: number,
	y: number,
): TabheaderHit | null {
	if (!pointInside(th.clip, x, y)) return null;
	if (th.scrollLeft && pointInside(th.scrollLeft.rect, x, y)) {
		return { kind: 'left' };
	}
	if (th.scrollRight && pointInside(th.scrollRight.rect, x, y)) {
		return { kind: 'right' };
	}
	// Active tab is drawn over neighbors, so check it first
	for (const t of th.tabs) {
		if (!t.active) continue;
		const expanded = {
			x1: t.rect.x1 - 2,
			y1: th.rect.y1,
			x2: t.rect.x2 + 2,
			y2: th.rect.y2,
		};
		if (pointInside(expanded, x, y)) return { kind: 'tab', index: t.index };
	}
	for (const t of th.tabs) {
		if (pointInside(t.rect, x, y)) return { kind: 'tab', index: t.index };
	}
	return null;
}

export type DropdownListHit =
	| { kind: 'scrollbar' }
	| { kind: 'row'; index: number };

/** Hit-test an open dropdown's popup list */
export function dropdownListHitAt(
	list: DropdownListLayout,
	x: number,
	y: number,
): DropdownListHit | null {
	if (!pointInside(list.clip, x, y)) return null;
	if (list.scrollbar && pointInside(list.scrollbarClip, x, y)) {
		return { kind: 'scrollbar' };
	}
	if (pointInside(list.clientClip, x, y)) {
		for (const row of list.rows) {
			if (pointInside(row.rect, x, y)) return { kind: 'row', index: row.index };
		}
	}
	return null;
}

const isEmpty = (r: Rect) => r.x2 <= r.x1 || r.y2 <= r.y1;

/**
 * Tooltip shown at pointer (x, y), following GUIFormSpecMenu::drawMenu precedence:
 * a hovered element's name tooltip wins over an area tooltip.
 */
export function tooltipAt(
	layout: Layout,
	x: number,
	y: number,
): TooltipSpec | null {
	const hovered = elementAt(layout, x, y);
	if (hovered !== null) {
		const el = layout.elements[hovered];
		if (
			(el?.kind === 'button' ||
				el?.kind === 'image_button' ||
				el?.kind === 'field' ||
				el?.kind === 'textarea' ||
				el?.kind === 'textlist' ||
				el?.kind === 'checkbox' ||
				el?.kind === 'scrollbar' ||
				el?.kind === 'tabheader' ||
				el?.kind === 'dropdown') &&
			el.element.name
		) {
			const spec = layout.nameTooltips[el.element.name];
			if (spec?.text) return spec;
		}
	}
	for (const el of layout.elements) {
		if (
			el?.kind === 'tooltip' &&
			!isEmpty(el.clip) &&
			pointInside(el.clip, x, y) &&
			el.element.text
		) {
			return {
				text: el.element.text,
				bgcolor: el.bgcolor,
				fontcolor: el.fontcolor,
			};
		}
	}
	return null;
}

/** GUIFormSpecMenu::showTooltip + positionTooltip (mouse) */
export function tooltipRect(
	layout: Layout,
	text: string,
	x: number,
	y: number,
): Rect {
	const dim = textDimension(layout.font, text);
	const w = dim.width + layout.btnHeight;
	const h = dim.height + 5;
	let tx = x + layout.btnHeight;
	let ty = y + layout.btnHeight;
	const txAlt = layout.screen.width - w - layout.btnHeight;
	const tyAlt = layout.screen.height - h - layout.btnHeight;
	const collision = (txAlt < tx ? 1 : 0) + 2 * (tyAlt < ty ? 1 : 0);
	if (collision === 1) {
		tx = txAlt;
	} else if (collision === 2) {
		ty = tyAlt;
	} else if (collision === 3) {
		tx = txAlt;
		ty = layout.screen.height - 2 * h - layout.btnHeight;
	}
	return { x1: tx, y1: ty, x2: tx + w, y2: ty + h };
}

/** The box the editor grabs an element by: a button's visible part, a label's drawn text, or its area */
export function editBox(layout: Layout, i: number): Rect | null {
	const el = layout.elements[i];
	if (!el) return null;
	if (el.kind === 'container') {
		if (el.area) return isEmpty(el.area) ? null : el.area;
		const boxes = el.members
			.filter((m) => {
				const kind = layout.elements[m]?.kind;
				return kind !== 'container' && kind !== 'tooltip';
			})
			.map((m) => editBox(layout, m))
			.filter((r) => r !== null);
		if (!boxes.length) return null;
		return {
			x1: Math.min(...boxes.map((r) => r.x1)),
			y1: Math.min(...boxes.map((r) => r.y1)),
			x2: Math.max(...boxes.map((r) => r.x2)),
			y2: Math.max(...boxes.map((r) => r.y2)),
		};
	}
	if (
		el.kind === 'button' ||
		el.kind === 'image_button' ||
		el.kind === 'image' ||
		el.kind === 'animated_image' ||
		el.kind === 'background' ||
		el.kind === 'box' ||
		el.kind === 'list' ||
		el.kind === 'field' ||
		el.kind === 'textarea' ||
		el.kind === 'textlist' ||
		el.kind === 'checkbox' ||
		el.kind === 'scrollbar' ||
		el.kind === 'tabheader' ||
		el.kind === 'dropdown' ||
		el.kind === 'tooltip'
	)
		return isEmpty(el.clip) ? null : el.clip;
	const boxes = el.blocks
		.map((b) => {
			if (b.valign !== 'center') return b.clip;
			const o = textOrigin(layout.font, b.text, b.rect, b.halign, b.valign);
			const dim = textDimension(layout.font, b.text);
			const h =
				el.element.type === 'vertlabel'
					? Array.from(el.element.text).length * layout.font.lineHeight
					: dim.height;
			return intersect(
				{ x1: o.x, y1: o.y, x2: o.x + dim.width, y2: o.y + h },
				b.clip,
			);
		})
		.filter((r) => !isEmpty(r));
	if (!boxes.length) return null;
	return {
		x1: Math.min(...boxes.map((r) => r.x1)),
		y1: Math.min(...boxes.map((r) => r.y1)),
		x2: Math.max(...boxes.map((r) => r.x2)),
		y2: Math.max(...boxes.map((r) => r.y2)),
	};
}

/** The topmost drawn element whose edit box holds the point, labels included */
export function editElementAt(
	layout: Layout,
	x: number,
	y: number,
	exclude?: ReadonlySet<number>,
): number | null {
	for (let k = layout.drawOrder.length - 1; k >= 0; k--) {
		const i = layout.drawOrder[k];
		if (exclude?.has(i) || layout.elements[i]?.kind === 'container') continue;
		const box = editBox(layout, i);
		if (box && pointInside(box, x, y)) return i;
	}
	return null;
}

export interface AlignedSide {
	index: number;
	rect: Rect;
	side: ResizeSide;
}

const ALL_SIDES: readonly ResizeSide[] = ['n', 'e', 's', 'w'];

function sideCoord(r: Rect, side: ResizeSide): number {
	switch (side) {
		case 'n':
			return r.y1;
		case 'e':
			return r.x2;
		case 's':
			return r.y2;
		case 'w':
			return r.x1;
	}
}

function parallelSides(side: ResizeSide): readonly [ResizeSide, ResizeSide] {
	return side === 'n' || side === 's' ? ['n', 's'] : ['w', 'e'];
}

const UNIT_EPS = 1e-4;

function unitSideCoord(
	layout: Layout,
	index: number,
	side: ResizeSide,
	box: Rect,
): number | undefined {
	const el = layout.elements[index];
	if (!el) return undefined;
	if (el.kind === 'container') {
		if (el.element.scroll) {
			const origin = layout.origins[index];
			if (!origin || !el.area) return undefined;
			const rawX = layout.form.x1 + Math.trunc(f(f(origin.x) * layout.imgsize));
			const rawY = layout.form.y1 + Math.trunc(f(f(origin.y) * layout.imgsize));
			const rawW = Math.trunc(f(f(el.element.scroll.w) * layout.imgsize));
			const rawH = Math.trunc(f(f(el.element.scroll.h) * layout.imgsize));
			const raw = { x1: rawX, y1: rawY, x2: rawX + rawW, y2: rawY + rawH };
			if (sideCoord(box, side) !== sideCoord(raw, side)) return undefined;
			switch (side) {
				case 'w':
					return origin.x;
				case 'n':
					return origin.y;
				case 'e':
					return origin.x + el.element.scroll.w;
				case 's':
					return origin.y + el.element.scroll.h;
			}
		}
		const edgePx = sideCoord(box, side);
		for (const m of el.members) {
			const mBox = editBox(layout, m);
			if (mBox && sideCoord(mBox, side) === edgePx) {
				const u = unitSideCoord(layout, m, side, mBox);
				if (u !== undefined) return u;
			}
		}
		return undefined;
	}

	const origin = layout.origins[index];
	if (!origin) return undefined;

	if (el.kind === 'label') {
		if (el.element.type === 'vertlabel') return undefined;
		const isArea =
			el.element.w !== undefined &&
			el.element.h !== undefined &&
			(el.element.w !== 0 || el.element.h !== 0);
		if (side === 'w') {
			return sideCoord(box, 'w') === el.rect.x1 ? origin.x : undefined;
		}
		if (!isArea || sideCoord(box, side) !== sideCoord(el.rect, side))
			return undefined;
		switch (side) {
			case 'n':
				return origin.y;
			case 'e':
				return origin.x + (el.element.w ?? 0);
			case 's':
				return origin.y + (el.element.h ?? 0);
		}
	}

	if (sideCoord(box, side) !== sideCoord(el.rect, side)) return undefined;

	if (el.kind === 'checkbox') {
		return side === 'w' ? origin.x : undefined;
	}
	if (el.kind === 'background' && el.autoClip) {
		return undefined;
	}
	if (el.kind === 'image') {
		if (el.element.w === undefined || el.element.h === undefined) {
			if (side === 'w') return origin.x;
			if (side === 'n') return origin.y;
			return undefined;
		}
		switch (side) {
			case 'w':
				return origin.x;
			case 'n':
				return origin.y;
			case 'e':
				return origin.x + el.element.w;
			case 's':
				return origin.y + el.element.h;
		}
	}
	if (el.kind === 'tabheader') {
		switch (side) {
			case 'w':
				return origin.x;
			case 's':
				return origin.y;
			case 'e':
				return el.element.w !== undefined ? origin.x + el.element.w : undefined;
			case 'n':
				return el.element.h !== undefined ? origin.y - el.element.h : undefined;
		}
	}
	if (el.kind === 'dropdown') {
		switch (side) {
			case 'w':
				return origin.x;
			case 'n':
				return origin.y;
			case 'e':
				return origin.x + el.element.w;
			case 's':
				return origin.y + (el.element.h ?? 1);
		}
	}
	switch (side) {
		case 'w':
			return origin.x;
		case 'n':
			return origin.y;
		case 'e':
			return origin.x + el.element.w;
		case 's':
			return origin.y + el.element.h;
	}
}

/** Sides on other elements (and the matching side on `activeIndex`) aligned with the moved/resized element */
export function alignedSides(
	layout: Layout,
	activeIndex: number,
	activeSide: ResizeSide | null,
	exclude?: ReadonlySet<number>,
): AlignedSide[] {
	const activeBox = editBox(layout, activeIndex);
	if (!activeBox) return [];
	const checked = activeSide ? [activeSide] : ALL_SIDES;
	const result: AlignedSide[] = [];

	for (const side of checked) {
		const targetPx = sideCoord(activeBox, side);
		const targetUnit = unitSideCoord(layout, activeIndex, side, activeBox);
		const candidates = parallelSides(side);
		let matched = false;
		for (let i = 0; i < layout.elements.length; i++) {
			if (i === activeIndex || exclude?.has(i)) continue;
			const box = editBox(layout, i);
			if (!box) continue;
			for (const otherSide of candidates) {
				const otherUnit = unitSideCoord(layout, i, otherSide, box);
				const aligned =
					targetUnit !== undefined && otherUnit !== undefined
						? Math.abs(otherUnit - targetUnit) <= UNIT_EPS
						: sideCoord(box, otherSide) === targetPx;
				if (aligned) {
					result.push({ index: i, rect: box, side: otherSide });
					matched = true;
				}
			}
		}
		if (matched) {
			result.push({ index: activeIndex, rect: activeBox, side });
		}
	}
	return result;
}
