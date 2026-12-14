# Marketplace Publish Runbook

This runbook is for maintainers publishing `styio-language-support` to the VS
Code Marketplace.

## Required Access

1. Marketplace publisher: `SymPolicy`
2. Repository secret: `VSCE_PAT`
3. Push access for release tags such as `v0.1.0`
4. A `styio_lspd` executable for testing the extension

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
packaging, VS Code E2E tests, and clean-profile VSIX
smoke.

After producing the final local VSIX, run the strict evidence check to confirm
the recorded release hash still matches the artifact:

```bash
npm run release:evidence-check
```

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

## Release Branch

For production release, promote the verified `nightly` candidate into the
repository default branch, `stable`, before tagging. Release tags must point at a
commit already contained in `origin/stable`; the publish workflow enforces this
for tag-triggered publishing.

## Publish

1. Update `package.json` and `CHANGELOG.md`.
2. Run the local release candidate checkpoint.
3. Keep the same full `SymPolicy/Styio` commit SHA in both platform jobs and
   the publish workflow when updating the server dependency.
4. Commit the release candidate on `nightly`.
5. Open and merge a `nightly` -> `stable` pull request after its CI passes.
6. Tag the final `stable` commit as `v<package.json version>`.
7. Push the tag.
8. Confirm `.github/workflows/publish-marketplace.yml` passes. It packages the
   VSIX, runs release preflight and strict release evidence verification, builds
   `styio_lspd`, executes the extension's E2E and smoke
   gates, uploads the VSIX artifact, verifies `VSCE_PAT`, and publishes with
   `vsce publish --packagePath`.

Manual workflow dispatch defaults to a dry-run package gate. Set
`publish=true` only when intentionally publishing.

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
