# Golden Standard Test Suite

The [repository map](REPOSITORY-MAP.md) lists the workflows that implement these extension gates.

- `test / smoke` builds the VSIX and checks that it installs and activates in a
  clean VS Code profile without a configured language server.
- `test / golden-standard` requires `test / smoke` and extension verification
  with a built `styio_lspd` on Linux, macOS, and Windows. All three platforms
  test VSIX packaging, LSP wire compatibility, and clean-profile activation.
  Linux also runs the VS Code extension-host integration tests.
- `client / release / marketplace` packages the release candidate with the
  pinned Styio language server input, runs the release tests and preflight, and
  verifies the checksum of the smoke-tested VSIX. Only a publish run verifies
  publisher access and submits that same VSIX to Marketplace.
