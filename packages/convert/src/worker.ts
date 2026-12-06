/// <reference lib="webworker" />
// Runs flint convert (WebAssembly) off the main thread. One conversion at a time, in order.

import init, {
	convert,
} from '../vendor/flint-convert-wasm/flint_convert_wasm.js';

export interface ConvertRequest {
	id: number;
	inputName: string;
	outputName: string;
	/** The input file's contents; transferred */
	bytes: ArrayBuffer;
	scale?: number;
}

export type ConvertResponse =
	| { id: number; bytes: ArrayBuffer; warnings: string[] }
	/** `fatal`: flint panicked and this worker's instance can't be used again */
	| { id: number; error: string; fatal: boolean };

// with no arguments, init fetches flint_convert_wasm_bg.wasm next to the glue, which Vite emits
const ready = init();

self.onmessage = async (event: MessageEvent<ConvertRequest>) => {
	const { id, inputName, outputName, bytes, scale } = event.data;
	try {
		await ready;
		const result = convert(inputName, outputName, new Uint8Array(bytes), scale);
		let out: Uint8Array;
		let warnings: string[];
		try {
			out = result.bytes;
			warnings = result.warnings;
		} finally {
			result.free();
		}
		// the getter copies out of wasm memory, so the buffer is ours to transfer; slice in case
		// it ever returns a view into a larger one
		const buffer =
			out.byteOffset === 0 && out.byteLength === out.buffer.byteLength
				? (out.buffer as ArrayBuffer)
				: (out.slice().buffer as ArrayBuffer);
		const reply: ConvertResponse = { id, bytes: buffer, warnings };
		self.postMessage(reply, { transfer: [buffer] });
	} catch (err) {
		const reply: ConvertResponse = {
			id,
			error: err instanceof Error ? err.message : String(err),
			fatal: err instanceof WebAssembly.RuntimeError,
		};
		self.postMessage(reply);
	}
};
