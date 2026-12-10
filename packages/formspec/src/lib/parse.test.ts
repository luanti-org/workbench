import { describe, expect, it } from 'vitest';
import { parseFormspec } from './parse';
import { serializeFormspec } from './serialize';

describe('parseFormspec header', () => {
	it('reads version and header elements in engine order', () => {
		const { formspec, diagnostics } = parseFormspec(
			'formspec_version[6]size[8,6,true]position[0.25,0.75]anchor[0,1]padding[0.1,0.2]no_prepend[]',
		);
		expect(formspec.header).toEqual({
			version: 6,
			size: { w: 8, h: 6, fixed: true },
			position: { x: 0.25, y: 0.75 },
			anchor: { x: 0, y: 1 },
			padding: { x: 0.1, y: 0.2 },
			noPrepend: true,
		});
		expect(formspec.elements).toEqual([]);
		expect(diagnostics).toEqual([]);
	});

	it('only accepts formspec_version first and with an untrimmed number', () => {
		expect(parseFormspec('formspec_version[3]').formspec.header.version).toBe(
			3,
		);
		expect(parseFormspec('formspec_version[ 3]').formspec.header.version).toBe(
			1,
		);
		const late = parseFormspec('size[1,1]formspec_version[3]');
		expect(late.formspec.header.version).toBe(1);
		expect(
			late.diagnostics.some((d) => d.message.includes('first element')),
		).toBe(true);
	});

	it('ignores header elements out of order', () => {
		const { formspec, diagnostics } = parseFormspec(
			'formspec_version[2]position[0,0]size[4,4]',
		);
		expect(formspec.header.position).toEqual({ x: 0, y: 0 });
		expect(formspec.header.size).toBeUndefined();
		expect(formspec.elements).toEqual([
			{ type: 'raw', name: 'size', body: '4,4' },
		]);
		expect(diagnostics[0].message).toContain('header elements must come first');
	});

	it('accepts whitespace between elements and clamps negative sizes', () => {
		const { formspec } = parseFormspec('formspec_version[2]\n  size[-1, 3]\n');
		expect(formspec.header.size).toEqual({ w: 0, h: 3, fixed: false });
	});

	it('warns about formspec_version below 2', () => {
		const { diagnostics } = parseFormspec('size[4,4]');
		expect(diagnostics.map((d) => d.message)).toContain(
			'formspec_version 2 or later is expected; the preview uses real coordinates',
		);
	});
});

describe('parseFormspec elements', () => {
	it('parses buttons with unescaped labels', () => {
		const { formspec, ranges } = parseFormspec(
			'formspec_version[2]size[4,4]button[0.5,1;2,0.8;ok;A\\;B\\]]',
		);
		expect(formspec.elements).toEqual([
			{ type: 'button', x: 0.5, y: 1, w: 2, h: 0.8, name: 'ok', label: 'A;B]' },
		]);
		const src = 'formspec_version[2]size[4,4]button[0.5,1;2,0.8;ok;A\\;B\\]]';
		expect(src.slice(ranges[0].start, ranges[0].end)).toBe(
			'button[0.5,1;2,0.8;ok;A\\;B\\]]',
		);
	});

	it('skips buttons with the wrong argument count but keeps them raw', () => {
		const { formspec, diagnostics } = parseFormspec(
			'formspec_version[2]size[4,4]button[1,1;2,1;ok]',
		);
		expect(formspec.elements).toEqual([
			{ type: 'raw', name: 'button', body: '1,1;2,1;ok' },
		]);
		expect(diagnostics[0].level).toBe('error');
	});

	it('allows extra arguments for formspec versions newer than the engine', () => {
		const { formspec } = parseFormspec(
			'formspec_version[99]size[4,4]button[1,1;2,1;ok;Ok;extra]',
		);
		expect(formspec.elements[0].type).toBe('button');
	});

	it('parses bgcolor and rejects the third argument before version 3', () => {
		expect(
			parseFormspec('formspec_version[3]size[1,1]bgcolor[#000;both;#fff]')
				.formspec.elements,
		).toEqual([
			{ type: 'bgcolor', color: '#000', fullscreen: 'both', fbgcolor: '#fff' },
		]);
		const v2 = parseFormspec(
			'formspec_version[2]size[1,1]bgcolor[#000;both;#fff]',
		);
		expect(v2.formspec.elements[0].type).toBe('raw');
		expect(v2.diagnostics[0].level).toBe('error');
	});

	it('parses button_url and button_url_exit', () => {
		const { formspec, diagnostics } = parseFormspec(
			'formspec_version[6]size[8,6]button_url[1,1;3,0.8;docs;Docs;https://luanti.org]button_url_exit[1,2;3,0.8;site;Site;https://example.com]',
		);
		expect(diagnostics).toEqual([]);
		expect(formspec.elements).toEqual([
			{
				type: 'button_url',
				x: 1,
				y: 1,
				w: 3,
				h: 0.8,
				name: 'docs',
				label: 'Docs',
				url: 'https://luanti.org',
			},
			{
				type: 'button_url_exit',
				x: 1,
				y: 2,
				w: 3,
				h: 0.8,
				name: 'site',
				label: 'Site',
				url: 'https://example.com',
			},
		]);
		const missingUrl = parseFormspec(
			'formspec_version[6]size[8,6]button_url[1,1;3,0.8;docs;Docs]',
		);
		expect(missingUrl.formspec.elements[0].type).toBe('raw');
		expect(missingUrl.diagnostics[0].level).toBe('error');
	});

	it('parses name and area tooltips with optional colors and rejects invalid forms', () => {
		const ok = parseFormspec(
			'formspec_version[6]size[8,6]tooltip[b1;Hello\\;world]tooltip[0.5,2;4,2;Area;#304050;#ffd27f]',
		);
		expect(ok.diagnostics).toEqual([]);
		expect(ok.formspec.elements).toEqual([
			{ type: 'tooltip', mode: 'name', name: 'b1', text: 'Hello;world' },
			{
				type: 'tooltip',
				mode: 'area',
				x: 0.5,
				y: 2,
				w: 4,
				h: 2,
				text: 'Area',
				bgcolor: '#304050',
				fontcolor: '#ffd27f',
			},
		]);

		const badCount = parseFormspec(
			'formspec_version[6]size[8,6]tooltip[b1;Only one color;#fff]',
		);
		expect(badCount.formspec.elements[0].type).toBe('raw');
		expect(badCount.diagnostics[0].level).toBe('error');

		const badColor = parseFormspec(
			'formspec_version[6]size[8,6]tooltip[b1;Bad;notacolor;#fff]',
		);
		expect(badColor.formspec.elements[0].type).toBe('raw');
		expect(badColor.diagnostics[0].level).toBe('error');
	});

	it('parses vertlabel and box', () => {
		const { formspec, diagnostics } = parseFormspec(
			'formspec_version[6]size[8,6]vertlabel[2,1;Up\\;Down]box[0.5,1;3,2;#ff8800]',
		);
		expect(diagnostics).toEqual([]);
		expect(formspec.elements).toEqual([
			{ type: 'vertlabel', x: 2, y: 1, text: 'Up;Down' },
			{ type: 'box', x: 0.5, y: 1, w: 3, h: 2, color: '#ff8800' },
		]);
	});

	it('parses allow_close, field flags and listring, and round-trips them', () => {
		const src =
			'formspec_version[6]size[8,6]allow_close[false]field_close_on_enter[f1;false]field_enter_after_edit[f1;yes]listring[]listring[current_player;main]';
		const { formspec, diagnostics } = parseFormspec(src);
		expect(diagnostics).toEqual([]);
		expect(formspec.elements).toEqual([
			{ type: 'allow_close', value: 'false' },
			{ type: 'field_close_on_enter', name: 'f1', value: 'false' },
			{ type: 'field_enter_after_edit', name: 'f1', value: 'yes' },
			{ type: 'listring' },
			{ type: 'listring', location: 'current_player', list: 'main' },
		]);
		expect(serializeFormspec(formspec).replace(/\n/g, '')).toBe(src);
	});

	it('parses list[] with and without a start index, and round-trips it', () => {
		const src =
			'formspec_version[6]size[8,6]list[current_player;main;0.5,1;8,4]list[nodemeta:1,2,3;src;1,6;2,1;3]';
		const { formspec, diagnostics } = parseFormspec(src);
		expect(diagnostics).toEqual([]);
		expect(formspec.elements).toEqual([
			{
				type: 'list',
				location: 'current_player',
				list: 'main',
				x: 0.5,
				y: 1,
				w: 8,
				h: 4,
			},
			{
				type: 'list',
				location: 'nodemeta:1,2,3',
				list: 'src',
				x: 1,
				y: 6,
				w: 2,
				h: 1,
				start: 3,
			},
		]);
		expect(serializeFormspec(formspec).replace(/\n/g, '')).toBe(src);
	});

	it('reads list[] slot counts as integers and skips invalid ones', () => {
		const { formspec, diagnostics } = parseFormspec(
			'formspec_version[6]size[8,6]list[a;b;0,0;2.7,1;]list[a;b;0,0;0,1]list[a;b;0,0;1,1;-1]list[a;b;0,0]',
		);
		expect(formspec.elements[0]).toMatchObject({ type: 'list', w: 2, h: 1 });
		expect(formspec.elements[0]).not.toHaveProperty('start');
		expect(formspec.elements.slice(1).map((e) => e.type)).toEqual([
			'raw',
			'raw',
			'raw',
		]);
		expect(diagnostics.map((d) => d.level)).toEqual([
			'error',
			'error',
			'error',
		]);
	});

	it('parses listcolors[] with 2, 3 and 5 arguments, and round-trips it', () => {
		const src =
			'formspec_version[6]size[8,6]listcolors[#111;#222]listcolors[#111;#222;#333]listcolors[#111;#222;#0000;#444;#555]';
		const { formspec, diagnostics } = parseFormspec(src);
		expect(diagnostics).toEqual([]);
		expect(formspec.elements).toEqual([
			{ type: 'listcolors', slotBg: '#111', slotBgHover: '#222' },
			{
				type: 'listcolors',
				slotBg: '#111',
				slotBgHover: '#222',
				slotBorder: '#333',
			},
			{
				type: 'listcolors',
				slotBg: '#111',
				slotBgHover: '#222',
				slotBorder: '#0000',
				tooltipBg: '#444',
				tooltipText: '#555',
			},
		]);
		expect(serializeFormspec(formspec).replace(/\n/g, '')).toBe(src);
	});

	it('skips listcolors[] with 4 arguments and warns on invalid colours', () => {
		const { formspec, diagnostics } = parseFormspec(
			'formspec_version[6]size[8,6]listcolors[#111;#222;#333;#444]listcolors[nope;#222;]',
		);
		expect(formspec.elements.map((e) => e.type)).toEqual(['raw', 'listcolors']);
		expect(diagnostics.map((d) => [d.level, d.message])).toEqual([
			[
				'error',
				"listcolors: expected 2, 3 or 5 arguments separated by ';', got 4; skipped",
			],
			[
				'warning',
				'listcolors: invalid slot colour "nope"; the previous one is kept',
			],
			[
				'warning',
				'listcolors: invalid slot border colour ""; the previous one is kept',
			],
		]);
	});

	it('skips listring and field flags with the wrong argument count', () => {
		const { formspec, diagnostics } = parseFormspec(
			'formspec_version[6]size[8,6]listring[current_player]field_close_on_enter[f1]',
		);
		expect(formspec.elements.map((e) => e.type)).toEqual(['raw', 'raw']);
		expect(diagnostics.map((d) => d.level)).toEqual(['error', 'error']);
	});

	it('parses field, pwdfield, and set_focus, and warns on unpositioned field', () => {
		const { formspec, diagnostics } = parseFormspec(
			'formspec_version[6]size[8,6]set_focus[f2;true]field[0.5,1;4,0.8;f1;Label\\;1;Default\\]]pwdfield[0.5,2.5;4,0.8;f2;Secret]',
		);
		expect(diagnostics).toEqual([]);
		expect(formspec.elements).toEqual([
			{ type: 'set_focus', name: 'f2', force: 'true' },
			{
				type: 'field',
				x: 0.5,
				y: 1,
				w: 4,
				h: 0.8,
				name: 'f1',
				label: 'Label;1',
				default: 'Default]',
			},
			{
				type: 'pwdfield',
				x: 0.5,
				y: 2.5,
				w: 4,
				h: 0.8,
				name: 'f2',
				label: 'Secret',
			},
		]);

		const unpos = parseFormspec('formspec_version[6]size[8,6]field[f;Lbl;Def]');
		expect(unpos.formspec.elements[0].type).toBe('raw');
		expect(unpos.diagnostics[0].level).toBe('warning');
	});

	it('parses textarea like field, and warns on its unpositioned form', () => {
		const { formspec, diagnostics } = parseFormspec(
			'formspec_version[6]size[8,6]textarea[0.5,1;4,2;notes;Notes;Line\\;1]textarea[0.5,4;4,1;;Read only;Text]',
		);
		expect(diagnostics).toEqual([]);
		expect(formspec.elements).toEqual([
			{
				type: 'textarea',
				x: 0.5,
				y: 1,
				w: 4,
				h: 2,
				name: 'notes',
				label: 'Notes',
				default: 'Line;1',
			},
			{
				type: 'textarea',
				x: 0.5,
				y: 4,
				w: 4,
				h: 1,
				name: '',
				label: 'Read only',
				default: 'Text',
			},
		]);

		const unpos = parseFormspec(
			'formspec_version[6]size[8,6]textarea[n;Lbl;Def]',
		);
		expect(unpos.formspec.elements[0].type).toBe('raw');
		expect(unpos.diagnostics[0].message).toContain('textarea');
	});

	it('parses textlist items, selection and transparency', () => {
		const { formspec, diagnostics } = parseFormspec(
			'formspec_version[6]size[8,6]textlist[0.5,1;4,2;a;One,Two\\, too,,##Four;2;true]textlist[0.5,4;4,1;b;Solo]textlist[0.5,5;4,1;c;;;false]textlist[5,1;2,1;d;X;]',
		);
		expect(diagnostics).toEqual([]);
		expect(formspec.elements).toEqual([
			{
				type: 'textlist',
				x: 0.5,
				y: 1,
				w: 4,
				h: 2,
				name: 'a',
				items: ['One', 'Two, too', '', '##Four'],
				selected: 2,
				transparent: true,
			},
			{
				type: 'textlist',
				x: 0.5,
				y: 4,
				w: 4,
				h: 1,
				name: 'b',
				items: ['Solo'],
			},
			{
				type: 'textlist',
				x: 0.5,
				y: 5,
				w: 4,
				h: 1,
				name: 'c',
				items: [],
				transparent: false,
			},
			{ type: 'textlist', x: 5, y: 1, w: 2, h: 1, name: 'd', items: ['X'] },
		]);
	});

	it('notes that textlist color prefixes are not shown yet', () => {
		const { diagnostics } = parseFormspec(
			'formspec_version[6]size[8,6]textlist[0,0;3,2;a;#ff8800Orange,Plain,#nothex,##Escaped]',
		);
		expect(diagnostics.map((d) => [d.level, d.message])).toEqual([
			[
				'info',
				'textlist: #RRGGBB item colors are not shown in the preview yet',
			],
		]);
	});

	it('parses 3-arg and 4-arg checkboxes', () => {
		const { formspec, diagnostics } = parseFormspec(
			'formspec_version[6]size[8,6]checkbox[0.5,1;c1;Plain]checkbox[0.5,2;c2;On;true]checkbox[0.5,3;c3;Off;false]',
		);
		expect(diagnostics).toEqual([]);
		expect(formspec.elements).toEqual([
			{ type: 'checkbox', x: 0.5, y: 1, name: 'c1', label: 'Plain' },
			{
				type: 'checkbox',
				x: 0.5,
				y: 2,
				name: 'c2',
				label: 'On',
				selected: true,
			},
			{
				type: 'checkbox',
				x: 0.5,
				y: 3,
				name: 'c3',
				label: 'Off',
				selected: false,
			},
		]);
	});

	it('reports unknown and not yet supported elements', () => {
		const { diagnostics } = parseFormspec(
			'formspec_version[2]size[1,1]table[1,1;1,1;t;a]frobnicate[]',
		);
		expect(diagnostics.map((d) => d.level)).toEqual(['info', 'warning']);
	});
});

describe('serializeFormspec', () => {
	const canonical = [
		'formspec_version[6]',
		'size[10.5,8]',
		'position[0.5,0.25]',
		'no_prepend[]',
		'bgcolor[#0008;true]',
		'button[0.25,0.5;3,0.8;go;Go \\[now\\]\\; ok]',
		'button_exit[4,0.5;3,0.8;quit;Quit]',
		'button_url[0.25,1.5;3,0.8;docs;Docs;https://luanti.org]',
		'tooltip[go;Click to go]',
		'tooltip[1,1;2,1;Zone;#304050;#ffd27f]',
		'vertlabel[5,1;Hi]',
		'box[1,2;1,1;#f00]',
		'set_focus[f1;true]',
		'field[0.5,3;3,0.8;f1;Name;Alice]',
		'pwdfield[4,3;3,0.8;pw;Pass]',
		'textarea[0.5,3.5;3,2;area;Notes;Some text]',
		'textlist[4,3.5;3,2;tl;One,Two\\, too,##Three;2;true]',
		'textlist[4,6;3,1;tl2;Solo;1]',
		'checkbox[0.5,4.2;cb1;Check]',
		'checkbox[4,4.2;cb2;Checked;true]',
		'table[0,0;1,1;t;a]',
	].join('\n');

	it('round-trips a canonical string', () => {
		expect(serializeFormspec(parseFormspec(canonical).formspec)).toBe(
			canonical,
		);
	});

	it('normalizes numbers and element layout', () => {
		const out = serializeFormspec(
			parseFormspec('formspec_version[2]size[4.50,3]button[ 1.0 ,2;1,1;a;b]')
				.formspec,
		);
		expect(out).toBe('formspec_version[2]\nsize[4.5,3]\nbutton[1,2;1,1;a;b]');
	});
});

describe('container elements', () => {
	it('parses and serializes container and container_end', () => {
		const src =
			'formspec_version[6]size[8,6]container[1.5,-2]label[0,0;a]container_end[]';
		const { formspec, diagnostics } = parseFormspec(src);
		expect(diagnostics).toEqual([]);
		expect(formspec.elements.map((e) => e.type)).toEqual([
			'container',
			'label',
			'container_end',
		]);
		expect(formspec.elements[0]).toEqual({ type: 'container', x: 1.5, y: -2 });
		expect(serializeFormspec(formspec).split('\n').slice(2)).toEqual([
			'container[1.5,-2]',
			'label[0,0;a]',
			'container_end[]',
		]);
	});

	it('parses a scroll_container as a container with scroll and round-trips it', () => {
		const srcs = [
			'scroll_container[1,2;3,4;sb;vertical]',
			'scroll_container[1,2;3,4;sb;horizontal;0.5]',
			'scroll_container[1,2;3,4;sb;vertical;;0.25]',
		];
		for (const s of srcs) {
			const src = `formspec_version[6]size[8,6]${s}label[0,0;a]scroll_container_end[]`;
			const { formspec, diagnostics } = parseFormspec(src);
			expect(diagnostics).toEqual([]);
			expect(formspec.elements[0].type).toBe('container');
			expect(formspec.elements[2]).toEqual({
				type: 'container_end',
				scroll: true,
			});
			expect(serializeFormspec(formspec).split('\n').slice(2)).toEqual([
				s,
				'label[0,0;a]',
				'scroll_container_end[]',
			]);
		}
		const first = parseFormspec(`formspec_version[6]${srcs[0]}`).formspec
			.elements[0];
		expect(first).toEqual({
			type: 'container',
			x: 1,
			y: 2,
			scroll: { w: 3, h: 4, scrollbar: 'sb', orientation: 'vertical' },
		});
	});

	it('keeps a container with a missing Y raw and reports it', () => {
		const { formspec, diagnostics } = parseFormspec(
			'formspec_version[6]container[1]',
		);
		expect(formspec.elements[0]).toEqual({
			type: 'raw',
			name: 'container',
			body: '1',
		});
		expect(diagnostics.map((d) => d.message).join()).toContain(
			'container: expected X,Y',
		);
	});

	it('parses scrollbar and scrollbaroptions and round-trips them', () => {
		const src = [
			'formspec_version[6]',
			'size[8,6]',
			'scrollbaroptions[min=10;max=200;smallstep=5;largestep=25;thumbsize=15;arrows=hide]',
			'scrollbar[7,1;0.5,4;vertical;sb;42]',
		].join('\n');
		const { formspec, diagnostics } = parseFormspec(src);
		expect(diagnostics).toEqual([]);
		expect(formspec.elements[0]).toEqual({
			type: 'scrollbaroptions',
			min: 10,
			max: 200,
			smallstep: 5,
			largestep: 25,
			thumbsize: 15,
			arrows: 'hide',
		});
		expect(formspec.elements[1]).toEqual({
			type: 'scrollbar',
			x: 7,
			y: 1,
			w: 0.5,
			h: 4,
			orientation: 'vertical',
			name: 'sb',
			value: 42,
		});
		expect(serializeFormspec(formspec)).toBe(src);
	});

	it('warns on unknown or malformed scrollbaroptions entries', () => {
		const { formspec, diagnostics } = parseFormspec(
			'formspec_version[6]scrollbaroptions[min=5;bogus;foo=1;arrows=weird]',
		);
		expect(formspec.elements[0]).toEqual({
			type: 'scrollbaroptions',
			min: 5,
			arrows: 'default',
		});
		expect(diagnostics.map((d) => d.message)).toEqual([
			'scrollbaroptions: invalid option syntax "bogus"',
			'scrollbaroptions: unknown option "foo"',
			'scrollbaroptions: unknown arrows value "weird", using default',
		]);
	});
});

describe('tabheader', () => {
	it('parses and round-trips 4-arg, 6-arg, 7-arg (H), and 7-arg (W,H) forms', () => {
		const cases = [
			'tabheader[0,0;t1;One,Two\\, too;1]',
			'tabheader[0,0;t2;One,Two;2;false;true]',
			'tabheader[0.5,3;0.8;t3;Alpha,Beta;1;true;false]',
			'tabheader[0.5,5;7,0.7;t4;One,Two,Three;2;false;true]',
		];
		for (const line of cases) {
			const src = `formspec_version[6]\nsize[10,6]\n${line}`;
			const { formspec, diagnostics } = parseFormspec(src);
			expect(diagnostics).toEqual([]);
			expect(serializeFormspec(formspec)).toBe(src);
		}
		const r4 = parseFormspec(`formspec_version[6]${cases[0]}`).formspec
			.elements[0];
		expect(r4).toEqual({
			type: 'tabheader',
			x: 0,
			y: 0,
			name: 't1',
			captions: ['One', 'Two, too'],
			currentTab: 1,
		});
		const r7h = parseFormspec(`formspec_version[6]${cases[2]}`).formspec
			.elements[0];
		expect(r7h).toEqual({
			type: 'tabheader',
			x: 0.5,
			y: 3,
			h: 0.8,
			name: 't3',
			captions: ['Alpha', 'Beta'],
			currentTab: 1,
			transparent: true,
			drawBorder: false,
		});
	});

	it('rejects 5-argument tabheader as invalid', () => {
		const { formspec, diagnostics } = parseFormspec(
			'formspec_version[6]tabheader[0,0;t;One,Two;1;true]',
		);
		expect(formspec.elements[0].type).toBe('raw');
		expect(diagnostics[0]?.level).toBe('error');
	});
});

describe('dropdown', () => {
	it('parses and round-trips W, W,H, empty selection, and index_event forms', () => {
		const cases = [
			'dropdown[1,1;3;d1;One,Two\\, too;2]',
			'dropdown[1,2;3,0.8;d2;Alpha,Beta;1;true]',
			'dropdown[1,3;4;d3;A,B;0;false]',
			'dropdown[1,4;4;d4;A,B;]',
		];
		for (const line of cases) {
			const src = `formspec_version[6]\nsize[10,6]\n${line}`;
			const { formspec, diagnostics } = parseFormspec(src);
			expect(diagnostics).toEqual([]);
			expect(serializeFormspec(formspec)).toBe(src);
		}
		const r1 = parseFormspec(`formspec_version[6]${cases[0]}`).formspec
			.elements[0];
		expect(r1).toEqual({
			type: 'dropdown',
			x: 1,
			y: 1,
			w: 3,
			name: 'd1',
			items: ['One', 'Two, too'],
			selected: 2,
		});
		const r2 = parseFormspec(`formspec_version[6]${cases[1]}`).formspec
			.elements[0];
		expect(r2).toEqual({
			type: 'dropdown',
			x: 1,
			y: 2,
			w: 3,
			h: 0.8,
			name: 'd2',
			items: ['Alpha', 'Beta'],
			selected: 1,
			indexEvent: true,
		});
		const r4 = parseFormspec(`formspec_version[6]${cases[3]}`).formspec
			.elements[0];
		expect(r4).toEqual({
			type: 'dropdown',
			x: 1,
			y: 4,
			w: 4,
			name: 'd4',
			items: ['A', 'B'],
		});
	});

	it('rejects invalid dropdown argument counts and sizes', () => {
		const r1 = parseFormspec('formspec_version[6]dropdown[0,0;3;d;A,B]');
		expect(r1.formspec.elements[0].type).toBe('raw');
		expect(r1.diagnostics[0]?.level).toBe('error');

		const r2 = parseFormspec('formspec_version[6]dropdown[0,0;1,2,3;d;A,B;1]');
		expect(r2.formspec.elements[0].type).toBe('raw');
		expect(r2.diagnostics[0]?.level).toBe('error');
	});
});

describe('image elements', () => {
	it('parses and round-trips image[], animated_image[], background[], background9[], image_button[], and image_button_exit[]', () => {
		const cases = [
			'image[0.5,0.5;test.png]',
			'image[0.5,0.5;2,2;node.png]',
			'image[4.5,0.5;4,2;panel.png;16,0,-16,-16]',
			'animated_image[0.5,3;1,1;anim;frames.png;4;250]',
			'animated_image[0.5,3;1,1;anim;frames.png;4;250;2]',
			'animated_image[0.5,3;1,1;anim;frames.png;4;250;2;4,6]',
			'background[0,0;12,8;bg.png]',
			'background[0,0;12,8;bg.png;true]',
			'background9[0,0;12,8;bg9.png;true;4,6]',
			'image_button[5,3;3,1;btn.png;ib1;Image button]',
			'image_button[8.5,3;3,1;btn.png;ib2;No border;false;false]',
			'image_button[8.5,3;3,1;btn.png;ib3;Pressed;true;false;btn_p.png]',
			'image_button_exit[1,1;2,1;exit.png;ex;Quit]',
		];
		for (const line of cases) {
			const src = `formspec_version[6]\nsize[12,8]\n${line}`;
			const { formspec, diagnostics } = parseFormspec(src);
			expect(diagnostics).toEqual([]);
			expect(serializeFormspec(formspec)).toBe(src);
		}
	});

	it('rejects 6-argument image_button and warns on invalid middle rects', () => {
		const r6 = parseFormspec(
			'formspec_version[6]size[8,6]image_button[1,1;2,1;a.png;b;B;true]',
		);
		expect(r6.formspec.elements[0].type).toBe('raw');
		expect(r6.diagnostics[0]?.level).toBe('error');

		const rMid = parseFormspec(
			'formspec_version[6]size[8,6]background9[0,0;8,6;bg.png;true;1,2,3]',
		);
		expect(rMid.formspec.elements[0].type).toBe('background9');
		expect(rMid.diagnostics[0]?.level).toBe('warning');
	});

	it('treats empty drawborder as true and empty noclip as false on image_button', () => {
		const { formspec } = parseFormspec(
			'formspec_version[6]size[8,6]image_button[1,1;2,1;a.png;b;B;;]',
		);
		expect(formspec.elements[0]).toEqual({
			type: 'image_button',
			x: 1,
			y: 1,
			w: 2,
			h: 1,
			texture: 'a.png',
			name: 'b',
			label: 'B',
			noclip: false,
			drawBorder: true,
		});
	});
});
