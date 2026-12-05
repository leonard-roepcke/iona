# Contributing to Iona

Thanks for your interest! Iona is a small personal project, but issues and pull requests are welcome.

## Setup

Requirements: Python 3.11+, [uv](https://docs.astral.sh/uv/), Node.js 22+ (for the web UI).

```bash
git clone https://github.com/leonard-roepcke/iona.git
cd iona
uv sync
./scripts/download_models.sh
cp .env.example .env
cd web && npm ci && cd ..
```

Run the server with `uv run iona` and the web UI dev server with `cd web && npm run dev`.

## Coding style

These rules apply to Python and TypeScript alike:

- **No comments in code**, no docstrings. Use clear names and small functions instead.
- **Early returns** over deep nesting; at most 4 nesting levels.
- **Short functions** that fit on one screen (roughly 40 lines); split them otherwise.
- **No single-character names**, including in lambdas, comprehensions and JS callbacks. The only exception is `i` as a plain index.
- **Pure functions** from the caller's view: take inputs, return new values. A function that mutates its arguments in place must have an `_inplace` suffix (for example `register_tools_inplace`).
- **Ruff** must pass with the project config (line length 100, rules `E`, `F`, `I`, `B`, `UP`, `SIM`, `C90`).

## Tests

Tests must run without API keys, downloaded models, a GPU, audio devices or network access. Use fakes (for example `FakeSmartHomeProvider`) and inject dependencies (for example a `clock` or `bot_runner`).

## Commit messages

Start every commit message with a type prefix:

- `feat:` new feature
- `fix:` bug fix
- `docs:` documentation only
- `test:` tests only
- `ci:` CI and workflows
- `chore:` maintenance, dependencies, tooling

Example: `feat: add Home Assistant smart home provider`.

## Before opening a pull request

Run all checks locally:

```bash
uv run ruff check .
uv run ruff format --check .
uv run pytest
cd web && npm test && npm run build
```

Keep pull requests focused, update the docs in `docs/` when behaviour or configuration changes, and never commit secrets (see [SECURITY.md](SECURITY.md)).
