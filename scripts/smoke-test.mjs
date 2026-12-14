#!/usr/bin/env node

import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath, URL } from 'node:url';
import testElectron from '@vscode/test-electron';
import identity from './extension-identity.js';

const { downloadAndUnzipVSCode, killTree, runVSCodeCommand } = testElectron;

const EXTENSION_ID = identity.extensionId.toLowerCase();
const VSIX_PATH = fileURLToPath(new URL('../dist/styio-language-support.vsix', import.meta.url));
const SAMPLE = new URL('../test/fixtures/workspace/main.styio', import.meta.url);

function log(message) {
  console.log(`[smoke] ${message}`);
}

class SmokeError extends Error {}

function fail(message) {
  throw new SmokeError(`[smoke] ${message}`);
}

async function waitFor(label, producer, predicate, timeoutMs = 45000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    const value = await producer();
    if (predicate(value)) {
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  fail(`Timed out waiting for ${label}.`);
}

function readTextFiles(root) {
  if (!fs.existsSync(root)) {
    return '';
  }

  let output = '';
  for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
    const entryPath = path.join(root, entry.name);
    if (entry.isDirectory()) {
      output += readTextFiles(entryPath);
    } else if (entry.name.endsWith('.log') || entry.name.endsWith('.txt')) {
      try {
        output += fs.readFileSync(entryPath, 'utf8');
        output += '\n';
      } catch {
        // Logs may be briefly locked while VS Code is running.
      }
    }
  }
  return output;
}

function hasLspEnvironment() {
  return Boolean(process.env.STYIO_LSPD_PATH || process.env.STYIO_NIGHTLY_ROOT);
}

function lspdPids() {
  const windows = process.platform === 'win32';
  const result = spawnSync(
    windows ? 'tasklist' : 'pgrep',
    windows ? ['/fi', 'imagename eq styio_lspd.exe', '/fo', 'csv', '/nh'] : ['-x', 'styio_lspd'],
    { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true }
  );
  return parseLspdPids(windows, result);
}

function parseLspdPids(windows, result) {
  if (!windows && result.status === 1 && !result.error) return [];
  if (result.error || result.status !== 0) fail('Language server process query failed.');
  const pids = [];
  for (const line of result.stdout.split(/\r?\n/u)) {
    if (!line.trim()) continue;
    if (windows && !line.startsWith('"')) continue; // Localized tasklist no-match message.
    const match = windows ? /^"styio_lspd\.exe","(\d+)",/iu.exec(line) : /^(\d+)$/u.exec(line);
    if (!match) fail('Unexpected language server process query output.');
    pids.push(match[1]);
  }
  return pids;
}

function stopTempProcesses(tmpRoot) {
  if (process.platform !== 'win32') {
    return;
  }

  const escapedTmp = tmpRoot.replace(/'/g, "''");
  const script = [
    '$targets = Get-CimInstance Win32_Process | Where-Object {',
    `  $_.CommandLine -like '*${escapedTmp}*'`,
    '}',
    'foreach ($target in $targets) {',
    '  Stop-Process -Id $target.ProcessId -Force -ErrorAction SilentlyContinue',
    '}'
  ].join('\n');

  try {
    execFileSync('powershell', ['-NoProfile', '-Command', script], {
      stdio: 'ignore'
    });
  } catch {
    // Best effort cleanup only.
  }
}

async function removeTempRoot(tmpRoot) {
  for (let attempt = 0; attempt < 120; attempt += 1) {
    try {
      fs.rmSync(tmpRoot, {
        recursive: true,
        force: true,
        maxRetries: 3,
        retryDelay: 250
      });
      return true;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
  }

  return false;
}

async function main() {
  log('=== Styio VS Code Extension - Marketplace Smoke Test ===');

  if (!fs.existsSync(VSIX_PATH)) {
    fail('VSIX not found. Run npm run package:vsix first.');
  }
  if (!fs.lstatSync(SAMPLE, { throwIfNoEntry: false })?.isFile()) {
    fail('Expected a regular main.styio smoke fixture.');
  }

  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'styio-smoke-'));
  const userDataDir = path.join(tmpRoot, 'user-data');
  const extensionsDir = path.join(tmpRoot, 'extensions');
  fs.mkdirSync(userDataDir, { recursive: true });
  fs.mkdirSync(extensionsDir, { recursive: true });

  let codeProcess;
  try {
    const profileArgs = [`--user-data-dir=${userDataDir}`, `--extensions-dir=${extensionsDir}`];

    // Only the copied sample, never a caller's workspace or its settings, is trusted.
    const workspace = path.join(tmpRoot, 'workspace');
    const entryFile = path.join(workspace, 'main.styio');
    fs.mkdirSync(workspace);
    fs.copyFileSync(SAMPLE, entryFile, fs.constants.COPYFILE_EXCL);

    log('Installing VSIX into clean profile...');
    await runVSCodeCommand([...profileArgs, '--install-extension', VSIX_PATH, '--force']);

    const installed = await runVSCodeCommand([
      ...profileArgs,
      '--list-extensions',
      '--show-versions'
    ]);
    try {
      identity.verifyInstalledExtension(installed.stdout);
    } catch {
      fail('Installed extension identity or version did not match.');
    }
    log('Installed extension confirmed.');

    const vscodeExecutablePath = await downloadAndUnzipVSCode();
    const existing = hasLspEnvironment() ? new Set(lspdPids()) : undefined;
    log('Launching VS Code with a Styio file...');
    codeProcess = spawn(
      vscodeExecutablePath,
      [...profileArgs, '--disable-workspace-trust', '--new-window', workspace, entryFile],
      {
        env: process.env,
        stdio: 'ignore',
        windowsHide: true
      }
    );

    await once(codeProcess, 'spawn');
    await waitFor(
      'onLanguage:styio activation log',
      () => readTextFiles(path.join(userDataDir, 'logs')),
      (logs) => {
        const normalizedLogs = logs.toLowerCase();
        return (
          normalizedLogs.includes(EXTENSION_ID) &&
          (normalizedLogs.includes("activationevent: 'onlanguage:styio'") ||
            normalizedLogs.includes("activationevent: 'api'"))
        );
      }
    );
    log('Activation log confirmed.');

    if (existing) {
      try {
        await waitFor(
          'a new styio_lspd process',
          lspdPids,
          (pids) => pids.some((pid) => !existing.has(pid)),
          30000
        );
      } catch (error) {
        const logs = readTextFiles(path.join(userDataDir, 'logs'));
        log(`Trust required: ${logs.includes('Styio language server requires workspace trust')}`);
        log(`Server missing: ${logs.includes('Styio language server was not found')}`);
        log(`Server reached running: ${logs.includes('Styio language server started for')}`);
        throw error;
      }
      log('styio_lspd process confirmed.');
    } else {
      log('STYIO_LSPD_PATH/STYIO_NIGHTLY_ROOT not set; skipped LSP process check.');
    }

    log('=== Smoke test completed successfully ===');
  } finally {
    if (codeProcess?.pid) {
      try {
        await killTree(codeProcess.pid, true);
      } catch {
        codeProcess.kill();
      }
    }
    stopTempProcesses(tmpRoot);
    if (await removeTempRoot(tmpRoot)) {
      log('Cleaned up temporary profile.');
    } else {
      log('Warning: temporary profile is still locked.');
    }
  }
}

await main().catch((error) => {
  console.error(error instanceof SmokeError ? error.message : '[smoke] Smoke command failed.');
  process.exitCode = 1;
});
