# Luanti: Workbench

a set of (WIP) web tools for creating luanti content

vote results: https://www.poll-maker.com/p/3kov3mnk9s/r/0rMbpurBc1nm-uY1

\<shill alert> check out other tools [luma - cdb cli](https://github.com/luanti-org/luma) and [flint - format/lint/converter](https://github.com/luanti-org/flint) \<shill alert>

## Usage

```
npm install
npm run dev
```

`npm install` enables a pre-commit hook that runs the CI checks (biome, astro check, tests),
unless `core.hooksPath` is already set. To point it at `.githooks` anyway:

```
sh .githooks/install.sh
```
