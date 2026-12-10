# Release Evidence: 0.1.0

**Date:** 2026-06-28

This file records the local and CI evidence for the first Marketplace release
candidate of `styio-language-support`. It is a historical record, not evidence
for a rebuilt VSIX. The current candidate requires its own artifact and publisher verification.
Current package runs write the artifact's SHA256 receipt beside the VSIX in
`dist/`; see [the publish runbook](PUBLISH-RUNBOOK.md).

## Artifact

- VSIX: `dist/styio-language-support.vsix`
- SHA256: `64D3D9B0FBCBAB1AB509A641551011D0A9EAA129BDF6906967F9202A5729EA88`
- Marketplace state at audit time: not published under the earlier publisher identifier

## Extension Gates

The following gates passed on Windows with
`STYIO_LSPD_PATH` pointing at a local `styio_lspd.exe` build:

- `npm run check`
- `npm run release:preflight`
- `npm run release:evidence-check`
- `npm run package:vsix`
- `npm run test:resolver`
- `npm run test:lsp-wire`
- `npm run test:e2e`
- `npm run test:smoke`
- `.\scripts\checkpoint-health.ps1`
- `npm audit` against `https://registry.npmjs.org/`
- `python scripts/repo-hygiene-gate.py --mode tracked`

After the publish workflow was hardened to reject branch refs for real
publishing and to require `npm run release:evidence-check`, the VSIX was
rebuilt and these gates were rerun: `npm run check`,
`npm run release:preflight`, `npm run release:evidence-check`,
`npm run test:lsp-wire`, `npm run test:e2e`, `npm run test:smoke`, `npm audit`
against `https://registry.npmjs.org/`, and
`python scripts/repo-hygiene-gate.py --mode tracked`.

The Windows grammar-test command now runs through `scripts/run-grammar-test.mjs`.
This preserves `vscode-tmgrammar-test` coverage while tolerating only the exact
Windows Node/libuv cleanup assertion that can occur after all grammar fixtures
have already reported success. After this wrapper was added, `npm run check` and
`npm run package:vsix` passed locally on Windows, then the rebuilt VSIX passed
`npm run release:evidence-check`, `npm run test:lsp-wire`, `npm run test:e2e`,
and `npm run test:smoke` with `STYIO_LSPD_PATH` pointing at the local Windows
`styio_lspd.exe` build.

`npm run release:account-check` confirmed the Marketplace item id was not
already published, then stopped because `VSCE_PAT was not set` in the local
environment.

The extension's LSP wire test also passed against a Styio language server build
containing the Windows stdio framing fix.

## VSIX Contents

The packaged extension contains only the runtime and Marketplace-facing files:

- `LICENSE.txt`
- `SUPPORT.md`
- `changelog.md`
- `language-configuration.json`
- `package.json`
- `readme.md`
- `assets/icon.png`
- `out/extension.js`
- `snippets/styio.code-snippets`
- `syntaxes/styio.tmLanguage.json`

Repository-only governance files, docs, source, tests, scripts, CI workflows,
and caches are excluded by `.vscodeignore`.

## Publication Status at the Time

The candidate was not published. See the [publish runbook](PUBLISH-RUNBOOK.md)
for the account and artifact checks required for a current release candidate.
