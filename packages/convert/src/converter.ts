// Talks to worker.ts. Replaces the worker when flint panics (a RuntimeError leaves the wasm
// instance unusable) or the worker itself fails, so the next conversion starts fresh.

import type { ConvertRequest, ConvertResponse } from './worker';

export interface ConvertInput {
	inputName: string;
	outputName: string;
	bytes: ArrayBuffer;
	scale?: number;
}

export interface ConvertOutput {
	bytes: Uint8Array<ArrayBuffer>;
	warnings: string[];
}

interface Pending {
	resolve: (out: ConvertOutput) => void;
	reject: (err: Error) => void;
}

export class Converter {
	#worker: Worker | null = null;
	#pending = new Map<number, Pending>();
	#nextId = 1;

	/** Converts in the worker. Rejects with flint's message when it can't. */
	convert(input: ConvertInput): Promise<ConvertOutput> {
		const worker = this.#ensureWorker();
		const id = this.#nextId++;
		return new Promise((resolve, reject) => {
			this.#pending.set(id, { resolve, reject });
			const req: ConvertRequest = { id, ...input };
			worker.postMessage(req, { transfer: [input.bytes] });
		});
	}

	#ensureWorker(): Worker {
		if (this.#worker) return this.#worker;
		const worker = new Worker(new URL('./worker.ts', import.meta.url), {
			type: 'module',
		});
		worker.onmessage = (event: MessageEvent<ConvertResponse>) =>
			this.#onReply(event.data);
		worker.onerror = (event) => {
			event.preventDefault();
			this.#restart(
				`The converter failed to start: ${event.message || 'unknown error'}`,
			);
		};
		this.#worker = worker;
		return worker;
	}

	#onReply(res: ConvertResponse) {
		const pending = this.#pending.get(res.id);
		this.#pending.delete(res.id);
		if ('bytes' in res) {
			pending?.resolve({
				bytes: new Uint8Array(res.bytes),
				warnings: res.warnings,
			});
		} else if (res.fatal) {
			pending?.reject(new Error(`flint crashed: ${res.error}`));
			this.#restart('flint crashed on an earlier file; convert this one again');
		} else {
			pending?.reject(new Error(res.error));
		}
	}

	/** Drops the worker and fails whatever it still had queued */
	#restart(reason: string) {
		this.#worker?.terminate();
		this.#worker = null;
		const pending = [...this.#pending.values()];
		this.#pending.clear();
		for (const p of pending) p.reject(new Error(reason));
	}
}
