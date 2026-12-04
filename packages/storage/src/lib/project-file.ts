import { type DataFormat, decodeVersioned, isFormatVersion } from './format';

export const PROJECT_FILE_APP = 'luanti-workbench';

export interface ProjectFileEnvelope<T = unknown> {
	app: typeof PROJECT_FILE_APP;
	tool: string;
	v: number;
	name?: string;
	savedAt: string;
	data: T;
}

export interface SerializeProjectFileOptions<T> {
	tool: string;
	version: number;
	data: T;
	name?: string;
	savedAt?: string;
}

export interface ParseProjectFileOptions<T> {
	tool: string;
	format: DataFormat<T>;
}

export type ParseProjectFileResult<T> =
	| { ok: true; data: T; version: number; name?: string; savedAt?: string }
	| { ok: false; error: string };

export function serializeProjectFile<T>(
	options: SerializeProjectFileOptions<T>,
): string {
	const name = options.name?.trim();
	const envelope: ProjectFileEnvelope<T> = {
		app: PROJECT_FILE_APP,
		tool: options.tool,
		v: options.version,
		...(name ? { name } : {}),
		savedAt: options.savedAt ?? new Date().toISOString(),
		data: options.data,
	};
	return `${JSON.stringify(envelope, null, '\t')}\n`;
}

export function parseProjectFile<T>(
	text: string,
	options: ParseProjectFileOptions<T>,
): ParseProjectFileResult<T> {
	let parsed: unknown;
	try {
		parsed = JSON.parse(text);
	} catch {
		return { ok: false, error: 'Not a valid JSON file.' };
	}

	if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
		return { ok: false, error: 'Project file must contain a JSON object.' };
	}

	const raw = parsed as Record<string, unknown>;
	if (raw.app !== PROJECT_FILE_APP) {
		return { ok: false, error: 'Not a Luanti Workbench project file.' };
	}

	if (typeof raw.tool !== 'string' || !raw.tool) {
		return { ok: false, error: 'Project file is missing its tool identifier.' };
	}

	if (raw.tool !== options.tool) {
		return {
			ok: false,
			error: `This project file is for "${raw.tool}", not "${options.tool}".`,
		};
	}

	if (!isFormatVersion(raw.v)) {
		return { ok: false, error: 'Project file has an invalid version number.' };
	}

	if (raw.v > options.format.version) {
		return {
			ok: false,
			error: `This project file needs a newer version of the editor (file version ${raw.v}).`,
		};
	}

	const data = decodeVersioned(options.format, raw.data, raw.v);
	if (data === null) {
		return {
			ok: false,
			error: `Unsupported or invalid "${options.tool}" project data (version ${raw.v}).`,
		};
	}

	const name =
		typeof raw.name === 'string' && raw.name.trim()
			? raw.name.trim()
			: undefined;
	const savedAt = typeof raw.savedAt === 'string' ? raw.savedAt : undefined;

	return { ok: true, data, version: raw.v, name, savedAt };
}

export function sanitizeFilename(
	name: string | undefined,
	fallback: string,
	extension: string,
): string {
	const ext = extension.startsWith('.') ? extension : `.${extension}`;
	let base = (name ?? '').trim();
	if (base.toLowerCase().endsWith(ext.toLowerCase())) {
		base = base.slice(0, -ext.length);
	} else if (base.toLowerCase().endsWith('.json')) {
		base = base.slice(0, -'.json'.length);
	}
	base = base
		.replace(/[<>:"/\\|?*\p{Cc}]+/gu, '-')
		.replace(/\s+/g, '-')
		.replace(/-+/g, '-')
		.replace(/^[.-]+|[.-]+$/g, '');
	return `${base || fallback}${ext}`;
}

export function projectNameFromFilename(
	filename: string,
	extension: string,
): string | undefined {
	const ext = extension.startsWith('.') ? extension : `.${extension}`;
	let base = filename.trim();
	if (base.toLowerCase().endsWith(ext.toLowerCase())) {
		base = base.slice(0, -ext.length);
	} else if (base.toLowerCase().endsWith('.json')) {
		base = base.slice(0, -'.json'.length);
	}
	return base.trim() || undefined;
}
