// Runs a take's script as `node` would, for `rostrum film` and `rostrum rehearse`.
// - The project's .env is read if there is one, so a take's credentials need no flag.
// - A rehearsal is asked for through the environment, which open() and film() read.
// - A step that fails is told without a stack trace (failed.mjs).
// - Gives the script's exit status and the directories of the takes it filmed.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const failed = new URL('./failed.mjs', import.meta.url).href;

export function run(script, given = [], { rehearse = false, cwd = process.cwd() } = {}) {
  if (!existsSync(join(cwd, script)) && !existsSync(script)) throw new Error(`${script} is not a file: give the take's script`);
  const told = mkdtempSync(join(tmpdir(), 'rostrum-run-')), takes = join(told, 'takes'), { ROSTRUM_REHEARSE, ROSTRUM_TAKES, ...env } = process.env;
  try {
    const { status } = spawnSync(process.execPath, ['--import', failed, ...(existsSync(join(cwd, '.env')) ? ['--env-file=.env'] : []), script, ...given], { cwd, stdio: 'inherit', env: { ...env, ...(rehearse ? { ROSTRUM_REHEARSE: '1' } : { ROSTRUM_TAKES: takes }) } });
    return { status: status ?? 1, dirs: existsSync(takes) ? [...new Set(readFileSync(takes, 'utf8').split('\n').filter(Boolean))] : [] };
  } finally { rmSync(told, { recursive: true, force: true }); }
}
