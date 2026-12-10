// Formspec elements -> string, header elements in the only order the engine accepts.
import {
	type Element,
	type Formspec,
	type Header,
	type HeaderKey,
	isUrlButtonType,
	type Vec2,
} from './parse';
import { formspecEscape } from './tokenize';

export function formatNumber(n: number): string {
	const s = String(Math.round(n * 10000) / 10000);
	return s === '-0' ? '0' : s;
}

function vec(v: Vec2): string {
	return `${formatNumber(v.x)},${formatNumber(v.y)}`;
}

export function serializeElement(el: Element): string {
	switch (el.type) {
		case 'button':
		case 'button_exit':
		case 'button_url':
		case 'button_url_exit': {
			const url = isUrlButtonType(el.type) ? `;${el.url ?? ''}` : '';
			return `${el.type}[${formatNumber(el.x)},${formatNumber(el.y)};${formatNumber(el.w)},${formatNumber(el.h)};${el.name};${formspecEscape(el.label)}${url}]`;
		}
		case 'image_button':
		case 'image_button_exit': {
			const base = `${el.type}[${formatNumber(el.x)},${formatNumber(el.y)};${formatNumber(el.w)},${formatNumber(el.h)};${formspecEscape(el.texture)};${el.name};${formspecEscape(el.label)}`;
			if (el.pressedTexture !== undefined) {
				const noclip = el.noclip ? 'true' : 'false';
				const border = el.drawBorder === false ? 'false' : 'true';
				return `${base};${noclip};${border};${formspecEscape(el.pressedTexture)}]`;
			}
			if (el.noclip !== undefined || el.drawBorder !== undefined) {
				const noclip = el.noclip ? 'true' : 'false';
				const border = el.drawBorder === false ? 'false' : 'true';
				return `${base};${noclip};${border}]`;
			}
			return `${base}]`;
		}
		case 'image': {
			const pos = `${formatNumber(el.x)},${formatNumber(el.y)}`;
			if (el.w !== undefined && el.h !== undefined) {
				const middle = el.middle !== undefined ? `;${el.middle}` : '';
				return `image[${pos};${formatNumber(el.w)},${formatNumber(el.h)};${formspecEscape(el.texture)}${middle}]`;
			}
			return `image[${pos};${formspecEscape(el.texture)}]`;
		}
		case 'animated_image': {
			const base = `animated_image[${formatNumber(el.x)},${formatNumber(el.y)};${formatNumber(el.w)},${formatNumber(el.h)};${el.name};${formspecEscape(el.texture)};${Math.trunc(el.frameCount)};${Math.trunc(el.frameDuration)}`;
			if (el.middle !== undefined) {
				const start =
					el.frameStart !== undefined ? String(Math.trunc(el.frameStart)) : '';
				return `${base};${start};${el.middle}]`;
			}
			if (el.frameStart !== undefined) {
				return `${base};${Math.trunc(el.frameStart)}]`;
			}
			return `${base}]`;
		}
		case 'background':
		case 'background9': {
			const base = `${el.type}[${formatNumber(el.x)},${formatNumber(el.y)};${formatNumber(el.w)},${formatNumber(el.h)};${formspecEscape(el.texture)}`;
			if (el.middle !== undefined) {
				const clip = el.autoClip ? 'true' : 'false';
				return `${base};${clip};${el.middle}]`;
			}
			if (el.autoClip !== undefined) {
				return `${base};${el.autoClip}]`;
			}
			return `${base}]`;
		}
		case 'label': {
			const geom =
				el.w !== undefined && el.h !== undefined
					? `${formatNumber(el.w)},${formatNumber(el.h)};`
					: '';
			return `label[${formatNumber(el.x)},${formatNumber(el.y)};${geom}${formspecEscape(el.text)}]`;
		}
		case 'vertlabel':
			return `vertlabel[${formatNumber(el.x)},${formatNumber(el.y)};${formspecEscape(el.text)}]`;
		case 'box':
			return `box[${formatNumber(el.x)},${formatNumber(el.y)};${formatNumber(el.w)},${formatNumber(el.h)};${el.color}]`;
		case 'field':
			return `field[${formatNumber(el.x)},${formatNumber(el.y)};${formatNumber(el.w)},${formatNumber(el.h)};${el.name};${formspecEscape(el.label)};${formspecEscape(el.default)}]`;
		case 'textarea':
			return `textarea[${formatNumber(el.x)},${formatNumber(el.y)};${formatNumber(el.w)},${formatNumber(el.h)};${el.name};${formspecEscape(el.label)};${formspecEscape(el.default)}]`;
		case 'textlist': {
			const geom = `${formatNumber(el.x)},${formatNumber(el.y)};${formatNumber(el.w)},${formatNumber(el.h)}`;
			const items = el.items.map(formspecEscape).join(',');
			let tail = '';
			if (el.transparent !== undefined)
				tail = `;${el.selected ?? ''};${el.transparent}`;
			else if (el.selected !== undefined) tail = `;${el.selected}`;
			return `textlist[${geom};${el.name};${items}${tail}]`;
		}
		case 'pwdfield':
			return `pwdfield[${formatNumber(el.x)},${formatNumber(el.y)};${formatNumber(el.w)},${formatNumber(el.h)};${el.name};${formspecEscape(el.label)}]`;
		case 'set_focus':
			return `set_focus[${el.name}${el.force !== undefined ? `;${el.force}` : ''}]`;
		case 'allow_close':
			return `allow_close[${el.value}]`;
		case 'field_close_on_enter':
		case 'field_enter_after_edit':
			return `${el.type}[${el.name};${el.value}]`;
		case 'list': {
			const start = el.start === undefined ? '' : `;${el.start}`;
			return `list[${el.location};${el.list};${formatNumber(el.x)},${formatNumber(el.y)};${el.w},${el.h}${start}]`;
		}
		case 'listring':
			return el.location === undefined && el.list === undefined
				? 'listring[]'
				: `listring[${el.location ?? ''};${el.list ?? ''}]`;
		case 'listcolors': {
			const args = [el.slotBg, el.slotBgHover];
			// 4 arguments are rejected, so tooltip colours need the border slot too
			if (el.tooltipBg !== undefined || el.tooltipText !== undefined)
				args.push(
					el.slotBorder ?? '',
					el.tooltipBg ?? '',
					el.tooltipText ?? '',
				);
			else if (el.slotBorder !== undefined) args.push(el.slotBorder);
			return `listcolors[${args.join(';')}]`;
		}
		case 'checkbox': {
			const sel = el.selected === undefined ? '' : `;${el.selected}`;
			return `checkbox[${formatNumber(el.x)},${formatNumber(el.y)};${el.name};${formspecEscape(el.label)}${sel}]`;
		}
		case 'bgcolor': {
			const args = [el.color, el.fullscreen, el.fbgcolor];
			while (args.length > 1 && args[args.length - 1] === undefined) args.pop();
			return `bgcolor[${args.map((a) => a ?? '').join(';')}]`;
		}
		case 'tooltip': {
			const colors =
				el.bgcolor && el.fontcolor ? `;${el.bgcolor};${el.fontcolor}` : '';
			if (el.mode === 'area') {
				return `tooltip[${formatNumber(el.x)},${formatNumber(el.y)};${formatNumber(el.w)},${formatNumber(el.h)};${formspecEscape(el.text)}${colors}]`;
			}
			return `tooltip[${el.name};${formspecEscape(el.text)}${colors}]`;
		}
		case 'container': {
			const at = `${formatNumber(el.x)},${formatNumber(el.y)}`;
			const sc = el.scroll;
			if (!sc) return `container[${at}]`;
			const args = [
				`${at}`,
				`${formatNumber(sc.w)},${formatNumber(sc.h)}`,
				sc.scrollbar,
				sc.orientation,
			];
			if (sc.padding !== undefined) args.push(sc.factor ?? '', sc.padding);
			else if (sc.factor !== undefined) args.push(sc.factor);
			return `scroll_container[${args.join(';')}]`;
		}
		case 'container_end':
			return el.scroll ? 'scroll_container_end[]' : 'container_end[]';
		case 'scrollbar':
			return `scrollbar[${formatNumber(el.x)},${formatNumber(el.y)};${formatNumber(el.w)},${formatNumber(el.h)};${el.orientation};${el.name};${Math.trunc(el.value)}]`;
		case 'scrollbaroptions': {
			const opts: string[] = [];
			if (el.min !== undefined) opts.push(`min=${Math.trunc(el.min)}`);
			if (el.max !== undefined) opts.push(`max=${Math.trunc(el.max)}`);
			if (el.smallstep !== undefined)
				opts.push(`smallstep=${Math.trunc(el.smallstep)}`);
			if (el.largestep !== undefined)
				opts.push(`largestep=${Math.trunc(el.largestep)}`);
			if (el.thumbsize !== undefined)
				opts.push(`thumbsize=${Math.trunc(el.thumbsize)}`);
			if (el.arrows !== undefined) opts.push(`arrows=${el.arrows}`);
			return `scrollbaroptions[${opts.join(';')}]`;
		}
		case 'tabheader': {
			const pos = `${formatNumber(el.x)},${formatNumber(el.y)}`;
			const caps = el.captions.map((c) => formspecEscape(c)).join(',');
			const tab = String(Math.trunc(el.currentTab));
			if (el.h !== undefined) {
				const geom =
					el.w !== undefined
						? `${formatNumber(el.w)},${formatNumber(el.h)}`
						: formatNumber(el.h);
				const trans = el.transparent ? 'true' : 'false';
				const border = el.drawBorder === false ? 'false' : 'true';
				return `tabheader[${pos};${geom};${el.name};${caps};${tab};${trans};${border}]`;
			}
			if (el.transparent !== undefined || el.drawBorder !== undefined) {
				const trans = el.transparent ? 'true' : 'false';
				const border = el.drawBorder === false ? 'false' : 'true';
				return `tabheader[${pos};${el.name};${caps};${tab};${trans};${border}]`;
			}
			return `tabheader[${pos};${el.name};${caps};${tab}]`;
		}
		case 'dropdown': {
			const pos = `${formatNumber(el.x)},${formatNumber(el.y)}`;
			const geom =
				el.h !== undefined
					? `${formatNumber(el.w)},${formatNumber(el.h)}`
					: formatNumber(el.w);
			const items = el.items.map(formspecEscape).join(',');
			const sel =
				el.selected !== undefined ? String(Math.trunc(el.selected)) : '';
			const tail = el.indexEvent !== undefined ? `;${el.indexEvent}` : '';
			return `dropdown[${pos};${geom};${el.name};${items};${sel}${tail}]`;
		}
		case 'raw':
			return `${el.name}[${el.body}]`;
	}
}

/** One header element, or null when the header leaves it at its default */
export function serializeHeaderElement(
	key: HeaderKey,
	header: Header,
): string | null {
	switch (key) {
		case 'version':
			return header.version !== 1
				? `formspec_version[${header.version}]`
				: null;
		case 'size': {
			if (!header.size) return null;
			const { w, h, fixed } = header.size;
			return `size[${formatNumber(w)},${formatNumber(h)}${fixed ? ',true' : ''}]`;
		}
		default: {
			const v = header[key];
			return v ? `${key}[${vec(v)}]` : null;
		}
	}
}

const HEADER_KEYS: HeaderKey[] = [
	'version',
	'size',
	'position',
	'anchor',
	'padding',
];

/** One element per line; the engine trims whitespace around element names */
export function serializeFormspec({ header, elements }: Formspec): string {
	const lines: string[] = [];
	for (const key of HEADER_KEYS) {
		const line = serializeHeaderElement(key, header);
		if (line) lines.push(line);
	}
	if (header.noPrepend) lines.push('no_prepend[]');
	if (header.realCoordinates !== undefined)
		lines.push(`real_coordinates[${header.realCoordinates}]`);
	for (const el of elements) lines.push(serializeElement(el));
	return lines.join('\n');
}
