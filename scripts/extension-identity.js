const { publisher, name, version } = require('../package.json');

// The manifest must not be able to redirect release checks to another extension.
if (publisher !== 'SymPolicy' || name !== 'styio-language-support') {
  throw new Error('Unexpected Marketplace publisher or extension name');
}
if (typeof version !== 'string' || !/^\d+\.\d+\.\d+$/u.test(version)) {
  throw new Error('Expected a stable extension version');
}

const extensionId = `${publisher}.${name}`;
const installedId = `${extensionId}@${version}`;

function verifyInstalledExtension(list) {
  const found = list
    .split(/\r?\n/u)
    .some((line) => line.trim().toLowerCase() === installedId.toLowerCase());
  if (!found) {
    throw new Error(`Installed extension list did not include ${installedId}`);
  }
  return installedId;
}

module.exports = { publisher, name, extensionId, verifyInstalledExtension };
