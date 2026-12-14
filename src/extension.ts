import * as vscode from 'vscode';
import { createStyioLanguageClient, StyioClientHandle } from './lsp/client';
import { resolveStyioServer, serverNotFoundMessage } from './lsp/serverResolver';

class FolderClient {
  private handle?: StyioClientHandle;
  private pending: Promise<void> = Promise.resolve();

  constructor(private folder: vscode.WorkspaceFolder) {}

  enqueue(operation: () => Promise<void>): Promise<void> {
    this.pending = this.pending.then(operation).catch((error: unknown) => {
      outputChannel.error(`Styio language server for ${this.folder.name}: ${String(error)}`);
    });
    return this.pending;
  }

  async start(folder = this.folder): Promise<void> {
    this.folder = folder;
    if (this.handle) {
      return;
    }
    if (!vscode.workspace.isTrusted) {
      outputChannel.appendLine(
        `Styio language server requires workspace trust for ${folder.name}.`
      );
      return;
    }
    if (
      !vscode.workspace.getConfiguration('styio', folder.uri).get<boolean>('server.enabled', true)
    ) {
      outputChannel.appendLine(`Styio language server disabled for ${folder.name}.`);
      return;
    }
    const server = await resolveStyioServer(folder);
    if (!server) {
      outputChannel.appendLine(serverNotFoundMessage());
      void vscode.window
        .showErrorMessage(serverNotFoundMessage(), 'Select Server')
        .then((choice) => {
          if (choice === 'Select Server') {
            return selectLanguageServer();
          }
        });
      return;
    }
    const handle = createStyioLanguageClient(folder, server, outputChannel, folder.index === 0);
    try {
      await handle.client.start();
    } catch (error) {
      handle.watcher.dispose();
      throw error;
    }
    this.handle = handle;
    await this.refreshTrace(false);
  }

  async stop(): Promise<void> {
    const handle = this.handle;
    if (handle) {
      try {
        await handle.client.stop();
      } finally {
        handle.watcher.dispose();
        this.handle = undefined;
      }
      outputChannel.appendLine(`Styio language server stopped for ${this.folder.name}.`);
    }
  }

  restart(): Promise<void> {
    return this.enqueue(async () => {
      await this.stop();
      await this.start();
    });
  }

  async refreshTrace(force: boolean): Promise<void> {
    await this.handle?.refreshTrace(force);
  }
}

const clients = new Map<string, FolderClient>();
let outputChannel: vscode.LogOutputChannel;

function addFolder(folder: vscode.WorkspaceFolder): Promise<void> {
  const key = folder.uri.toString();
  const owner = clients.get(key) ?? new FolderClient(folder);
  clients.set(key, owner);
  return owner.enqueue(() => owner.start(folder));
}

function removeFolder(folder: vscode.WorkspaceFolder): Promise<void> {
  const key = folder.uri.toString();
  const owner = clients.get(key);
  if (!owner) {
    return Promise.resolve();
  }
  return owner
    .enqueue(() => owner.stop())
    .finally(() => {
      if (!vscode.workspace.workspaceFolders?.some((current) => current.uri.toString() === key)) {
        clients.delete(key);
      }
    });
}

async function restartLanguageServer(): Promise<void> {
  await Promise.all(
    (vscode.workspace.workspaceFolders ?? []).map((folder) =>
      clients.get(folder.uri.toString())?.restart()
    )
  );
}

async function selectLanguageServer(): Promise<void> {
  const selection = await vscode.window.showOpenDialog({
    canSelectFiles: true,
    canSelectFolders: false,
    canSelectMany: false,
    title: 'Select styio_lspd'
  });
  const selected = selection?.[0];
  if (selected) {
    await vscode.workspace
      .getConfiguration('styio')
      .update('server.path', selected.fsPath, vscode.ConfigurationTarget.Global);
  }
}

export async function activate(context: vscode.ExtensionContext): Promise<void> {
  outputChannel = vscode.window.createOutputChannel('Styio', { log: true });
  context.subscriptions.push(
    outputChannel,
    vscode.commands.registerCommand('styio.restartLanguageServer', restartLanguageServer),
    vscode.commands.registerCommand('styio.selectLanguageServer', selectLanguageServer),
    vscode.commands.registerCommand('styio.showOutput', () => outputChannel.show()),
    vscode.workspace.onDidGrantWorkspaceTrust(() =>
      Promise.all((vscode.workspace.workspaceFolders ?? []).map(addFolder))
    ),
    vscode.workspace.onDidChangeWorkspaceFolders((event) =>
      Promise.all([...event.removed.map(removeFolder), ...event.added.map(addFolder)])
    ),
    vscode.workspace.onDidChangeConfiguration((event) =>
      Promise.all(
        (vscode.workspace.workspaceFolders ?? []).map((folder) => {
          const client = clients.get(folder.uri.toString());
          if (!client) {
            return;
          }
          if (
            ['server.path', 'server.enabled', 'server.arguments'].some((setting) =>
              event.affectsConfiguration(`styio.${setting}`, folder.uri)
            )
          ) {
            return client.restart();
          }
          const changed = event.affectsConfiguration('styio.trace.server', folder.uri);
          return client.enqueue(() => client.refreshTrace(changed));
        })
      )
    ),
    outputChannel.onDidChangeLogLevel(() =>
      Promise.all(
        Array.from(clients.values(), (client) => client.enqueue(() => client.refreshTrace(false)))
      )
    )
  );

  await Promise.all((vscode.workspace.workspaceFolders ?? []).map(addFolder));
}

export async function deactivate(): Promise<void> {
  const owners = Array.from(clients.values());
  clients.clear();
  await Promise.all(owners.map((client) => client.enqueue(() => client.stop())));
}
