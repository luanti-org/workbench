import { decodeVersioned } from '@workbench/storage/format';
import { describe, expect, it } from 'vitest';
import {
	DEFAULT_FORMSPEC,
	DEFAULT_PROJECT_FINGERPRINT,
	DEFAULT_WINDOW_SETTINGS,
	FORMSPEC_SESSION_FORMAT,
	formspecProjectFilename,
	formspecProjectNameFromFilename,
	parseFormspecProjectFile,
	parseWindowSettings,
	projectFingerprint,
	serializeFormspecProjectFile,
	windowNumber,
} from './project';

const parseSession = (data: unknown, v: number) =>
	decodeVersioned(FORMSPEC_SESSION_FORMAT, data, v);

describe('formspec project and session', () => {
	it('clamps and defaults invalid window settings', () => {
		expect(
			parseWindowSettings({
				width: 99999,
				height: 10,
				guiScaling: -2,
				density: 1.5,
				fullscreenColor: '#12AB34',
				fullscreenOpacity: 300.4,
				backdrop: '#invalid',
			}),
		).toEqual({
			width: 7680,
			height: 200,
			guiScaling: 0.5,
			density: 1.5,
			fullscreenColor: '#12ab34',
			fullscreenOpacity: 255,
			backdrop: DEFAULT_WINDOW_SETTINGS.backdrop,
		});

		expect(parseWindowSettings({ width: 1000.6 })).toEqual({
			...DEFAULT_WINDOW_SETTINGS,
			width: 1001,
		});
		expect(parseWindowSettings(null)).toEqual(DEFAULT_WINDOW_SETTINGS);
		expect(parseWindowSettings([1, 2])).toEqual(DEFAULT_WINDOW_SETTINGS);
	});

	it('clamps raw window input values', () => {
		expect(windowNumber('width', '99999')).toBe(7680);
		expect(windowNumber('guiScaling', '1.25')).toBe(1.25);
		expect(windowNumber('fullscreenOpacity', '12.7')).toBe(13);
		expect(windowNumber('height', '')).toBe(DEFAULT_WINDOW_SETTINGS.height);
		expect(windowNumber('density', 'abc')).toBe(
			DEFAULT_WINDOW_SETTINGS.density,
		);
	});

	it('round-trips a versioned formspec project file', () => {
		const json = serializeFormspecProjectFile(
			{
				source: 'formspec_version[6]\nsize[10,8]\nbutton[1,1;3,1;ok;OK]',
				window: { ...DEFAULT_WINDOW_SETTINGS, width: 1920, height: 1080 },
			},
			'Main Menu',
			'2026-01-02T03:04:05.000Z',
		);

		const result = parseFormspecProjectFile(json);
		expect(result).toEqual({
			ok: true,
			version: 1,
			name: 'Main Menu',
			savedAt: '2026-01-02T03:04:05.000Z',
			data: {
				source: 'formspec_version[6]\nsize[10,8]\nbutton[1,1;3,1;ok;OK]',
				window: { ...DEFAULT_WINDOW_SETTINGS, width: 1920, height: 1080 },
			},
		});
	});

	it('accepts minimal project files without window settings', () => {
		const json = serializeFormspecProjectFile({ source: DEFAULT_FORMSPEC });
		const result = parseFormspecProjectFile(json);
		expect(result.ok).toBe(true);
		if (result.ok) {
			expect(result.data).toEqual({ source: DEFAULT_FORMSPEC });
			expect('window' in result.data).toBe(false);
		}
	});

	it('rejects project files with a non-object window or missing source', () => {
		const file = (data: unknown) =>
			JSON.stringify({ app: 'luanti-workbench', tool: 'formspec', v: 1, data });
		expect(
			parseFormspecProjectFile(file({ source: 'x', window: 'big' })).ok,
		).toBe(false);
		expect(parseFormspecProjectFile(file({ window: {} })).ok).toBe(false);
	});

	it('parses session data with sensible defaults', () => {
		expect(parseSession({ source: 'size[4,4]' }, 1)).toEqual({
			source: 'size[4,4]',
			window: DEFAULT_WINDOW_SETTINGS,
			editMode: true,
			actualSize: false,
			openSections: [],
		});

		expect(
			parseSession(
				{
					source: 'size[4,4]',
					projectName: '  Shop  ',
					savedFingerprint: 'abc',
					editMode: 'yes',
					openSections: 'header',
				},
				1,
			),
		).toMatchObject({
			projectName: 'Shop',
			savedFingerprint: 'abc',
			editMode: true,
			openSections: [],
		});

		expect(
			parseSession(
				{ source: 'size[4,4]', openSections: ['header', 'listcolors'] },
				1,
			)?.openSections,
		).toEqual(['header', 'listcolors']);

		expect(parseSession({ source: 'size[4,4]' }, 2)).toBeNull();
		expect(parseSession({ source: 42 }, 1)).toBeNull();
	});

	it('fingerprints project content including window settings', () => {
		const base = { source: DEFAULT_FORMSPEC, window: DEFAULT_WINDOW_SETTINGS };
		expect(projectFingerprint(base)).toBe(DEFAULT_PROJECT_FINGERPRINT);
		expect(projectFingerprint({ ...base, source: 'size[1,1]' })).not.toBe(
			DEFAULT_PROJECT_FINGERPRINT,
		);
		expect(
			projectFingerprint({
				...base,
				window: { ...DEFAULT_WINDOW_SETTINGS, density: 2 },
			}),
		).not.toBe(DEFAULT_PROJECT_FINGERPRINT);
	});

	it('formats and extracts project filenames', () => {
		expect(formspecProjectFilename('Shop UI')).toBe('Shop-UI.formspec.json');
		expect(formspecProjectFilename('')).toBe('formspec.formspec.json');
		expect(formspecProjectNameFromFilename('Shop-UI.formspec.json')).toBe(
			'Shop-UI',
		);
	});
});
