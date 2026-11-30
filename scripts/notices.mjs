import fs from 'node:fs';
import path from 'node:path';

// THIRD-PARTY-NOTICES.txt: every production library the package carries (bundled into the panel or copied into its node_modules), with
// its licence text, plus the vendored exporter and expression helpers. Written from package-lock.json, so it follows the lockfile exactly.

const lock = JSON.parse(fs.readFileSync('package-lock.json', 'utf8'));
const LICENSE_FILE = /^(licen[cs]e|copying)([.-][a-z0-9.-]+)?$/i;

function licenseText(dir) {
  const file = fs.existsSync(dir) ? fs.readdirSync(dir).find((f) => LICENSE_FILE.test(f)) : undefined;
  return file ? fs.readFileSync(path.join(dir, file), 'utf8').trim() : null;
}

const entries = new Map();
for (const [key, info] of Object.entries(lock.packages)) {
  if (!key || info.dev || info.devOptional) continue;
  const name = info.name ?? key.slice(key.lastIndexOf('node_modules/') + 'node_modules/'.length);
  const id = name + '@' + info.version;
  if (!entries.has(id)) entries.set(id, { name, version: info.version, license: info.license ?? 'see text', text: licenseText(key) });
}

const vendored = [
  { name: 'Bodymovin exporter (modified, see src/vendor/NOTES.md)', dir: 'src/vendor/bodymovin-exporter' },
  { name: 'Bodymovin expression helpers', dir: 'src/vendor/bodymovin-expressions' },
];

const missing = [...entries.values()].filter((e) => !e.text).map((e) => e.name + '@' + e.version);
const parts = [
  'Blitframe for After Effects includes the following third-party software.',
  ...vendored.map((v) => `${v.name}\n${'-'.repeat(v.name.length)}\n${licenseText(v.dir) ?? fail('no licence in ' + v.dir)}`),
  ...[...entries.values()]
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((e) => `${e.name} ${e.version} (${e.license})\n${'-'.repeat(e.name.length + e.version.length + 1)}\n${e.text ?? 'Licence: ' + e.license}`),
];

function fail(message) {
  console.error('notices: ' + message);
  process.exit(1);
}

fs.writeFileSync('THIRD-PARTY-NOTICES.txt', parts.join('\n\n\n') + '\n');
console.log(
  `notices: ${entries.size + vendored.length} entries` + (missing.length ? `; no licence file, licence id only: ${missing.join(', ')}` : ''),
);
