# Styio Language Support

**First-party editing support for Styio in Visual Studio Code.**
Part of the [Styio](https://styio.io) ecosystem.

[![Version](https://img.shields.io/badge/version-0.1.0-blue)](https://marketplace.visualstudio.com/items?itemName=SymPolicy.styio-language-support)
[![VS Code](https://img.shields.io/badge/VS%20Code-%5E1.125.0-007ACC)](https://code.visualstudio.com/)
[![License](https://img.shields.io/badge/license-Apache--2.0-green)](LICENSE)

---

Provides TextMate syntax highlighting, snippets, and LSP-powered language
features via `styio_lspd` for `.styio` and `.io` source files.

Older versions associated `.syo` with Styio. To keep highlighting those
files without renaming them, add `"*.syo": "styio"` to `files.associations`
in your VS Code settings. This changes editor recognition only, not module
resolution or the source files watched by the extension.

## Features

### Syntax Highlighting

Bundled TextMate grammar (`source.styio`) covering comments, strings, formatted
strings, imports, functions, closures, resources, primitive and collection
types, booleans, numbers, selectors, task/await/match operators, arrows, ranges,
fallback operators, and punctuation—ready out of the box with no external
binary required.

### Language Server

In a trusted workspace, when `styio_lspd` is available, the extension runs one
language server per workspace folder to provide:

- Diagnostics
- Completion
- Hover
- Go to definition
- Find references
- Document and workspace symbols
- Semantic tokens

### Snippets & Editing

Includes snippets for imports, functions, resource declarations, conditionals,
match expressions, stdin/stdout, task groups, awaits, and resource effects,
along with comment toggling, bracket matching, auto-closing pairs, folding
markers, and indentation rules.

## Requirements

Syntax highlighting works immediately. LSP features require a local
`styio_lspd` executable, discovered in this order:

1. `styio.server.path` VS Code setting
2. `STYIO_LSPD_PATH` environment variable
3. `STYIO_NIGHTLY_ROOT` environment variable (searches `build/*/bin`)
4. `PATH`

| Platform | Binary name                                             |
| -------- | ------------------------------------------------------- |
| Windows  | `styio_lspd.exe`, `styio_lspd.cmd`, or `styio_lspd.bat` |
| Linux    | `styio_lspd`                                            |
| macOS    | `styio_lspd`                                            |

If no server is found, TextMate highlighting remains active and VS Code offers
a **Styio: Select Language Server** prompt.
In Restricted Mode, TextMate highlighting remains available, but no server is
started until the workspace is trusted.

## Extension Settings

| Setting                  | Scope    | Type       | Default | Description                                       |
| ------------------------ | -------- | ---------- | ------- | ------------------------------------------------- |
| `styio.server.enabled`   | Resource | `boolean`  | `true`  | Enable the language server.                       |
| `styio.server.path`      | Resource | `string`   | `""`    | Explicit path or command for `styio_lspd`.        |
| `styio.server.arguments` | Resource | `string[]` | `[]`    | Extra arguments passed to `styio_lspd`.           |
| `styio.trace.server`     | Resource | `string`   | `"off"` | LSP trace level: `off`, `messages`, or `verbose`. |

Changing a server setting restarts only clients whose folder configuration
changed. Trace changes take effect on the existing connection without a restart.

## Commands

| Command                            | Description                                 |
| ---------------------------------- | ------------------------------------------- |
| **Styio: Restart Language Server** | Restarts all Styio language server clients. |
| **Styio: Select Language Server**  | Opens a file dialog to choose `styio_lspd`. |
| **Styio: Show Output**             | Opens the Styio output channel.             |

## Verification

To check syntax highlighting, open a `.styio` file and verify that comments,
strings, imports, functions, resources, and operators receive distinct scopes.

To check LSP startup:

1. Configure `styio_lspd` using one of the discovery methods above.
2. Open a Styio workspace.
3. Run **Styio: Show Output**.
4. Confirm the output contains `Styio language server started for <folder>`.
5. Try completion, hover, definition, references, outline, and diagnostics.

For local release validation:

```bash
npm ci
npm run check
npm run release:preflight
STYIO_LSPD_PATH=/path/to/styio_lspd npm run test:lsp-wire
npm run package:vsix
STYIO_LSPD_PATH=/path/to/styio_lspd npm run test:smoke
```

On macOS or Linux, set `STYIO_SMOKE_CODE` to the absolute path of an installed
VS Code application executable to run the smoke test without downloading a host.
The test still installs the VSIX into a temporary profile.

## Known Limitations

- `styio_lspd` is not bundled in the VSIX and must be installed or built separately.
- Rename, code actions, formatting, and inlay hints appear as `styio_lspd` adds support for them.
- TextMate grammar provides syntax highlighting; semantic diagnostics and symbol features require `styio_lspd`.
- LSP features require a local file-system workspace; virtual workspaces use syntax highlighting only.

## Troubleshooting

If VS Code reports that the language server was not found:

- Set `styio.server.path` to the binary path.
- Set `STYIO_LSPD_PATH` and restart VS Code.
- Set `STYIO_NIGHTLY_ROOT` to a built Styio checkout.
- Put `styio_lspd` on `PATH`.

If diagnostics or completions do not appear:

- Run **Styio: Show Output** and inspect the output channel.
- Verify `styio.server.enabled` is `true`.
- Restart the server with **Styio: Restart Language Server**.
- Reload the VS Code window after changing environment variables.

## Privacy

This extension does not collect telemetry and does not contact remote services.
It starts a local `styio_lspd` process and communicates with it over standard
input/output.

## License

Apache-2.0. See [LICENSE](LICENSE).
