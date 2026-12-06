#!/bin/sh
# Points this clone's git at the hooks in .githooks/.
set -eu

cd "$(git rev-parse --show-toplevel)"
chmod +x .githooks/pre-commit
git config core.hooksPath .githooks
echo "Hooks installed: core.hooksPath = .githooks"
