import { readFileSync } from 'node:fs';

// Every package npm ci installs must come from the npm registry with an integrity hash: no git, tarball or other registry sources.
const { packages } = JSON.parse(readFileSync('package-lock.json', 'utf8'));
const foreign = Object.entries(packages).filter(
  ([name, entry]) => name && !entry.link && !entry.inBundle && !(entry.resolved?.startsWith('https://registry.npmjs.org/') && entry.integrity),
);
if (foreign.length > 0) {
  console.error('package-lock.json has packages from outside the npm registry or without an integrity hash:');
  for (const [name, entry] of foreign) console.error(`  ${name} ${entry.resolved ?? '(no source)'}`);
  process.exit(1);
}
