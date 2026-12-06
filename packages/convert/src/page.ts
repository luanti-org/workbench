// The convert page's controller. Expects the markup from Converter.astro.

import { Converter } from './converter';
import {
	baseName,
	extensionOf,
	mimeType,
	outputsFor,
	parseScale,
	stemOf,
	takesScale,
} from './lib/formats';

interface Row {
	file: File;
	el: HTMLLIElement;
	/** Bumped on every change, so a slow conversion can't overwrite a newer state */
	generation: number;
	downloadUrl: string | null;
	convert: () => Promise<void>;
	remove: () => void;
}

function formatSize(bytes: number): string {
	if (bytes < 1024) return `${bytes} B`;
	if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
	return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function must<T extends Element>(root: ParentNode, selector: string): T {
	const el = root.querySelector<T>(selector);
	if (!el) throw new Error(`convert page: missing ${selector}`);
	return el;
}

export function mountConverter() {
	const drop = must<HTMLLabelElement>(document, '#convert-drop');
	const input = must<HTMLInputElement>(document, '#convert-input');
	const rejected = must<HTMLElement>(document, '#convert-rejected');
	const toolbar = must<HTMLElement>(document, '#convert-toolbar');
	const list = must<HTMLUListElement>(document, '#convert-list');
	const template = must<HTMLTemplateElement>(document, '#convert-row');
	const convertAll = must<HTMLButtonElement>(document, '#convert-all');
	const clear = must<HTMLButtonElement>(document, '#convert-clear');

	const converter = new Converter();
	const rows: Row[] = [];

	const updateToolbar = () => {
		toolbar.classList.toggle('hidden', rows.length === 0);
		toolbar.classList.toggle('flex', rows.length > 0);
	};

	function addRow(file: File): Row {
		const fragment = template.content.cloneNode(true) as DocumentFragment;
		const el = must<HTMLLIElement>(fragment, 'li');
		const format = must<HTMLSelectElement>(el, '[data-format]');
		const stem = must<HTMLInputElement>(el, '[data-stem]');
		const ext = must<HTMLElement>(el, '[data-ext]');
		const nameLabel = must<HTMLElement>(el, '[data-name-label]');
		const scaleField = must<HTMLElement>(el, '[data-scale-field]');
		const scale = must<HTMLInputElement>(el, '[data-scale]');
		const convertBtn = must<HTMLButtonElement>(el, '[data-convert]');
		const download = must<HTMLAnchorElement>(el, '[data-download]');
		const downloadLabel = must<HTMLElement>(el, '[data-download-label]');
		const status = must<HTMLElement>(el, '[data-status]');
		const error = must<HTMLElement>(el, '[data-error]');
		const warnings = must<HTMLElement>(el, '[data-warnings]');

		must<HTMLElement>(el, '[data-name]').textContent = file.name;
		must<HTMLElement>(el, '[data-size]').textContent = formatSize(file.size);

		for (const out of outputsFor(file.name)) {
			format.add(new Option(out.label, out.ext));
		}
		stem.value = stemOf(file.name);
		const isSchematic = ['mts', 'we', 'lua', 'zip'].includes(
			extensionOf(file.name),
		);
		if (isSchematic) nameLabel.textContent = 'Schematic name';
		if (takesScale(file.name)) {
			scaleField.classList.remove('hidden');
			scaleField.classList.add('flex');
		}

		const row: Row = {
			file,
			el,
			generation: 0,
			downloadUrl: null,
			convert,
			remove,
		};

		const currentOutputName = () =>
			`${baseName(stem.value.trim()) || stemOf(file.name)}.${format.value}`;

		const showError = (message: string | null) => {
			error.textContent = message ?? '';
			error.classList.toggle('hidden', message === null);
		};

		const showWarnings = (items: string[]) => {
			const ul = must<HTMLUListElement>(warnings, 'ul');
			ul.replaceChildren(
				...items.map((w) => {
					const li = document.createElement('li');
					li.textContent = w;
					return li;
				}),
			);
			warnings.classList.toggle('hidden', items.length === 0);
		};

		const clearResult = () => {
			if (row.downloadUrl) URL.revokeObjectURL(row.downloadUrl);
			row.downloadUrl = null;
			download.classList.add('hidden');
			download.removeAttribute('href');
		};

		/** Settings changed: the old result no longer matches them */
		const reset = () => {
			row.generation++;
			clearResult();
			showError(null);
			showWarnings([]);
			status.textContent = '';
			convertBtn.disabled = false;
			ext.textContent = `.${format.value}`;
		};

		async function convert() {
			reset();
			const generation = row.generation;
			const parsedScale = takesScale(file.name)
				? parseScale(scale.value)
				: { ok: true as const, scale: undefined };
			if (!parsedScale.ok) {
				showError(parsedScale.error);
				return;
			}
			const name = currentOutputName();
			convertBtn.disabled = true;
			status.textContent = 'Converting…';
			try {
				const bytes = await file.arrayBuffer();
				const result = await converter.convert({
					// flint reads formats (and a .tr's domain and language) from the names
					inputName: baseName(file.name),
					outputName: name,
					bytes,
					scale: parsedScale.scale,
				});
				if (generation !== row.generation) return;
				row.downloadUrl = URL.createObjectURL(
					new Blob([result.bytes], { type: mimeType(name) }),
				);
				download.href = row.downloadUrl;
				download.download = name;
				downloadLabel.textContent = `${name} (${formatSize(result.bytes.byteLength)})`;
				download.classList.remove('hidden');
				status.textContent = '';
				showWarnings(result.warnings);
			} catch (err) {
				if (generation !== row.generation) return;
				status.textContent = '';
				showError(err instanceof Error ? err.message : String(err));
			} finally {
				if (generation === row.generation) convertBtn.disabled = false;
			}
		}

		function remove() {
			row.generation++;
			clearResult();
			el.remove();
			rows.splice(rows.indexOf(row), 1);
			updateToolbar();
		}

		format.addEventListener('change', reset);
		stem.addEventListener('input', reset);
		scale.addEventListener('input', reset);
		stem.addEventListener('keydown', (e) => {
			if (e.key === 'Enter') convert();
		});
		scale.addEventListener('keydown', (e) => {
			if (e.key === 'Enter') convert();
		});
		convertBtn.addEventListener('click', convert);
		must<HTMLButtonElement>(el, '[data-remove]').addEventListener(
			'click',
			remove,
		);

		reset();
		list.append(el);
		rows.push(row);
		return row;
	}

	function addFiles(files: Iterable<File>) {
		const skipped: string[] = [];
		const added: Row[] = [];
		for (const file of files) {
			if (outputsFor(file.name).length === 0) skipped.push(file.name);
			else added.push(addRow(file));
		}
		if (skipped.length > 0) {
			rejected.textContent = `flint can't convert ${skipped.join(', ')}. It reads .b3d, .x, .obj, .tr, .mts, .we, .lua and .zip files.`;
			rejected.classList.remove('hidden');
		} else {
			rejected.classList.add('hidden');
		}
		updateToolbar();
		// conversions take milliseconds, so start right away with the default output
		for (const row of added) row.convert();
	}

	input.addEventListener('change', () => {
		if (input.files) addFiles(input.files);
		input.value = '';
	});

	drop.addEventListener('dragover', (e) => {
		e.preventDefault();
		drop.dataset.dragging = '';
	});
	drop.addEventListener('dragleave', () => {
		delete drop.dataset.dragging;
	});
	drop.addEventListener('drop', (e) => {
		e.preventDefault();
		delete drop.dataset.dragging;
		if (e.dataTransfer?.files) addFiles(e.dataTransfer.files);
	});

	convertAll.addEventListener('click', () => {
		for (const row of rows) row.convert();
	});
	clear.addEventListener('click', () => {
		for (const row of [...rows]) row.remove();
		rejected.classList.add('hidden');
	});
}
