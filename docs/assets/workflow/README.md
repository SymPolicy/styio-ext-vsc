# Workflow Assets

This directory records the local delivery workflow for the Styio VS Code
extension.

## Quick Checks

```bash
python3 scripts/repo-hygiene-gate.py --mode tracked
./scripts/checkpoint-health.sh
```

On Windows PowerShell:

```powershell
python scripts/repo-hygiene-gate.py --mode tracked
.\scripts\checkpoint-health.ps1
```

The checkpoint scripts require a resolvable `styio_lspd` through
`STYIO_LSPD_PATH`, `STYIO_NIGHTLY_ROOT`, or `PATH`. They run dependency restore,
static checks, release preflight, VSIX packaging, VS Code E2E,
and clean-profile VSIX smoke. On headless Linux, `checkpoint-health.sh` uses
`xvfb-run` when available.

## Smoke Test

Validates VSIX packaging, extension activation, and LSP startup in a clean
temporary VS Code profile.

```bash
# Prerequisites
npm ci
npm run compile
npm run grammar:build
npm run release:preflight
npm run package:vsix

# Run the smoke test (STYIO_LSPD_PATH is optional but recommended)
set STYIO_LSPD_PATH=C:\path\to\styio_lspd.exe   # Windows
# export STYIO_LSPD_PATH=/path/to/styio_lspd    # macOS / Linux
npm run test:smoke
```

What it does:

1. Creates a temp `user-data-dir` and `extensions-dir`.
2. Installs `dist/styio-language-support.vsix` via the VS Code CLI.
3. Opens a temporary workspace containing only a copy of the fixed `main.styio`
   fixture in trusted test mode and waits for `onLanguage:styio` activation.
4. With `STYIO_LSPD_PATH` or `STYIO_NIGHTLY_ROOT` set, requires a new
   `styio_lspd` PID, excluding processes present before launch. A failed
   process query is an error. Provider behavior is covered by `npm run test:e2e`.
5. Cleans up the temp profile on exit.
