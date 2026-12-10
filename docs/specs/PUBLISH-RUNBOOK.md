# Marketplace Publish Runbook

This runbook is for maintainers publishing `styio-language-support` to the VS
Code Marketplace.

## Required Access

1. Marketplace publisher: `SymPolicy`
2. Repository secret: `VSCE_PAT`
3. Repository variable: `STYIO_NIGHTLY_RELEASE_REF`, set to the exact Styio
   commit SHA or tag that should be built for the release
4. Push access for release tags such as `v0.1.0`
5. A published or otherwise reachable `styio_lspd` build that includes the
   Windows stdio binary-mode fix documented in Styio ADR-0121

## Local Release Candidate

On Windows PowerShell:

```powershell
$env:STYIO_LSPD_PATH = 'C:\path\to\styio_lspd.exe'
.\scripts\checkpoint-health.ps1
```

On Linux/macOS:

```bash
export STYIO_LSPD_PATH=/path/to/styio_lspd
./scripts/checkpoint-health.sh
```

The checkpoint runs dependency restore, static checks, release preflight, VSIX
packaging, direct LSP wire tests, VS Code E2E tests, and clean-profile VSIX
smoke.

`npm run package:vsix` writes a SHA256 receipt beside the VSIX. Keep these files
together and run the strict check to confirm the artifact still matches the
receipt from that package run:

```bash
npm run release:evidence-check
```

For a manual publish, check after smoke testing and publish that same VSIX
without rebuilding it. A checksum from another package run, including a
historical release ledger, is not evidence for the current VSIX.

## Token Check

Do not print or paste the token. Confirm only that verification succeeds:

```bash
VSCE_PAT=<redacted> npx vsce verify-pat SymPolicy
```

Or use the repository wrapper, which also reports whether the target extension
id already exists:

```bash
VSCE_PAT=<redacted> npm run release:account-check
```

In GitHub Actions, `publish-marketplace.yml` reads the same value from the
`VSCE_PAT` repository secret.

## Pre-Merge Upstream Verification

To verify a candidate against a specific Styio language server revision, use
the manual `local-ci-gate` workflow before publishing:

1. Open `local-ci-gate` from the Actions tab.
2. Run the workflow with `styio_ref` set to the exact Styio revision to verify.
3. Confirm that `test / golden-standard` passes.

Routine CI checks compatibility with the current Styio development build.
Publishing must still use `publish-marketplace.yml` with
`styio_ref` or `STYIO_NIGHTLY_RELEASE_REF` set to an exact Styio commit SHA or
tag.

For production release, promote the verified `nightly` candidate into the
repository default branch, `stable`, before tagging. Release tags must point at a
commit already contained in `origin/stable`; the publish workflow enforces this
for tag-triggered publishing.

## Publish

1. Update `package.json` and `CHANGELOG.md`.
2. Run the local release candidate checkpoint.
3. Set `STYIO_NIGHTLY_RELEASE_REF` to the Styio commit SHA or tag that contains
   ADR-0121. Tag-triggered publishing refuses floating `nightly` and branch
   refs.
4. Commit the release candidate on `nightly`.
5. Open and merge a `nightly` -> `stable` pull request after its CI passes.
6. Tag the final `stable` commit as `v<package.json version>`.
7. Push the tag.
8. Confirm `.github/workflows/publish-marketplace.yml` passes. It builds
   `styio_lspd`, runs the upstream framing CTest, packages the VSIX and records
   its SHA256, runs release preflight and the LSP wire/E2E/smoke gates, checks
   strict release evidence, uploads the VSIX with its receipt, verifies
   `VSCE_PAT`, and publishes the same VSIX with `vsce publish --packagePath`.

Manual workflow dispatch defaults to a dry-run package gate. Set
`publish=true` only when intentionally publishing, and pass an exact Styio
commit SHA or tag through `styio_ref` instead of the default `nightly`.

## Post-Publish Smoke

1. Install the extension from Marketplace in a clean VS Code profile.
2. Configure `styio_lspd` with `styio.server.path` or `STYIO_LSPD_PATH`.
3. Open `test/fixtures/workspace/main.styio`.
4. Confirm syntax highlighting, completion for `i32`, hover, definition,
   references, document symbols, workspace symbols, semantic tokens, and
   diagnostics.

## Rollback

Marketplace releases are immutable. If a bad release is published:

1. Prepare a patch version.
2. Keep the same gates: local checkpoint, publish workflow, and post-publish
   smoke.
3. Publish the patch.
4. Update `CHANGELOG.md` with the rollback reason and remediation.
