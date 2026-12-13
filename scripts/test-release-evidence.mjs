import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import {
  recordReleaseEvidence,
  releaseEvidencePath,
  verifyInstalledExtension,
  verifyReleaseEvidence
} from './release-evidence.mjs';

test('release evidence and installation checks follow the manifest version', () => {
  const pkg = { publisher: 'Example', name: 'language', version: '2.14.6' };
  assert.equal(releaseEvidencePath(pkg), 'docs/specs/RELEASE-EVIDENCE-2.14.6.md');
  assert.throws(() => releaseEvidencePath({ version: '../other' }), /Invalid release/);
  assert.equal(
    verifyInstalledExtension('another.tool@1.0.0\r\nEXAMPLE.language@2.14.6\r\n', pkg),
    'example.language@2.14.6'
  );
  for (const line of [
    'example.language@2.14.60',
    'example.language@2.14.5',
    'xexample.language@2.14.6'
  ]) {
    assert.throws(() => verifyInstalledExtension(line, pkg), /did not include/);
  }
});

test('release evidence binds the packaged VSIX bytes', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'styio-release-evidence-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const dir = join(root, 'dist');
  const artifact = join(dir, 'styio-language-support.vsix');
  const receipt = `${artifact}.sha256`;

  assert.doesNotThrow(() => verifyReleaseEvidence(root, false));
  assert.throws(() => verifyReleaseEvidence(root, true), /vsix: missing release evidence/);

  mkdirSync(dir);
  writeFileSync(artifact, 'packaged VSIX bytes');
  assert.throws(() => verifyReleaseEvidence(root, true), /sha256: missing release evidence/);
  recordReleaseEvidence(root);
  assert.doesNotThrow(() => verifyReleaseEvidence(root, true));

  writeFileSync(artifact, 'replaced VSIX bytes');
  assert.throws(() => verifyReleaseEvidence(root, true), /recorded SHA256 does not match/);
  recordReleaseEvidence(root);
  assert.doesNotThrow(() => verifyReleaseEvidence(root, true));

  writeFileSync(receipt, 'not a checksum');
  assert.throws(() => verifyReleaseEvidence(root, true), /recorded SHA256 does not match/);
});
