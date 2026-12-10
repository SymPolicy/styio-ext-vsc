import * as path from 'node:path';
import * as vscode from 'vscode';
import {
  DocumentSelector,
  LanguageClient,
  LanguageClientOptions,
  ServerOptions,
  State,
  Trace,
  TransportKind
} from 'vscode-languageclient/node';
import { ResolvedServer } from './serverResolver';

export interface StyioClientHandle {
  client: LanguageClient;
  watcher: vscode.FileSystemWatcher;
  refreshTrace(force: boolean): Promise<void>;
}

function normalizeGlobPath(fsPath: string): string {
  return fsPath.replace(/\\/g, '/');
}

function documentSelector(
  folder: vscode.WorkspaceFolder,
  includeUntitled: boolean
): DocumentSelector {
  const rootPattern = `${normalizeGlobPath(folder.uri.fsPath)}/**/*`;
  const filters: DocumentSelector = [
    {
      scheme: 'file',
      language: 'styio',
      pattern: rootPattern
    }
  ];

  if (includeUntitled) {
    filters.push({
      scheme: 'untitled',
      language: 'styio'
    });
  }

  return filters;
}

function traceFromSetting(value: string): Trace {
  switch (value) {
    case 'messages':
      return Trace.Messages;
    case 'verbose':
      return Trace.Verbose;
    default:
      return Trace.Off;
  }
}

export function createStyioLanguageClient(
  folder: vscode.WorkspaceFolder,
  server: ResolvedServer,
  outputChannel: vscode.LogOutputChannel,
  includeUntitled: boolean
): StyioClientHandle {
  const configuration = vscode.workspace.getConfiguration('styio', folder.uri);
  const extraArguments = configuration.get<string[]>('server.arguments', []);

  const serverOptions: ServerOptions = {
    command: server.command,
    transport: TransportKind.stdio,
    args: extraArguments,
    options: {
      cwd: folder.uri.fsPath,
      env: process.env,
      shell: server.shell
    }
  };

  const watcher = vscode.workspace.createFileSystemWatcher(
    new vscode.RelativePattern(folder, '**/*.{styio,syo}')
  );
  const clientOptions: LanguageClientOptions = {
    workspaceFolder: folder,
    documentSelector: documentSelector(folder, includeUntitled),
    outputChannel,
    traceOutputChannel: outputChannel,
    synchronize: { fileEvents: watcher }
  };

  const client = new LanguageClient(
    `styio-${folder.index}`,
    `Styio Language Server (${path.basename(folder.uri.fsPath)})`,
    serverOptions,
    clientOptions
  );

  client.onDidChangeState((event) => {
    if (event.newState === State.Running) {
      outputChannel.appendLine(
        `Styio language server started for ${folder.name} from ${server.source}: ${server.command}`
      );
    }
  });

  return {
    client,
    watcher,
    async refreshTrace(force) {
      // languageclient resets trace from the unscoped client ID on configuration
      // and channel-level events. Reapply the folder override after that reset.
      const trace = traceFromSetting(
        vscode.workspace.getConfiguration('styio', folder.uri).get<string>('trace.server', 'off')
      );
      if (force || trace !== Trace.Off || outputChannel.logLevel === vscode.LogLevel.Trace) {
        await client.setTrace(trace);
        // Sending on a stopped LanguageClient would implicitly start it.
        if (client.isRunning()) {
          await client.sendNotification('$/setTrace', { value: Trace.toString(trace) });
        }
      }
    }
  };
}
