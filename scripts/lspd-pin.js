const fs = require('node:fs');

const pin = fs.readFileSync(require.resolve('../.github/styio-lspd.sha'), 'utf8');
if (!/^[a-f0-9]{40}\n?$/u.test(pin)) {
  throw new Error('Expected a single full commit SHA in .github/styio-lspd.sha');
}
const ref = pin.trim();
if (require.main === module) {
  console.log(`ref=${ref}`);
}
module.exports = ref;
