import { describe, expect, it } from 'vitest';
import * as z from 'zod/mini';
import {
	PROJECT_FILE_APP,
	parseProjectFile,
	projectNameFromFilename,
	sanitizeFilename,
	serializeProjectFile,
} from './project-file';

describe('project-file', () => {
	const demoFormat = { version: 1, schema: z.object({ source: z.string() }) };

	it('round-trips a versioned project file', () => {
		const json = serializeProjectFile({
			tool: 'formspec',
			version: 1,
			name: 'Inventory UI',
			savedAt: '2026-01-01T00:00:00.000Z',
			data: { source: 'size[8,6]' },
		});

		const parsed = parseProjectFile(json, {
			tool: 'formspec',
			format: demoFormat,
		});
		expect(parsed).toEqual({
			ok: true,
			version: 1,
			name: 'Inventory UI',
			savedAt: '2026-01-01T00:00:00.000Z',
			data: { source: 'size[8,6]' },
		});
	});

	it('rejects malformed or wrong-tool files with clear errors', () => {
		expect(
			parseProjectFile('{bad', { tool: 'formspec', format: demoFormat }),
		).toEqual({ ok: false, error: 'Not a valid JSON file.' });

		expect(
			parseProjectFile(
				JSON.stringify({ app: 'other', tool: 'formspec', v: 1 }),
				{
					tool: 'formspec',
					format: demoFormat,
				},
			),
		).toEqual({ ok: false, error: 'Not a Luanti Workbench project file.' });

		expect(
			parseProjectFile(
				JSON.stringify({
					app: PROJECT_FILE_APP,
					tool: 'l-system',
					v: 1,
					data: {},
				}),
				{ tool: 'formspec', format: demoFormat },
			),
		).toEqual({
			ok: false,
			error: 'This project file is for "l-system", not "formspec".',
		});

		expect(
			parseProjectFile(
				JSON.stringify({
					app: PROJECT_FILE_APP,
					tool: 'formspec',
					v: 99,
					data: { source: 'x' },
				}),
				{ tool: 'formspec', format: demoFormat },
			),
		).toEqual({
			ok: false,
			error:
				'This project file needs a newer version of the editor (file version 99).',
		});

		expect(
			parseProjectFile(
				JSON.stringify({
					app: PROJECT_FILE_APP,
					tool: 'formspec',
					v: 1,
					data: { source: 42 },
				}),
				{ tool: 'formspec', format: demoFormat },
			),
		).toEqual({
			ok: false,
			error: 'Unsupported or invalid "formspec" project data (version 1).',
		});
	});

	it('sanitizes download filenames and extracts project names', () => {
		expect(sanitizeFilename('My Form: v1', 'formspec', '.formspec.json')).toBe(
			'My-Form-v1.formspec.json',
		);
		expect(
			sanitizeFilename('chest.formspec.json', 'formspec', '.formspec.json'),
		).toBe('chest.formspec.json');
		expect(
			sanitizeFilename('a\tb\x00c\x7f', 'formspec', '.formspec.json'),
		).toBe('a-b-c.formspec.json');
		expect(sanitizeFilename('   ', 'formspec', '.formspec.json')).toBe(
			'formspec.formspec.json',
		);

		expect(
			projectNameFromFilename('chest.formspec.json', '.formspec.json'),
		).toBe('chest');
		expect(projectNameFromFilename('menu.json', '.formspec.json')).toBe('menu');
	});
});
