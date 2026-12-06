#!/usr/bin/env node
// Puts flint's WebAssembly build of `flint convert` in vendor/flint-convert-wasm/.
//
// By default it downloads flint-convert-wasm.tar.gz from the flint release named by
// "flint.tag" in this package's package.json and checks it against that release's SHA256SUMS.
// FLINT_CONVERT_WASM=/path/to/flint-convert-wasm.tar.gz uses a local build instead.
//
// It does nothing when vendor/ already holds what it would unpack. Pass --force to fetch again,
// for example to pick up a newer build of a moving tag such as `dev`.

import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	renameSync,
	rmSync,
	writeFileSync,
} from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ASSET = 'flint-convert-wasm.tar.gz';
const FOLDER = 'flint-convert-wasm';
const EXPECTED = [
	'flint_convert_wasm.js',
	'flint_convert_wasm.d.ts',
	'flint_convert_wasm_bg.wasm',
];

const pkgDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const vendorDir = join(pkgDir, 'vendor');
const target = join(vendorDir, FOLDER);
const stampFile = join(vendorDir, 'source.json');
const force = process.argv.includes('--force');

const log = (msg) => console.log(`[fetch-flint] ${msg}`);
const fail = (msg) => {
	console.error(`[fetch-flint] ${msg}`);
	process.exit(1);
};
const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');

function readStamp() {
	try {
		return JSON.parse(readFileSync(stampFile, 'utf8'));
	} catch {
		return null;
	}
}

const isUnpacked = () => EXPECTED.every((f) => existsSync(join(target, f)));

/** Fetches `url`, or returns null with `optional` when the server says it isn't there */
async function download(url, { optional = false } = {}) {
	let res;
	try {
		res = await fetch(url);
	} catch (err) {
		fail(`${url}: ${err.cause?.message ?? err.message}`);
	}
	if (optional && res.status === 404) return null;
	if (!res.ok) fail(`${url}: ${res.status} ${res.statusText}`);
	return Buffer.from(await res.arrayBuffer());
}

/** Unpacks the tarball into vendor/, replacing what was there */
function unpack(tarball, stamp) {
	// next to vendor/, so the final rename stays on one filesystem
	const tmp = mkdtempSync(join(pkgDir, '.vendor-tmp-'));
	try {
		// tar runs inside tmp on a relative name: GNU tar (e.g. Git Bash's on Windows) would read
		// `C:\...` as a remote host
		writeFileSync(join(tmp, ASSET), tarball);
		const tar = spawnSync('tar', ['-xzf', ASSET], {
			cwd: tmp,
			stdio: 'inherit',
		});
		if (tar.error) fail(`can't run tar: ${tar.error.message}`);
		if (tar.status !== 0) fail(`tar exited with ${tar.status}`);
		const unpacked = join(tmp, FOLDER);
		for (const f of EXPECTED) {
			if (!existsSync(join(unpacked, f)))
				fail(`${ASSET} has no ${FOLDER}/${f}`);
		}
		rmSync(vendorDir, { recursive: true, force: true });
		mkdirSync(vendorDir, { recursive: true });
		renameSync(unpacked, target);
		writeFileSync(stampFile, `${JSON.stringify(stamp, null, '\t')}\n`);
	} finally {
		rmSync(tmp, { recursive: true, force: true });
	}
}

async function main() {
	const local = process.env.FLINT_CONVERT_WASM;
	if (local) {
		const path = resolve(local);
		if (!existsSync(path)) fail(`FLINT_CONVERT_WASM: no such file ${path}`);
		const tarball = readFileSync(path);
		const stamp = { source: path, sha256: sha256(tarball) };
		const old = readStamp();
		if (
			!force &&
			isUnpacked() &&
			old?.source === stamp.source &&
			old.sha256 === stamp.sha256
		) {
			return;
		}
		unpack(tarball, stamp);
		log(`unpacked ${path} (sha256 ${stamp.sha256.slice(0, 12)})`);
		return;
	}

	const pkg = JSON.parse(readFileSync(join(pkgDir, 'package.json'), 'utf8'));
	const tag = pkg.flint?.tag;
	if (!tag) {
		fail(
			'no flint release pinned: set "flint.tag" in packages/convert/package.json, ' +
				`or point FLINT_CONVERT_WASM at a local ${ASSET}`,
		);
	}
	const old = readStamp();
	if (!force && isUnpacked() && old?.tag === tag) return;

	const base = `https://github.com/luanti-org/flint/releases/download/${tag}`;
	log(`downloading ${ASSET} from flint ${tag}`);
	const [tarball, sums] = await Promise.all([
		download(`${base}/${ASSET}`),
		download(`${base}/SHA256SUMS`),
	]);
	const line = sums
		.toString('utf8')
		.split('\n')
		.map((l) => l.trim().split(/\s+\*?/))
		.find(([, name]) => name === ASSET);
	if (!line) fail(`flint ${tag}'s SHA256SUMS doesn't list ${ASSET}`);
	const actual = sha256(tarball);
	if (actual !== line[0].toLowerCase()) {
		fail(
			`${ASSET} from flint ${tag} has sha256 ${actual}, SHA256SUMS says ${line[0]}`,
		);
	}
	const commit = (await download(`${base}/COMMIT`, { optional: true }))
		?.toString('utf8')
		.trim();
	unpack(tarball, { tag, sha256: actual, ...(commit && { commit }) });
	log(`unpacked flint ${tag}${commit ? ` (${commit.slice(0, 7)})` : ''}`);
}

await main();
