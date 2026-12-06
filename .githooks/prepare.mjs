// Run by `npm install` (the "prepare" script): enables .githooks unless core.hooksPath is already set.
import { execFileSync } from 'node:child_process';

const git = (...args) =>
	execFileSync('git', args, {
		encoding: 'utf8',
		stdio: ['ignore', 'pipe', 'ignore'],
	}).trim();

try {
	git('rev-parse', '--git-dir');
} catch {
	process.exit(0);
}

let current = '';
try {
	current = git('config', 'core.hooksPath');
} catch {}

if (current === '') {
	git('config', 'core.hooksPath', '.githooks');
	console.log('[prepare] git hooks enabled (core.hooksPath = .githooks)');
} else if (current !== '.githooks') {
	console.log(
		`[prepare] core.hooksPath is already "${current}"; left as is. See .githooks/install.sh`,
	);
}
