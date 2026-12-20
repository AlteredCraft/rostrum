// Syntax-checks every server and client module (there is no build step to catch typos).
import { spawnSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import path from 'node:path';

const roots = ['server.mjs', 'seed.mjs', 'lib', 'src', 'scripts', 'tests'];
const files = [];

function walk(entry) {
  if (/\.(m?js)$/.test(entry)) return files.push(entry);
  try {
    for (const child of readdirSync(entry)) walk(path.join(entry, child));
  } catch {
    // Not a directory.
  }
}

roots.forEach(walk);

let failed = 0;
for (const file of files) {
  const result = spawnSync(process.execPath, ['--check', file], { encoding: 'utf8' });
  if (result.status !== 0) {
    failed += 1;
    process.stderr.write(result.stderr);
  }
}

console.log(`${files.length - failed}/${files.length} modules OK`);
process.exit(failed ? 1 : 0);
