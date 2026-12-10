import { describe, expect, it } from 'vitest';
import { type Diagnostic, parseFormspec } from './parse';
import {
	diagnosticSeverity,
	diagnosticSummary,
	validateFormspec,
} from './validate';

describe('validateFormspec', () => {
	it('returns no diagnostics for a valid formspec', () => {
		const parsed = parseFormspec(
			'formspec_version[6]size[8,6]button[0,0;2,1;ok;OK]tooltip[ok;Confirm]',
		);
		expect(validateFormspec(parsed)).toEqual([]);
	});

	it('warns on duplicate element names', () => {
		const src =
			'formspec_version[6]size[8,6]button[0,0;2,1;dup;A]button[3,0;2,1;dup;B]button[6,0;2,1;dup;C]';
		const parsed = parseFormspec(src);
		const diags = validateFormspec(parsed);
		expect(diags).toHaveLength(1);
		expect(diags[0].level).toBe('warning');
		expect(diags[0].message).toContain('"dup"');
		expect(diags[0].message).toContain('3 times');
		expect(src.slice(diags[0].start, diags[0].end)).toBe(
			'button[3,0;2,1;dup;B]',
		);
	});

	it('errors on empty button and name-tooltip names', () => {
		const parsed = parseFormspec(
			'formspec_version[6]size[8,6]button[0,0;2,1;;A]button_exit[3,0;2,1;;B]tooltip[;Tip]',
		);
		const diags = validateFormspec(parsed);
		expect(diags.map((d) => d.level)).toEqual(['error', 'error', 'error']);
		expect(diags.map((d) => d.message)).toEqual([
			'button: element name is empty',
			'button_exit: element name is empty',
			'tooltip: element name is empty',
		]);
	});

	it('warns on orphaned name tooltips and misplaced or missing set_focus targets', () => {
		const parsed = parseFormspec(
			'formspec_version[6]size[8,6]tooltip[before;OK]button[0,0;2,1;before;Btn]set_focus[before;true]set_focus[missing;true]tooltip[ghost;Missing]tooltip[0,0;2,1;Area]',
		);
		const diags = validateFormspec(parsed);
		expect(diags.map((d) => d.message)).toEqual([
			'set_focus: must appear before "before"',
			'set_focus: no element named "missing"',
			'tooltip: no element named "ghost"',
		]);
	});

	it('errors on empty pwdfield/textlist/checkbox/set_focus names but allows unnamed field and textarea', () => {
		const parsed = parseFormspec(
			'formspec_version[6]size[8,6]field[0,0;3,1;;Read label;]textarea[0,3;3,1;;Read;Text]pwdfield[0,1;3,1;;Pass]textlist[0,4;3,1;;A,B]checkbox[0,2;;Check]set_focus[]',
		);
		const diags = validateFormspec(parsed);
		expect(diags.map((d) => d.message)).toEqual([
			'pwdfield: element name is empty',
			'textlist: element name is empty',
			'checkbox: element name is empty',
			'set_focus: element name is empty',
		]);
	});

	it('warns on field flags without a field and listring[] without two lists', () => {
		const parsed = parseFormspec(
			'formspec_version[6]size[8,6]field_close_on_enter[f1;false]field_enter_after_edit[ghost;true]field_close_on_enter[;true]' +
				'listring[]list[current_player;main;0,0;1,1;]listring[]list[current_player;craft;0,2;1,1;]listring[]listring[a;b]field[0,0;3,1;f1;F;]' +
				'textarea[0,2;3,2;ta;;]field_close_on_enter[ta;false]field_enter_after_edit[ta;true]',
		);
		expect(validateFormspec(parsed).map((d) => d.message)).toEqual([
			'field_enter_after_edit: no field named "ghost"',
			'field_close_on_enter: field name is empty',
			'listring[] needs two list[] before it, found 0',
			'listring[] needs two list[] before it, found 1',
			'field_close_on_enter: "ta" is a textarea, where Enter adds a line',
		]);
	});

	it('warns when tooltip colours of listcolors[] come after plain tooltips', () => {
		const parsed = parseFormspec(
			'formspec_version[6]size[8,6]tooltip[1,1;1,1;a]tooltip[2,1;1,1;b;#000;#fff]tooltip[3,1;1,1;c]' +
				'listcolors[#111;#222]listcolors[#111;#222;;#333;#444]tooltip[4,1;1,1;d]',
		);
		expect(validateFormspec(parsed).map((d) => d.message)).toEqual([
			'listcolors: 2 tooltip[] above it keep the default tooltip colours; move it before them',
		]);
	});

	it('warns when a nameless textarea has neither label nor default text', () => {
		const parsed = parseFormspec(
			'formspec_version[6]size[8,6]textarea[0,0;3,1;;;]textarea[0,1;3,1;;Label;]textarea[0,2;3,1;;;Default]',
		);
		const diags = validateFormspec(parsed);
		expect(diags.map((d) => ({ level: d.level, message: d.message }))).toEqual([
			{
				level: 'warning',
				message:
					'textarea: empty name with no label or default renders nothing',
			},
		]);
	});
});

describe('container validation', () => {
	it('warns about a stray container_end and an unclosed container', () => {
		const messages = (src: string) =>
			validateFormspec(parseFormspec(src)).map((d) => d.message);
		expect(messages('container[0,0]container_end[]')).toEqual([]);
		expect(messages('container_end[]')).toEqual([
			'container_end: no matching container',
		]);
		expect(messages('container[0,0]label[0,0;x]')).toEqual([
			'container: no matching container_end',
		]);
	});
});

describe('scroll_container validation', () => {
	const messages = (src: string) =>
		validateFormspec(parseFormspec(src)).map((d) => d.message);
	const bar = 'scrollbar[7,0;0.3,5;vertical;sb;0]';

	it('accepts a matching scrollbar and end', () => {
		expect(
			messages(
				`${bar}scroll_container[0,0;5,5;sb;vertical]scroll_container_end[]`,
			),
		).toEqual([]);
	});

	it('warns about a missing scrollbar and a bad orientation', () => {
		expect(
			messages('scroll_container[0,0;5,5;sb;diagonal]scroll_container_end[]'),
		).toEqual([
			'scroll_container: orientation "diagonal" is not vertical or horizontal',
			'scroll_container: no scrollbar named "sb"',
		]);
	});

	it('warns about mismatched ends', () => {
		expect(
			messages(`${bar}scroll_container[0,0;5,5;sb;vertical]container_end[]`),
		).toEqual([
			'scroll_container: closed by container_end, not scroll_container_end',
		]);
		expect(messages('container[0,0]scroll_container_end[]')).toEqual([
			'container: closed by scroll_container_end, not container_end',
		]);
	});

	it('validates scrollbar name, orientation, and scrollbaroptions resets', () => {
		expect(messages('scrollbar[0,0;0.5,3;diagonal;;0]')).toEqual([
			'scrollbar: element name is empty',
			'scrollbar: orientation "diagonal" is not vertical or horizontal (treated as horizontal)',
		]);
		expect(
			messages('scrollbaroptions[smallstep=-1;largestep=-5;thumbsize=0]'),
		).toEqual([
			'scrollbaroptions: negative smallstep resets to 10',
			'scrollbaroptions: negative largestep resets to 100',
			'scrollbaroptions: non-positive thumbsize resets to 1',
		]);
	});

	it('validates tabheader name and current_tab bounds', () => {
		expect(messages('tabheader[0,0;;One,Two;5]')).toEqual([
			'tabheader: element name is empty',
			'tabheader: current_tab 5 is outside 1..2',
		]);
	});

	it('validates dropdown name and selected_idx bounds', () => {
		expect(messages('dropdown[0,0;3;;One,Two;5]')).toEqual([
			'dropdown: element name is empty',
			'dropdown: selected_idx 5 is outside 0..2',
		]);
		expect(messages('dropdown[0,0;3;dd;One,Two;0]')).toEqual([]);
	});
});

describe('diagnosticSeverity and diagnosticSummary', () => {
	const d = (level: Diagnostic['level']): Diagnostic => ({
		level,
		message: level,
		start: 0,
		end: 0,
	});

	it('ignores info and prioritizes error over warning', () => {
		expect(diagnosticSeverity([])).toBeNull();
		expect(diagnosticSeverity([d('info')])).toBeNull();
		expect(diagnosticSeverity([d('info'), d('warning')])).toBe('warning');
		expect(diagnosticSeverity([d('warning'), d('error')])).toBe('error');
	});

	it('formats counts for errors and warnings', () => {
		expect(diagnosticSummary([d('info')])).toBe('');
		expect(diagnosticSummary([d('warning')])).toBe('1 warning');
		expect(diagnosticSummary([d('error'), d('warning'), d('warning')])).toBe(
			'1 error, 2 warnings',
		);
		expect(diagnosticSummary([d('error'), d('error')])).toBe('2 errors');
	});

	it('validates image_button names, animated_image params, middle version, and texture modifiers', () => {
		const src = [
			'formspec_version[5]',
			'size[8,6]',
			'image_button[1,1;2,1;a.png;;Empty name]',
			'image[1,2;2,2;a.png^[brighten;8]',
			'animated_image[1,4;1,1;anim;strip.png;0;-10;3]',
		].join('\n');
		const diags = validateFormspec(parseFormspec(src));
		const msgs = diags.map((x) => `${x.level}:${x.message}`);
		expect(msgs).toContain('error:image_button: element name is empty');
		expect(msgs).toContain(
			'warning:image: 9-slice middle requires formspec_version 6 or later',
		);
		expect(msgs).toContain(
			'info:image: texture modifiers (^...) are not rendered in the preview yet',
		);
		expect(msgs).toContain(
			'warning:animated_image: frame count must be at least 1 (clamped to 1)',
		);
		expect(msgs).toContain(
			'warning:animated_image: frame duration is negative',
		);
		expect(msgs).toContain(
			'warning:animated_image: frame start 3 is outside 1..1',
		);
	});
});
