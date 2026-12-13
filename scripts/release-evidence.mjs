import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const artifactName = 'styio-language-support.vsix';
const artifact = `dist/${artifactName}`;
const receipt = `${artifact}.sha256`;

export function releaseEvidencePath({ version }) {
  if (!/^\d+\.\d+\.\d+$/.test(version)) {
    throw new Error('Invalid release evidence version');
  }
  return `docs/specs/RELEASE-EVIDENCE-${version}.md`;
}

export function verifyInstalledExtension(listing, { publisher, name, version }) {
  const expected = `${publisher}.${name}@${version}`.toLowerCase();
  if (!listing.split(/\r?\n/).some((line) => line.trim().toLowerCase() === expected)) {
    throw new Error(`Installed extension list did not include ${expected}`);
  }
  return expected;
}

function checksumLine(root) {
  const digest = createHash('sha256')
    .update(readFileSync(join(root, artifact)))
    .digest('hex');
  return `${digest}  ${artifactName}\n`;
}

export function recordReleaseEvidence(root) {
  writeFileSync(join(root, receipt), checksumLine(root));
}

export function verifyReleaseEvidence(root, strict) {
  const hasArtifact = existsSync(join(root, artifact));
  const hasReceipt = existsSync(join(root, receipt));
  if (!strict && !hasArtifact && !hasReceipt) {
    return;
  }
  if (!hasArtifact || !hasReceipt) {
    throw new Error(
      `${hasArtifact ? receipt : artifact}: missing release evidence; run npm run package:vsix`
    );
  }
  if (readFileSync(join(root, receipt), 'utf8') !== checksumLine(root)) {
    throw new Error(`${receipt}: recorded SHA256 does not match ${artifact}`);
  }
}

if (import.meta.main) {
  recordReleaseEvidence(process.cwd());
  console.log(`Recorded SHA256 in ${receipt}`);
}
