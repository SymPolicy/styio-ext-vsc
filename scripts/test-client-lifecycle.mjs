import assert from 'node:assert/strict';
import Module, { createRequire } from 'node:module';
import test from 'node:test';

const require = createRequire(import.meta.url);

test('workspace client lifecycle', async (t) => {
  const folders = ['left', 'right'].map((name, index) => ({
    name,
    index,
    uri: { fsPath: name, toString: () => name }
  }));
  const [left, right] = folders;
  const commands = new Map();
  const calls = [];
  const errors = [];
  const watched = new Set();
  let failStart;
  const launches = new Map();
  const settings = new Map([['server.path', process.execPath]]);
  settings.set('left:server.path', import.meta.filename);
  settings.set('left:server.arguments', ['--fixture']);
  let changed;
  let foldersChanged;
  let grantTrust;
  let stopping;
  const fire = (setting, scope) =>
    changed({
      affectsConfiguration: (key, uri) =>
        `styio.${setting}` === key && (!scope || scope.uri === uri)
    });
  const channel = {
    logLevel: 3,
    onDidChangeLogLevel() {},
    appendLine() {},
    error(message) {
      errors.push(message);
    }
  };
  const vscode = {
    commands: { registerCommand: (id, fn) => commands.set(id, fn) },
    window: {
      createOutputChannel: () => channel,
      showOpenDialog: () => [{ fsPath: import.meta.filename }]
    },
    workspace: {
      workspaceFolders: folders,
      isTrusted: false,
      onDidGrantWorkspaceTrust(fn) {
        grantTrust = fn;
      },
      onDidChangeWorkspaceFolders(fn) {
        foldersChanged = fn;
      },
      onDidChangeConfiguration(fn) {
        changed = fn;
      },
      getConfiguration(section, uri) {
        assert.ok(vscode.workspace.isTrusted, 'Restricted Mode must not read server settings');
        assert.equal(section, 'styio');
        return {
          get: (key, fallback) => settings.get(`${uri}:${key}`) ?? settings.get(key) ?? fallback,
          async update(key, value) {
            settings.set(key, value);
            await fire(key);
          }
        };
      },
      createFileSystemWatcher({ folder, pattern }) {
        assert.equal(pattern, '**/*.{styio,io}');
        assert.ok(!watched.has(folder.name));
        watched.add(folder.name);
        return { dispose: () => watched.delete(folder.name) };
      }
    },
    ConfigurationTarget: { Global: 1 },
    RelativePattern: class {
      constructor(folder, pattern) {
        this.folder = folder;
        this.pattern = pattern;
      }
    },
    LogLevel: { Trace: 1 }
  };

  class LanguageClient {
    constructor(_id, _name, server, options) {
      this.folder = options.workspaceFolder.name;
      launches.set(this.folder, server);
    }
    onDidChangeState() {}
    isRunning() {
      return true;
    }
    async start() {
      calls.push(`start:${this.folder}`);
      if (this.folder === failStart) throw new Error('fixture failed to start');
    }
    async stop() {
      calls.push(`stop:${this.folder}`);
      await stopping?.promise;
    }
    async setTrace(value) {
      calls.push(`trace:${this.folder}:${value}`);
    }
    async sendNotification(method, { value }) {
      calls.push(`${method}:${this.folder}:${value}`);
    }
  }
  const load = Module._load;
  Module._load = function (request, ...args) {
    if (request === 'vscode') return vscode;
    if (request === 'vscode-languageclient/node') {
      return {
        LanguageClient,
        TransportKind: { stdio: 0 },
        Trace: {
          Off: 0,
          Messages: 1,
          Verbose: 2,
          toString: (n) => ['off', 'messages', 'verbose'][n]
        }
      };
    }
    return load.call(this, request, ...args);
  };
  let extension;
  try {
    extension = require('../out/src/extension.js');
  } finally {
    Module._load = load;
  }
  await extension.activate({ subscriptions: [] });
  t.after(() => extension.deactivate());
  await t.test('Restricted Mode never starts a folder-selected executable', async () => {
    await commands.get('styio.restartLanguageServer')();
    await fire('server.path', left);
    assert.deepEqual(calls, []);
    assert.equal(launches.size, 0);
  });
  await t.test(
    'granting trust starts the configured clients with folder-scoped settings',
    async () => {
      vscode.workspace.isTrusted = true;
      await grantTrust();
      assert.deepEqual(calls.sort(), ['start:left', 'start:right']);
      assert.equal(launches.get('left').command, import.meta.filename);
      assert.deepEqual(launches.get('left').args, ['--fixture']);
      assert.equal(launches.get('right').command, process.execPath);
    }
  );
  await t.test('selecting a binary restarts each affected folder once', async () => {
    calls.length = 0;
    await commands.get('styio.selectLanguageServer')();
    assert.deepEqual(
      calls.filter((c) => c.endsWith(':left')),
      ['stop:left', 'start:left']
    );
    assert.deepEqual(
      calls.filter((c) => c.endsWith(':right')),
      ['stop:right', 'start:right']
    );
  });
  await t.test('a folder setting restarts only that folder', async () => {
    calls.length = 0;
    await fire('server.path', right);
    assert.deepEqual(calls, ['stop:right', 'start:right']);
  });
  await t.test('a failed folder can recover without interrupting its neighbor', async () => {
    calls.length = 0;
    failStart = 'right';
    await fire('server.path', right);
    assert.deepEqual([...watched], ['left']);
    assert.match(errors.at(-1), /right.*fixture failed to start/);
    failStart = undefined;
    await fire('server.path', right);
    assert.deepEqual(calls, ['stop:right', 'start:right', 'start:right']);
    assert.deepEqual([...watched], ['left', 'right']);
  });
  await t.test('disabling one folder stops its watcher until enabled again', async () => {
    calls.length = 0;
    settings.set('right:server.enabled', false);
    await fire('server.enabled', right);
    assert.deepEqual([...watched], ['left']);
    settings.set('right:server.enabled', true);
    await fire('server.enabled', right);
    assert.deepEqual(calls, ['stop:right', 'start:right']);
  });
  await t.test('trace changes update the live connection without restarting it', async () => {
    calls.length = 0;
    settings.set('left:trace.server', 'verbose');
    await fire('trace.server', left);
    assert.deepEqual(calls, ['trace:left:2', '$/setTrace:left:verbose']);
    settings.set('left:trace.server', 'off');
    await fire('trace.server', left);
    assert.deepEqual(calls.slice(2), ['trace:left:0', '$/setTrace:left:off']);
  });
  await t.test('overlapping restart requests finish in order', async () => {
    calls.length = 0;
    stopping = Promise.withResolvers();
    const first = fire('server.path', left);
    const second = fire('server.arguments', left);
    await Promise.resolve();
    assert.deepEqual(calls, ['stop:left']);
    stopping.resolve();
    await Promise.all([first, second]);
    assert.deepEqual(calls, ['stop:left', 'start:left', 'stop:left', 'start:left']);
  });
  await t.test('manual restart does not resurrect a folder being removed', async () => {
    calls.length = 0;
    folders.pop();
    const removed = foldersChanged({ removed: [right], added: [] });
    await commands.get('styio.restartLanguageServer')();
    await removed;
    assert.deepEqual([...watched], ['left']);
    assert.deepEqual(
      calls.filter((call) => call.endsWith(':right')),
      ['stop:right']
    );
  });
});
