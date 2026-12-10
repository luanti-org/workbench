// Canvas 2D painter replaying the engine's draw calls: drawMenu, GUIButton::draw, StaticText::draw, CGUITTFont::draw.
import { type Color, cssColor } from './color';
import { type FontMetrics, placeGlyphs } from './font';
import {
	type AnimatedImageLayout,
	type BackgroundLayout,
	type ButtonLayout,
	type CheckboxLayout,
	type DropdownLayout,
	type DropdownListLayout,
	type FieldLayout,
	type ImageButtonLayout,
	type ImageLayout,
	intersect,
	type LabelLayout,
	type Layout,
	type ListLayout,
	type Rect,
	skinScale,
	type TabheaderLayout,
	type TextareaLayout,
	type TextBlock,
	type TextlistLayout,
	type TooltipSpec,
	tooltipRect,
} from './layout';
import { ARROW_SPRITES, type ScrollbarLayout } from './scrollbar';
import {
	type ButtonState,
	buttonColors,
	FONT_SHADOW_ALPHA,
	FONT_SHADOW_OFFSET,
	LABEL_TEXT,
	SKIN,
	TEXT_DISTANCE_X,
} from './skin';
import { textOrigin } from './text';
import {
	type AxisSpan,
	computeNineSlices,
	type PixelRect,
	wrapSliceAxis,
} from './textures';

/** Family name the page registers Arimo-Regular.ttf under */
export const FONT_FAMILY = 'Luanti Arimo';

export type TextureSource = CanvasImageSource & {
	width: number;
	height: number;
};

export type CheckboxImages = Partial<Record<'16' | '32' | '64', TextureSource>>;

export interface RenderOptions {
	/** What the form is drawn over (the 3D world in game) */
	backdrop: string;
	/** Per element index; default state when absent */
	buttonState?: (index: number) => ButtonState;
	/** Optional checked override per element index (for Preview click-to-toggle) */
	checkboxChecked?: (index: number) => boolean;
	/** Loaded checkbox_16/32/64.png images for density > 1.5 */
	checkboxIcons?: CheckboxImages;
	/** Resolves a texture name (and optional frame count for animated_image) to an image source */
	textures?: (name: string, frameCount?: number) => TextureSource | null;
	/** Elapsed ms for animated_image playback in View mode; 0 or omitted holds frameStart */
	animationTimeMs?: number;
	/** Focused element index; defaults to layout.initialFocus when undefined */
	focused?: number | null;
	/** The hovered slot of a list (with Edit off), by element index */
	hoveredSlot?: { index: number; slot: number } | null;
	/** Active tooltip at pointer position, drawn on top of the form */
	tooltip?: { spec: TooltipSpec; x: number; y: number } | null;
}

/** draw2DRectangle: alpha-blended fill of r clipped to clip */
function fill(
	ctx: CanvasRenderingContext2D,
	color: Color,
	r: Rect,
	clip?: Rect,
) {
	const c = clip ? intersect(r, clip) : r;
	if (c.x2 <= c.x1 || c.y2 <= c.y1 || color.a === 0) return;
	ctx.fillStyle = cssColor(color);
	ctx.fillRect(c.x1, c.y1, c.x2 - c.x1, c.y2 - c.y1);
}

/**
 * GUIInventoryList::draw: each slot's fill starts one pixel above its clipped rect. Borders are
 * lines drawn after all fills, on the pixels of their vertices: the slot grown by one pixel up and
 * left, clipped to the list, then its top raised one more pixel.
 */
function drawList(
	ctx: CanvasRenderingContext2D,
	el: ListLayout,
	hoveredSlot: number | null,
) {
	const borders: Rect[] = [];
	el.slots.forEach((slot, i) => {
		const c = intersect(slot, el.clip);
		if (c.x2 <= c.x1 || c.y2 <= c.y1) return;
		const color = i === hoveredSlot ? el.hoverColor : el.slotColor;
		fill(ctx, color, { ...c, y1: c.y1 - 1 });
		if (el.borderColor) {
			const b = intersect(
				{ ...slot, x1: slot.x1 - 1, y1: slot.y1 - 1 },
				el.clip,
			);
			borders.push({ ...b, y1: b.y1 - 1 });
		}
	});
	if (!el.borderColor) return;
	for (const b of borders) outline(ctx, el.borderColor, b);
}

/** A one-pixel rectangle outline covering x1..x2 and y1..y2 inclusive, each pixel blended once */
function outline(ctx: CanvasRenderingContext2D, color: Color, b: Rect) {
	fill(ctx, color, { x1: b.x1, y1: b.y1, x2: b.x2 + 1, y2: b.y1 + 1 });
	if (b.y2 > b.y1)
		fill(ctx, color, { x1: b.x1, y1: b.y2, x2: b.x2 + 1, y2: b.y2 + 1 });
	fill(ctx, color, { x1: b.x1, y1: b.y1 + 1, x2: b.x1 + 1, y2: b.y2 });
	if (b.x2 > b.x1)
		fill(ctx, color, { x1: b.x2, y1: b.y1 + 1, x2: b.x2 + 1, y2: b.y2 });
}

/** CGUISkin::drawColored3DButtonPaneStandard / ...Pressed */
function buttonPane(
	ctx: CanvasRenderingContext2D,
	rect: Rect,
	clip: Rect,
	colors: Color[],
	pressed: boolean,
) {
	const [darkShadow, shadow, face, highLight] = colors;
	const r = { ...rect };
	fill(ctx, pressed ? highLight : darkShadow, r, clip);
	r.x2 -= 1;
	r.y2 -= 1;
	fill(ctx, pressed ? darkShadow : highLight, r, clip);
	r.x1 += 1;
	r.y1 += 1;
	fill(ctx, shadow, r, clip);
	if (pressed) {
		r.x1 += 1;
		r.y1 += 1;
	} else {
		r.x2 -= 1;
		r.y2 -= 1;
	}
	fill(ctx, face, r, clip);
}

/** CGUISkin::drawColored3DSunkenPane (flat = false, fillBackGround = true) */
function sunkenPane(
	ctx: CanvasRenderingContext2D,
	r: Rect,
	clip: Rect,
	bgcolor: Color,
) {
	fill(ctx, bgcolor, r, clip);
	fill(
		ctx,
		SKIN.SHADOW_3D,
		{ x1: r.x1, y1: r.y1, x2: r.x2, y2: r.y1 + 1 },
		clip,
	);
	fill(
		ctx,
		SKIN.DARK_SHADOW_3D,
		{ x1: r.x1 + 1, y1: r.y1 + 1, x2: r.x2 - 1, y2: r.y1 + 2 },
		clip,
	);
	fill(
		ctx,
		SKIN.SHADOW_3D,
		{ x1: r.x1, y1: r.y1 + 1, x2: r.x1 + 1, y2: r.y2 },
		clip,
	);
	fill(
		ctx,
		SKIN.DARK_SHADOW_3D,
		{ x1: r.x1 + 1, y1: r.y1 + 2, x2: r.x1 + 2, y2: r.y2 - 1 },
		clip,
	);
	fill(
		ctx,
		SKIN.HIGH_LIGHT_3D,
		{ x1: r.x2 - 1, y1: r.y1 + 1, x2: r.x2, y2: r.y2 },
		clip,
	);
	fill(
		ctx,
		SKIN.HIGH_LIGHT_3D,
		{ x1: r.x1 + 1, y1: r.y2 - 1, x2: r.x2 - 1, y2: r.y2 },
		clip,
	);
}

/** CGUISkin::drawColored3DSunkenPane with flat = true */
function flatSunkenPane(
	ctx: CanvasRenderingContext2D,
	r: Rect,
	clip: Rect,
	bgcolor: Color | null,
) {
	if (bgcolor) fill(ctx, bgcolor, r, clip);
	fill(
		ctx,
		SKIN.SHADOW_3D,
		{ x1: r.x1, y1: r.y1, x2: r.x2, y2: r.y1 + 1 },
		clip,
	);
	fill(
		ctx,
		SKIN.SHADOW_3D,
		{ x1: r.x1, y1: r.y1 + 1, x2: r.x1 + 1, y2: r.y2 },
		clip,
	);
	fill(
		ctx,
		SKIN.HIGH_LIGHT_3D,
		{ x1: r.x2 - 1, y1: r.y1 + 1, x2: r.x2, y2: r.y2 },
		clip,
	);
	fill(
		ctx,
		SKIN.HIGH_LIGHT_3D,
		{ x1: r.x1 + 1, y1: r.y2 - 1, x2: r.x2 - 1, y2: r.y2 },
		clip,
	);
}

/** CGUIScrollBar::draw: the track, the thumb, then the two GUIButton arrows with their sprites */
function drawScrollbar(
	ctx: CanvasRenderingContext2D,
	sb: ScrollbarLayout,
	clip: Rect,
	scale: number,
) {
	fill(ctx, SKIN.SCROLLBAR, sb.rect, clip);
	const colors = buttonColors('default');
	if (sb.thumb) buttonPane(ctx, sb.thumb, clip, colors, false);
	// GUIButton::drawSprite scales the sprite by floor(skin scale)
	const k = Math.max(Math.floor(scale), 1);
	const arrows: readonly [Rect | null, readonly string[]][] = sb.horizontal
		? [
				[sb.up, ARROW_SPRITES.left],
				[sb.down, ARROW_SPRITES.right],
			]
		: [
				[sb.up, ARROW_SPRITES.up],
				[sb.down, ARROW_SPRITES.down],
			];
	for (const [button, rows] of arrows) {
		if (!button) continue;
		buttonPane(ctx, button, clip, colors, false);
		drawArrowSprite(ctx, button, clip, rows, SKIN.WINDOW_SYMBOL, k);
	}
}

function drawArrowSprite(
	ctx: CanvasRenderingContext2D,
	button: Rect,
	clip: Rect,
	rows: readonly string[],
	color: Color,
	k: number,
) {
	const cx = Math.trunc((button.x1 + button.x2) / 2);
	const cy = Math.trunc((button.y1 + button.y2) / 2);
	const spriteW = rows[0].length;
	const spriteH = rows.length;
	const x0 = cx - Math.trunc((spriteW * k) / 2);
	const y0 = cy - Math.trunc((spriteH * k) / 2);
	rows.forEach((row, dy) => {
		for (let dx = 0; dx < row.length; dx++) {
			if (row[dx] !== '#') continue;
			const x = x0 + dx * k;
			const y = y0 + dy * k;
			fill(ctx, color, { x1: x, y1: y, x2: x + k, y2: y + k }, clip);
		}
	});
}

/** CGUISkin::drawColored3DTabButton (EGUIA_UPPERLEFT) */
function drawTabButton(ctx: CanvasRenderingContext2D, r: Rect, clip: Rect) {
	fill(
		ctx,
		SKIN.HIGH_LIGHT_3D,
		{ x1: r.x1 + 1, y1: r.y1, x2: r.x2 - 2, y2: r.y1 + 1 },
		clip,
	);
	fill(
		ctx,
		SKIN.HIGH_LIGHT_3D,
		{ x1: r.x1, y1: r.y1 + 1, x2: r.x1 + 1, y2: r.y2 },
		clip,
	);
	fill(
		ctx,
		SKIN.FACE_3D,
		{ x1: r.x1 + 1, y1: r.y1 + 1, x2: r.x2 - 2, y2: r.y2 },
		clip,
	);
	fill(
		ctx,
		SKIN.SHADOW_3D,
		{ x1: r.x2 - 2, y1: r.y1 + 1, x2: r.x2 - 1, y2: r.y2 },
		clip,
	);
	fill(
		ctx,
		SKIN.DARK_SHADOW_3D,
		{ x1: r.x2 - 1, y1: r.y1 + 2, x2: r.x2, y2: r.y2 },
		clip,
	);
}

/** CGUITabControl::draw */
function drawTabheader(
	ctx: CanvasRenderingContext2D,
	layout: Layout,
	th: TabheaderLayout,
) {
	if (th.clip.x2 <= th.clip.x1 || th.clip.y2 <= th.clip.y1) return;
	if (th.tabs.length === 0) {
		fill(ctx, SKIN.HIGH_LIGHT_3D, th.rect, th.clip);
	}
	let activeTab: (typeof th.tabs)[number] | null = null;
	for (const tab of th.tabs) {
		if (tab.active) {
			activeTab = tab;
			continue;
		}
		drawTabButton(ctx, tab.rect, th.clip);
		drawTextBlock(
			ctx,
			layout.font,
			{
				rect: tab.rect,
				clip: intersect(tab.rect, th.clip),
				text: tab.caption,
				halign: 'center',
				valign: 'center',
			},
			SKIN.BUTTON_TEXT,
		);
	}
	if (activeTab) {
		const activeRect: Rect = {
			x1: activeTab.rect.x1 - 2,
			y1: th.rect.y1,
			x2: activeTab.rect.x2 + 2,
			y2: activeTab.rect.y2,
		};
		drawTabButton(ctx, activeRect, th.clip);
		drawTextBlock(
			ctx,
			layout.font,
			{
				rect: activeRect,
				clip: intersect(activeRect, th.clip),
				text: activeTab.caption,
				halign: 'center',
				valign: 'center',
			},
			SKIN.BUTTON_TEXT,
		);
	}
	if (th.drawBorder) {
		fill(
			ctx,
			SKIN.SHADOW_3D,
			{ x1: th.rect.x1, y1: th.rect.y2 - 1, x2: th.rect.x2, y2: th.rect.y2 },
			th.clip,
		);
	}
	const scale = skinScale(layout.screen);
	const k = Math.max(Math.floor(scale), 1);
	const colors = buttonColors('default');
	for (const [btn, rows] of [
		[th.scrollLeft, ARROW_SPRITES.left],
		[th.scrollRight, ARROW_SPRITES.right],
	] as const) {
		if (!btn) continue;
		buttonPane(ctx, btn.rect, th.clip, colors, false);
		if (btn.enabled) {
			drawArrowSprite(ctx, btn.rect, th.clip, rows, SKIN.WINDOW_SYMBOL, k);
		}
	}
}
function drawDropdown(
	ctx: CanvasRenderingContext2D,
	layout: Layout,
	d: DropdownLayout,
	focused: boolean,
	pressed: boolean,
) {
	if (d.clip.x2 <= d.clip.x1 || d.clip.y2 <= d.clip.y1) return;
	sunkenPane(ctx, d.rect, d.clip, SKIN.HIGH_LIGHT_3D);
	if (focused) fill(ctx, SKIN.HIGH_LIGHT, d.text.rect, d.clip);
	drawTextBlock(ctx, layout.font, d.text, SKIN.BUTTON_TEXT);
	const scale = skinScale(layout.screen);
	const k = Math.max(Math.floor(scale), 1);
	buttonPane(
		ctx,
		d.buttonRect,
		d.clip,
		buttonColors(pressed ? 'pressed' : 'default'),
		pressed,
	);
	drawArrowSprite(
		ctx,
		d.buttonRect,
		d.clip,
		ARROW_SPRITES.down,
		SKIN.WINDOW_SYMBOL,
		k,
	);
}

function drawDropdownList(
	ctx: CanvasRenderingContext2D,
	layout: Layout,
	list: DropdownListLayout,
) {
	if (list.clip.x2 <= list.clip.x1 || list.clip.y2 <= list.clip.y1) return;
	sunkenPane(ctx, list.rect, list.clip, SKIN.HIGH_LIGHT_3D);
	for (const row of list.rows) {
		if (row.highlighted) fill(ctx, SKIN.HIGH_LIGHT, row.rect, list.clientClip);
		drawTextBlock(ctx, layout.font, row.text, SKIN.BUTTON_TEXT);
	}
	if (list.scrollbar) {
		drawScrollbar(
			ctx,
			list.scrollbar,
			list.scrollbarClip,
			skinScale(layout.screen),
		);
	}
}

function drawTextBlock(
	ctx: CanvasRenderingContext2D,
	font: FontMetrics,
	block: TextBlock,
	color: Color,
) {
	if (!block.text) return;
	const { x, y } = textOrigin(
		font,
		block.text,
		block.rect,
		block.halign,
		block.valign,
	);
	drawGlyphs(ctx, font, block.text, x, y, block.clip, color);
}

function drawGlyphs(
	ctx: CanvasRenderingContext2D,
	font: FontMetrics,
	text: string,
	x: number,
	y: number,
	clip: Rect,
	color: Color,
) {
	if (clip.x2 <= clip.x1 || clip.y2 <= clip.y1) return;
	const glyphs = placeGlyphs(font, text, x, y, clip);
	if (glyphs.length === 0) return;
	ctx.save();
	ctx.beginPath();
	ctx.rect(clip.x1, clip.y1, clip.x2 - clip.x1, clip.y2 - clip.y1);
	ctx.clip();
	ctx.font = `${font.size}px "${FONT_FAMILY}"`;
	ctx.textBaseline = 'alphabetic';
	ctx.textAlign = 'left';
	ctx.fontKerning = 'none';
	const shadowAlpha = Math.min(
		255,
		Math.max(0, Math.round((FONT_SHADOW_ALPHA * color.a) / 255)),
	);
	if (FONT_SHADOW_OFFSET && shadowAlpha > 0) {
		ctx.fillStyle = cssColor({ r: 0, g: 0, b: 0, a: shadowAlpha });
		for (const g of glyphs) {
			ctx.fillText(
				g.ch,
				g.x + FONT_SHADOW_OFFSET,
				g.y + font.ascender + FONT_SHADOW_OFFSET,
			);
		}
	}
	ctx.fillStyle = cssColor(color);
	for (const g of glyphs) ctx.fillText(g.ch, g.x, g.y + font.ascender);
	ctx.restore();
}

function drawSpan(
	ctx: CanvasRenderingContext2D,
	img: TextureSource,
	sx: AxisSpan,
	sy: AxisSpan,
) {
	if (sx.srcLen <= 0 || sy.srcLen <= 0) return;
	if (sx.flip || sy.flip) {
		ctx.save();
		ctx.translate(
			sx.flip ? sx.destStart + sx.destLen : sx.destStart,
			sy.flip ? sy.destStart + sy.destLen : sy.destStart,
		);
		ctx.scale(sx.flip ? -1 : 1, sy.flip ? -1 : 1);
		ctx.drawImage(
			img,
			sx.srcStart,
			sy.srcStart,
			sx.srcLen,
			sy.srcLen,
			0,
			0,
			sx.destLen,
			sy.destLen,
		);
		ctx.restore();
	} else {
		ctx.drawImage(
			img,
			sx.srcStart,
			sy.srcStart,
			sx.srcLen,
			sy.srcLen,
			sx.destStart,
			sy.destStart,
			sx.destLen,
			sy.destLen,
		);
	}
}

function drawTexture(
	ctx: CanvasRenderingContext2D,
	img: TextureSource,
	dest: Rect,
	src: PixelRect,
	clip: Rect,
	middle: PixelRect | null,
) {
	if (clip.x2 <= clip.x1 || clip.y2 <= clip.y1) return;
	if (dest.x2 <= dest.x1 || dest.y2 <= dest.y1) return;
	if (src.x2 <= src.x1 || src.y2 <= src.y1) return;
	ctx.save();
	ctx.beginPath();
	ctx.rect(clip.x1, clip.y1, clip.x2 - clip.x1, clip.y2 - clip.y1);
	ctx.clip();
	ctx.imageSmoothingEnabled = false;
	if (middle) {
		for (const slice of computeNineSlices(dest, src, middle)) {
			const xs = wrapSliceAxis(
				slice.src.x1,
				slice.src.x2,
				slice.dest.x1,
				slice.dest.x2,
				img.width,
			);
			const ys = wrapSliceAxis(
				slice.src.y1,
				slice.src.y2,
				slice.dest.y1,
				slice.dest.y2,
				img.height,
			);
			for (const sy of ys) for (const sx of xs) drawSpan(ctx, img, sx, sy);
		}
	} else {
		ctx.drawImage(
			img,
			src.x1,
			src.y1,
			src.x2 - src.x1,
			src.y2 - src.y1,
			dest.x1,
			dest.y1,
			dest.x2 - dest.x1,
			dest.y2 - dest.y1,
		);
	}
	ctx.restore();
}

function drawImageElement(
	ctx: CanvasRenderingContext2D,
	el: ImageLayout | BackgroundLayout,
	textures?: RenderOptions['textures'],
) {
	if (!el.element.texture) return;
	const img = textures?.(el.element.texture);
	if (!img || img.width <= 0 || img.height <= 0) return;
	drawTexture(
		ctx,
		img,
		el.rect,
		{ x1: 0, y1: 0, x2: img.width, y2: img.height },
		el.kind === 'background' ? el.drawClip : el.clip,
		el.middle,
	);
}

function drawAnimatedImage(
	ctx: CanvasRenderingContext2D,
	el: AnimatedImageLayout,
	textures?: RenderOptions['textures'],
	animationTimeMs = 0,
) {
	if (!el.element.texture) return;
	const img = textures?.(el.element.texture, el.frameCount);
	if (!img || img.width <= 0 || img.height <= 0) return;
	const fc = Math.max(1, Math.min(el.frameCount, img.height));
	const frameH = Math.trunc(img.height / fc);
	if (frameH <= 0) return;
	const step =
		animationTimeMs > 0 && fc > 1 && el.frameDuration > 0
			? Math.trunc(animationTimeMs / el.frameDuration)
			: 0;
	const frameIdx = (Math.min(el.frameIndex, fc - 1) + step) % fc;
	drawTexture(
		ctx,
		img,
		el.rect,
		{
			x1: 0,
			y1: frameH * frameIdx,
			x2: img.width,
			y2: frameH * (frameIdx + 1),
		},
		el.clip,
		el.middle,
	);
}

function drawImageButton(
	ctx: CanvasRenderingContext2D,
	font: FontMetrics,
	b: ImageButtonLayout,
	state: ButtonState,
	textures?: RenderOptions['textures'],
) {
	const pressed = state === 'pressed';
	if (b.drawBorder) {
		buttonPane(ctx, b.rect, b.clip, buttonColors(state), pressed);
	}
	const o = pressed ? 1 : 0;
	const childRect = {
		x1: b.rect.x1 + o,
		y1: b.rect.y1 + o,
		x2: b.rect.x2 + o,
		y2: b.rect.y2 + o,
	};
	const texName =
		pressed && b.element.pressedTexture
			? b.element.pressedTexture
			: b.element.texture;
	if (texName) {
		const img = textures?.(texName);
		if (img && img.width > 0 && img.height > 0) {
			drawTexture(
				ctx,
				img,
				childRect,
				{ x1: 0, y1: 0, x2: img.width, y2: img.height },
				b.clip,
				null,
			);
		}
	}
	const block: TextBlock = {
		rect: childRect,
		clip: intersect(childRect, b.clip),
		text: b.element.label,
		halign: 'center',
		valign: 'center',
	};
	drawTextBlock(ctx, font, block, SKIN.BUTTON_TEXT);
}

function drawButton(
	ctx: CanvasRenderingContext2D,
	font: FontMetrics,
	b: ButtonLayout,
	state: ButtonState,
) {
	const pressed = state === 'pressed';
	buttonPane(ctx, b.rect, b.clip, buttonColors(state), pressed);
	// The label is a child StaticText filling the button, moved by the 1px press offset
	const o = pressed ? 1 : 0;
	const textRect = {
		x1: b.rect.x1 + o,
		y1: b.rect.y1 + o,
		x2: b.rect.x2 + o,
		y2: b.rect.y2 + o,
	};
	const block: TextBlock = {
		rect: textRect,
		clip: intersect(textRect, b.clip),
		text: b.element.label,
		halign: 'center',
		valign: 'center',
	};
	drawTextBlock(ctx, font, block, SKIN.BUTTON_TEXT);
}

function drawLabel(
	ctx: CanvasRenderingContext2D,
	font: FontMetrics,
	l: LabelLayout,
) {
	for (const block of l.blocks) drawTextBlock(ctx, font, block, LABEL_TEXT);
}

function drawField(
	ctx: CanvasRenderingContext2D,
	font: FontMetrics,
	f: FieldLayout,
	focused: boolean,
) {
	if (!f.editable) {
		drawTextBlock(ctx, font, f.text, LABEL_TEXT);
		return;
	}
	sunkenPane(
		ctx,
		f.rect,
		f.clip,
		focused ? SKIN.FOCUSED_EDITABLE : SKIN.EDITABLE,
	);
	drawTextBlock(ctx, font, f.text, SKIN.BUTTON_TEXT);
	if (focused) {
		drawTextBlock(
			ctx,
			font,
			{
				rect: {
					x1: f.cursorX,
					y1: f.text.rect.y1,
					x2: f.text.rect.x2,
					y2: f.text.rect.y2,
				},
				clip: f.text.clip,
				text: '_',
				halign: 'start',
				valign: 'font-center',
			},
			SKIN.BUTTON_TEXT,
		);
	}
	if (f.labelAbove) drawTextBlock(ctx, font, f.labelAbove, LABEL_TEXT);
}

function drawTextarea(
	ctx: CanvasRenderingContext2D,
	layout: Layout,
	t: TextareaLayout,
	focused: boolean,
) {
	const { font } = layout;
	if (t.editable) sunkenPane(ctx, t.rect, t.clip, SKIN.WINDOW);
	for (const line of t.lines) drawTextBlock(ctx, font, line, SKIN.BUTTON_TEXT);
	if (focused && t.cursor) drawTextBlock(ctx, font, t.cursor, SKIN.BUTTON_TEXT);
	if (t.scrollbar)
		drawScrollbar(ctx, t.scrollbar, t.scrollbarClip, skinScale(layout.screen));
	if (t.labelAbove) drawTextBlock(ctx, font, t.labelAbove, LABEL_TEXT);
}

function drawTextlist(
	ctx: CanvasRenderingContext2D,
	layout: Layout,
	t: TextlistLayout,
) {
	if (!t.transparent) flatSunkenPane(ctx, t.rect, t.clip, SKIN.HIGH_LIGHT_3D);
	for (const row of t.rows) {
		if (row.selected) fill(ctx, SKIN.HIGH_LIGHT, row.rect, t.clientClip);
		drawTextBlock(ctx, layout.font, row.text, SKIN.BUTTON_TEXT);
	}
	if (t.scrollbar)
		drawScrollbar(ctx, t.scrollbar, t.scrollbarClip, skinScale(layout.screen));
}

/** Sprite 233 of Irrlicht's BuiltInFont.h (EGDI_CHECK_BOX_CHECKED) */
const BUILTIN_CHECK_ROWS = [
	'......#',
	'.....##',
	'#...###',
	'##.###.',
	'#####..',
	'.###...',
	'..#....',
];

function drawBuiltinCheck(
	ctx: CanvasRenderingContext2D,
	cx: number,
	cy: number,
	clip: Rect,
) {
	for (let dy = 0; dy < BUILTIN_CHECK_ROWS.length; dy++) {
		const row = BUILTIN_CHECK_ROWS[dy];
		for (let dx = 0; dx < row.length; dx++) {
			if (row[dx] !== '#') continue;
			const x = cx - 3 + dx;
			const y = cy - 3 + dy;
			fill(ctx, SKIN.BUTTON_TEXT, { x1: x, y1: y, x2: x + 1, y2: y + 1 }, clip);
		}
	}
}

function drawCheckbox(
	ctx: CanvasRenderingContext2D,
	font: FontMetrics,
	cb: CheckboxLayout,
	pressed: boolean,
	checked: boolean,
	icons?: CheckboxImages,
) {
	sunkenPane(
		ctx,
		cb.boxRect,
		cb.clip,
		pressed ? SKIN.FOCUSED_EDITABLE : SKIN.EDITABLE,
	);
	if (checked && cb.clip.x2 > cb.clip.x1 && cb.clip.y2 > cb.clip.y1) {
		const cx = Math.trunc((cb.boxRect.x1 + cb.boxRect.x2) / 2);
		const cy = Math.trunc((cb.boxRect.y1 + cb.boxRect.y2) / 2);
		const img = cb.icon === 'builtin' ? undefined : icons?.[cb.icon];
		if (img && img.width > 0) {
			ctx.save();
			ctx.beginPath();
			ctx.rect(
				cb.clip.x1,
				cb.clip.y1,
				cb.clip.x2 - cb.clip.x1,
				cb.clip.y2 - cb.clip.y1,
			);
			ctx.clip();
			ctx.imageSmoothingEnabled = false;
			ctx.drawImage(
				img,
				cx - Math.trunc(img.width / 2),
				cy - Math.trunc(img.height / 2),
			);
			ctx.restore();
		} else {
			drawBuiltinCheck(ctx, cx, cy, cb.clip);
		}
	}
	if (cb.label) drawTextBlock(ctx, font, cb.label, SKIN.BUTTON_TEXT);
}

/** StaticText::draw for m_tooltip_element: background, flat sunken border, centered text */
function drawTooltip(
	ctx: CanvasRenderingContext2D,
	layout: Layout,
	spec: TooltipSpec,
	x: number,
	y: number,
	screen: Rect,
) {
	const rect = tooltipRect(layout, spec.text, x, y);
	const clip = intersect(rect, screen);
	if (clip.x2 <= clip.x1 || clip.y2 <= clip.y1) return;
	fill(ctx, spec.bgcolor, rect, clip);
	fill(
		ctx,
		SKIN.SHADOW_3D,
		{ x1: rect.x1, y1: rect.y1, x2: rect.x2, y2: rect.y1 + 1 },
		clip,
	);
	fill(
		ctx,
		SKIN.SHADOW_3D,
		{ x1: rect.x1, y1: rect.y1 + 1, x2: rect.x1 + 1, y2: rect.y2 },
		clip,
	);
	fill(
		ctx,
		SKIN.HIGH_LIGHT_3D,
		{ x1: rect.x2 - 1, y1: rect.y1 + 1, x2: rect.x2, y2: rect.y2 },
		clip,
	);
	fill(
		ctx,
		SKIN.HIGH_LIGHT_3D,
		{ x1: rect.x1 + 1, y1: rect.y2 - 1, x2: rect.x2 - 1, y2: rect.y2 },
		clip,
	);
	const textRect = {
		x1: rect.x1 + TEXT_DISTANCE_X,
		y1: rect.y1,
		x2: rect.x2,
		y2: rect.y2,
	};
	drawTextBlock(
		ctx,
		layout.font,
		{
			rect: textRect,
			clip,
			text: spec.text,
			halign: 'center',
			valign: 'center',
		},
		spec.fontcolor,
	);
}

export function renderFormspec(
	ctx: CanvasRenderingContext2D,
	layout: Layout,
	options: RenderOptions,
) {
	const { width, height } = layout.screen;
	const screen = { x1: 0, y1: 0, x2: width, y2: height };
	ctx.fillStyle = options.backdrop;
	ctx.fillRect(0, 0, width, height);
	if (layout.fullscreenBg) fill(ctx, layout.fullscreenBg, screen);
	if (layout.formBg) fill(ctx, layout.formBg, layout.form, screen);

	const focused =
		options.focused === undefined ? layout.initialFocus : options.focused;
	let openList: DropdownListLayout | null = null;
	for (const i of layout.drawOrder) {
		const el = layout.elements[i];
		if (el?.kind === 'button')
			drawButton(ctx, layout.font, el, options.buttonState?.(i) ?? 'default');
		else if (el?.kind === 'image_button')
			drawImageButton(
				ctx,
				layout.font,
				el,
				options.buttonState?.(i) ?? 'default',
				options.textures,
			);
		else if (el?.kind === 'image' || el?.kind === 'background')
			drawImageElement(ctx, el, options.textures);
		else if (el?.kind === 'animated_image')
			drawAnimatedImage(ctx, el, options.textures, options.animationTimeMs);
		else if (el?.kind === 'label') drawLabel(ctx, layout.font, el);
		else if (el?.kind === 'box') fill(ctx, el.color, el.rect, el.clip);
		else if (el?.kind === 'list')
			drawList(
				ctx,
				el,
				options.hoveredSlot?.index === i ? options.hoveredSlot.slot : null,
			);
		else if (el?.kind === 'field')
			drawField(ctx, layout.font, el, i === focused);
		else if (el?.kind === 'textarea')
			drawTextarea(ctx, layout, el, i === focused);
		else if (el?.kind === 'textlist') drawTextlist(ctx, layout, el);
		else if (el?.kind === 'scrollbar')
			drawScrollbar(ctx, el.scrollbar, el.clip, skinScale(layout.screen));
		else if (el?.kind === 'tabheader') drawTabheader(ctx, layout, el);
		else if (el?.kind === 'dropdown') {
			drawDropdown(
				ctx,
				layout,
				el,
				i === focused,
				options.buttonState?.(i) === 'pressed' || el.list !== null,
			);
			if (el.list) openList = el.list;
		} else if (el?.kind === 'checkbox')
			drawCheckbox(
				ctx,
				layout.font,
				el,
				options.buttonState?.(i) === 'pressed',
				options.checkboxChecked?.(i) ?? Boolean(el.element.selected),
				options.checkboxIcons,
			);
	}
	if (openList) drawDropdownList(ctx, layout, openList);
	if (options.tooltip) {
		drawTooltip(
			ctx,
			layout,
			options.tooltip.spec,
			options.tooltip.x,
			options.tooltip.y,
			screen,
		);
	}
}
