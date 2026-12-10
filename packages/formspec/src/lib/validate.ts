import { parseColor } from './color';
import { containerStructure, elementName } from './edit';
import {
	type Diagnostic,
	isButtonElement,
	isImageButtonElement,
	type ParseResult,
} from './parse';
import { hasTextureModifiers } from './textures';

export type DiagnosticSeverity = 'error' | 'warning' | null;

export function validateFormspec(result: ParseResult): Diagnostic[] {
	const diagnostics: Diagnostic[] = [];
	const { elements } = result.formspec;
	const { ranges } = result;
	const nameCounts = new Map<string, { count: number; dupIndex: number }>();

	for (let i = 0; i < elements.length; i++) {
		const el = elements[i];
		const range = ranges[i] ?? { start: 0, end: 0 };

		if (
			isButtonElement(el) ||
			isImageButtonElement(el) ||
			el.type === 'pwdfield' ||
			el.type === 'textlist' ||
			el.type === 'checkbox' ||
			el.type === 'scrollbar' ||
			el.type === 'tabheader' ||
			el.type === 'dropdown'
		) {
			if (!el.name) {
				diagnostics.push({
					level: 'error',
					message: `${el.type}: element name is empty`,
					start: range.start,
					end: range.end,
				});
			}
			if (
				el.type === 'tabheader' &&
				el.captions.length > 0 &&
				(el.currentTab < 1 || el.currentTab > el.captions.length)
			) {
				diagnostics.push({
					level: 'warning',
					message: `tabheader: current_tab ${el.currentTab} is outside 1..${el.captions.length}`,
					start: range.start,
					end: range.end,
				});
			}
			if (
				el.type === 'dropdown' &&
				el.selected !== undefined &&
				el.items.length > 0 &&
				(el.selected < 0 || el.selected > el.items.length)
			) {
				diagnostics.push({
					level: 'warning',
					message: `dropdown: selected_idx ${el.selected} is outside 0..${el.items.length}`,
					start: range.start,
					end: range.end,
				});
			}
			if (
				el.type === 'scrollbar' &&
				el.orientation !== 'vertical' &&
				el.orientation !== 'horizontal'
			) {
				diagnostics.push({
					level: 'warning',
					message: `scrollbar: orientation "${el.orientation}" is not vertical or horizontal (treated as horizontal)`,
					start: range.start,
					end: range.end,
				});
			}
		} else if (el.type === 'scrollbaroptions') {
			if (el.smallstep !== undefined && el.smallstep < 0) {
				diagnostics.push({
					level: 'warning',
					message: 'scrollbaroptions: negative smallstep resets to 10',
					start: range.start,
					end: range.end,
				});
			}
			if (el.largestep !== undefined && el.largestep < 0) {
				diagnostics.push({
					level: 'warning',
					message: 'scrollbaroptions: negative largestep resets to 100',
					start: range.start,
					end: range.end,
				});
			}
			if (el.thumbsize !== undefined && el.thumbsize <= 0) {
				diagnostics.push({
					level: 'warning',
					message: 'scrollbaroptions: non-positive thumbsize resets to 1',
					start: range.start,
					end: range.end,
				});
			}
		} else if (el.type === 'animated_image') {
			if (el.frameCount < 1) {
				diagnostics.push({
					level: 'warning',
					message:
						'animated_image: frame count must be at least 1 (clamped to 1)',
					start: range.start,
					end: range.end,
				});
			}
			if (el.frameDuration < 0) {
				diagnostics.push({
					level: 'warning',
					message: 'animated_image: frame duration is negative',
					start: range.start,
					end: range.end,
				});
			}
			const maxFrame = Math.max(1, el.frameCount);
			if (
				el.frameStart !== undefined &&
				(el.frameStart < 1 || el.frameStart > maxFrame)
			) {
				diagnostics.push({
					level: 'warning',
					message: `animated_image: frame start ${el.frameStart} is outside 1..${maxFrame}`,
					start: range.start,
					end: range.end,
				});
			}
		} else if (el.type === 'textarea' && !el.name && !el.label && !el.default) {
			diagnostics.push({
				level: 'warning',
				message:
					'textarea: empty name with no label or default renders nothing',
				start: range.start,
				end: range.end,
			});
		} else if (el.type === 'set_focus' && !el.name) {
			diagnostics.push({
				level: 'error',
				message: 'set_focus: element name is empty',
				start: range.start,
				end: range.end,
			});
		} else if (el.type === 'tooltip' && el.mode === 'name' && !el.name) {
			diagnostics.push({
				level: 'error',
				message: 'tooltip: element name is empty',
				start: range.start,
				end: range.end,
			});
		}

		if (
			(el.type === 'image' || el.type === 'animated_image') &&
			el.middle &&
			result.formspec.header.version < 6
		) {
			diagnostics.push({
				level: 'warning',
				message: `${el.type}: 9-slice middle requires formspec_version 6 or later`,
				start: range.start,
				end: range.end,
			});
		}

		if (
			(el.type === 'image' ||
				el.type === 'animated_image' ||
				el.type === 'background' ||
				el.type === 'background9' ||
				isImageButtonElement(el)) &&
			(hasTextureModifiers(el.texture) ||
				(isImageButtonElement(el) &&
					el.pressedTexture !== undefined &&
					hasTextureModifiers(el.pressedTexture)))
		) {
			diagnostics.push({
				level: 'info',
				message: `${el.type}: texture modifiers (^...) are not rendered in the preview yet`,
				start: range.start,
				end: range.end,
			});
		}

		const name = elementName(el);
		if (name) {
			const entry = nameCounts.get(name);
			if (entry) {
				entry.count++;
				if (entry.dupIndex === -1) entry.dupIndex = i;
			} else {
				nameCounts.set(name, { count: 1, dupIndex: -1 });
			}
		}
	}

	for (const [name, { count, dupIndex }] of nameCounts) {
		if (count < 2) continue;
		const range = ranges[dupIndex] ?? { start: 0, end: 0 };
		diagnostics.push({
			level: 'warning',
			message: `duplicate element name "${name}" (used ${count} times)`,
			start: range.start,
			end: range.end,
		});
	}

	const structure = containerStructure(elements);
	for (const [set, message] of [
		[structure.orphanEnds, 'container_end: no matching container'],
		[structure.unclosed, 'container: no matching container_end'],
	] as const) {
		for (const i of set) {
			const range = ranges[i] ?? { start: 0, end: 0 };
			diagnostics.push({
				level: 'warning',
				message,
				start: range.start,
				end: range.end,
			});
		}
	}

	const fieldNames = new Set<string>();
	const textareaNames = new Set<string>();
	for (const el of elements) {
		if ((el.type === 'field' || el.type === 'pwdfield') && el.name)
			fieldNames.add(el.name);
		else if (el.type === 'textarea' && el.name) textareaNames.add(el.name);
	}
	let lists = 0;
	for (let i = 0; i < elements.length; i++) {
		const el = elements[i];
		const range = ranges[i] ?? { start: 0, end: 0 };
		if (el.type === 'list') lists++;
		else if (el.type === 'listring' && el.location === undefined && lists < 2) {
			diagnostics.push({
				level: 'warning',
				message: `listring[] needs two list[] before it, found ${lists}`,
				start: range.start,
				end: range.end,
			});
		} else if (
			(el.type === 'field_close_on_enter' ||
				el.type === 'field_enter_after_edit') &&
			!fieldNames.has(el.name) &&
			!(el.type === 'field_enter_after_edit' && textareaNames.has(el.name))
		) {
			diagnostics.push({
				level: 'warning',
				message: !el.name
					? `${el.type}: field name is empty`
					: textareaNames.has(el.name)
						? `${el.type}: "${el.name}" is a textarea, where Enter adds a line`
						: `${el.type}: no field named "${el.name}"`,
				start: range.start,
				end: range.end,
			});
		}
	}

	// Tooltips take the listcolors[] tooltip colours in effect when they are parsed
	let plainTooltips = 0;
	for (let i = 0; i < elements.length; i++) {
		const el = elements[i];
		if (el.type === 'tooltip' && el.bgcolor === undefined) plainTooltips++;
		else if (
			el.type === 'listcolors' &&
			plainTooltips > 0 &&
			((el.tooltipBg !== undefined && parseColor(el.tooltipBg)) ||
				(el.tooltipText !== undefined && parseColor(el.tooltipText)))
		) {
			const range = ranges[i] ?? { start: 0, end: 0 };
			diagnostics.push({
				level: 'warning',
				message: `listcolors: ${plainTooltips === 1 ? 'a tooltip[] above it keeps' : `${plainTooltips} tooltip[] above it keep`} the default tooltip colours; move it before them`,
				start: range.start,
				end: range.end,
			});
		}
	}

	const scrollbars = new Set<string>();
	for (const el of elements) {
		if (el.type === 'scrollbar') {
			if (el.name) scrollbars.add(el.name);
		} else if (el.type === 'raw' && el.name === 'scrollbar') {
			const name = el.body.split(';')[3];
			if (name !== undefined) scrollbars.add(name);
		}
	}
	for (let i = 0; i < elements.length; i++) {
		const el = elements[i];
		const range = ranges[i] ?? { start: 0, end: 0 };
		if (el.type === 'container' && el.scroll) {
			const sc = el.scroll;
			const warn = (message: string) =>
				diagnostics.push({
					level: 'warning',
					message,
					start: range.start,
					end: range.end,
				});
			if (sc.orientation !== 'vertical' && sc.orientation !== 'horizontal')
				warn(
					`scroll_container: orientation "${sc.orientation}" is not vertical or horizontal`,
				);
			if (!scrollbars.has(sc.scrollbar))
				warn(`scroll_container: no scrollbar named "${sc.scrollbar}"`);
			const end = structure.endOf.get(i);
			if (end !== undefined && !(elements[end] as { scroll?: true }).scroll)
				warn(
					'scroll_container: closed by container_end, not scroll_container_end',
				);
		} else if (el.type === 'container') {
			const end = structure.endOf.get(i);
			if (end !== undefined && (elements[end] as { scroll?: true }).scroll)
				diagnostics.push({
					level: 'warning',
					message:
						'container: closed by scroll_container_end, not container_end',
					start: range.start,
					end: range.end,
				});
		}
		if (el.type === 'tooltip' && el.mode === 'name' && el.name) {
			if (!nameCounts.has(el.name)) {
				diagnostics.push({
					level: 'warning',
					message: `tooltip: no element named "${el.name}"`,
					start: range.start,
					end: range.end,
				});
			}
		} else if (el.type === 'set_focus' && el.name) {
			let after = false;
			for (let j = i + 1; j < elements.length; j++) {
				if (elementName(elements[j]) === el.name) {
					after = true;
					break;
				}
			}
			if (!after) {
				diagnostics.push({
					level: 'warning',
					message: nameCounts.has(el.name)
						? `set_focus: must appear before "${el.name}"`
						: `set_focus: no element named "${el.name}"`,
					start: range.start,
					end: range.end,
				});
			}
		}
	}

	return diagnostics;
}

export function diagnosticSeverity(
	list: readonly Diagnostic[],
): DiagnosticSeverity {
	let hasWarning = false;
	for (const d of list) {
		if (d.level === 'error') return 'error';
		if (d.level === 'warning') hasWarning = true;
	}
	return hasWarning ? 'warning' : null;
}

export function diagnosticSummary(list: readonly Diagnostic[]): string {
	let errors = 0;
	let warnings = 0;
	for (const d of list) {
		if (d.level === 'error') errors++;
		else if (d.level === 'warning') warnings++;
	}
	const parts: string[] = [];
	if (errors > 0) parts.push(`${errors} ${errors === 1 ? 'error' : 'errors'}`);
	if (warnings > 0)
		parts.push(`${warnings} ${warnings === 1 ? 'warning' : 'warnings'}`);
	return parts.join(', ');
}
