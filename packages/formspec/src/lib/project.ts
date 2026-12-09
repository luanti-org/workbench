import {
	clampedNumber,
	clampToRange,
	hexColor,
	type NumberRange,
	optionalName,
} from '@workbench/storage/fields';
import type { DataFormat } from '@workbench/storage/format';
import {
	type ParseProjectFileResult,
	parseProjectFile,
	projectNameFromFilename,
	sanitizeFilename,
	serializeProjectFile,
} from '@workbench/storage/project-file';
import * as z from 'zod/mini';

export const FORMSPEC_TOOL = 'formspec';
export const FORMSPEC_FILE_EXT = '.formspec.json';

export const DEFAULT_FORMSPEC = ['formspec_version[6]', 'size[8,6]'].join('\n');

export const BACKDROP_OPTIONS = [
	{ value: '#6e8fb5', label: 'Sky' },
	{ value: '#4a4a4a', label: 'Gray' },
	{ value: '#000000', label: 'Black' },
] as const;

export type Backdrop = (typeof BACKDROP_OPTIONS)[number]['value'];

export type WindowNumberField =
	| 'width'
	| 'height'
	| 'guiScaling'
	| 'density'
	| 'fullscreenOpacity';

/** Limits shared by the window settings inputs and the stored data. */
export const WINDOW_RANGES: Readonly<
	Record<WindowNumberField, NumberRange & { step: number }>
> = {
	width: { min: 200, max: 7680, step: 1, integer: true },
	height: { min: 200, max: 4320, step: 1, integer: true },
	guiScaling: { min: 0.5, max: 42, step: 0.05 },
	density: { min: 0.5, max: 4, step: 0.05 },
	fullscreenOpacity: { min: 0, max: 255, step: 1, integer: true },
};

export const DEFAULT_WINDOW_SETTINGS = Object.freeze({
	width: 1280,
	height: 800,
	guiScaling: 1,
	density: 1,
	fullscreenColor: '#000000',
	fullscreenOpacity: 140,
	backdrop: '#6e8fb5' as Backdrop,
});

/** Clamps a raw input value, falling back to the default when not a number. */
export function windowNumber(field: WindowNumberField, raw: unknown): number {
	const value = typeof raw === 'string' ? Number.parseFloat(raw) : raw;
	return typeof value === 'number' && Number.isFinite(value)
		? clampToRange(value, WINDOW_RANGES[field])
		: DEFAULT_WINDOW_SETTINGS[field];
}

const windowNumberSchema = (field: WindowNumberField) =>
	z.catch(clampedNumber(WINDOW_RANGES[field]), DEFAULT_WINDOW_SETTINGS[field]);

const windowSettingsObject = z.object({
	width: windowNumberSchema('width'),
	height: windowNumberSchema('height'),
	guiScaling: windowNumberSchema('guiScaling'),
	density: windowNumberSchema('density'),
	fullscreenColor: z.catch(hexColor(), DEFAULT_WINDOW_SETTINGS.fullscreenColor),
	fullscreenOpacity: windowNumberSchema('fullscreenOpacity'),
	backdrop: z.catch(
		z.literal(BACKDROP_OPTIONS.map((o) => o.value)),
		DEFAULT_WINDOW_SETTINGS.backdrop,
	),
});

const windowSettingsSchema = z.catch(windowSettingsObject, () => ({
	...DEFAULT_WINDOW_SETTINGS,
}));

export type FormspecWindowSettings = z.infer<typeof windowSettingsObject>;

const projectSchema = z.object({
	source: z.string(),
	/** Absent in minimal files: the editor then keeps its own window settings. */
	window: z.optional(windowSettingsObject),
});

export type FormspecProjectData = z.infer<typeof projectSchema>;

const sessionSchema = z.object({
	source: z.string(),
	projectName: optionalName(),
	/** projectFingerprint() of the last opened or saved project file. */
	savedFingerprint: z.catch(z.optional(z.string()), undefined),
	window: windowSettingsSchema,
	editMode: z.catch(z.boolean(), true),
	actualSize: z.catch(z.boolean(), false),
	/** Form tab sections the user left expanded. */
	openSections: z.catch(z.array(z.string()), []),
});

export type FormspecSessionData = z.infer<typeof sessionSchema>;

export const FORMSPEC_PROJECT_FORMAT: DataFormat<FormspecProjectData> = {
	version: 1,
	schema: projectSchema,
};

export const FORMSPEC_SESSION_FORMAT: DataFormat<FormspecSessionData> = {
	version: 1,
	schema: sessionSchema,
};

export function parseWindowSettings(raw: unknown): FormspecWindowSettings {
	return z.parse(windowSettingsSchema, raw);
}

/** A short hash of the project content, to tell whether it has unsaved edits. */
export function projectFingerprint(
	data: Required<FormspecProjectData>,
): string {
	const text = JSON.stringify([data.source, parseWindowSettings(data.window)]);
	let hash = 0x811c9dc5;
	for (let i = 0; i < text.length; i++) {
		hash ^= text.charCodeAt(i);
		hash = Math.imul(hash, 0x01000193);
	}
	return `${text.length.toString(36)}-${(hash >>> 0).toString(36)}`;
}

export const DEFAULT_PROJECT_FINGERPRINT = projectFingerprint({
	source: DEFAULT_FORMSPEC,
	window: DEFAULT_WINDOW_SETTINGS,
});

export function serializeFormspecProjectFile(
	data: FormspecProjectData,
	name?: string,
	savedAt?: string,
): string {
	return serializeProjectFile({
		tool: FORMSPEC_TOOL,
		version: FORMSPEC_PROJECT_FORMAT.version,
		name,
		savedAt,
		data,
	});
}

export function parseFormspecProjectFile(
	text: string,
): ParseProjectFileResult<FormspecProjectData> {
	return parseProjectFile(text, {
		tool: FORMSPEC_TOOL,
		format: FORMSPEC_PROJECT_FORMAT,
	});
}

export function formspecProjectFilename(name?: string): string {
	return sanitizeFilename(name, FORMSPEC_TOOL, FORMSPEC_FILE_EXT);
}

export function formspecProjectNameFromFilename(
	filename: string,
): string | undefined {
	return projectNameFromFilename(filename, FORMSPEC_FILE_EXT);
}
