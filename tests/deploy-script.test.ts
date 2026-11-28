import { describe, expect, it } from 'vitest';
import { execFileSync } from 'node:child_process';
import { chmodSync, mkdtempSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const SCRIPT = resolve(import.meta.dirname, '..', 'scripts', 'deploy-if-fresh.sh');
const git = (cwd: string, ...args: string[]) =>
  execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', '-c', 'init.defaultBranch=main', ...args], { cwd, encoding: 'utf8' }).trim();

/** origin (bare) with one commit on main, a clone, and a fake `npx` that records calls. */
function setup() {
  const root = mkdtempSync(join(tmpdir(), 'deploy-'));
  const origin = join(root, 'origin.git');
  const work = join(root, 'work');
  git(root, 'init', '--bare', origin);
  git(root, 'clone', '-q', origin, work);
  writeFileSync(join(work, 'f'), '1');
  git(work, 'add', 'f');
  git(work, 'commit', '-qm', 'a');
  git(work, 'push', '-q', 'origin', 'HEAD:main');
  const bin = join(root, 'bin');
  execFileSync('mkdir', [bin]);
  const log = join(root, 'npx.log');
  writeFileSync(join(bin, 'npx'), `#!/usr/bin/env bash\necho "$@" >> ${JSON.stringify(log)}\n`);
  chmodSync(join(bin, 'npx'), 0o755);
  const run = (sha: string) =>
    execFileSync('bash', [SCRIPT, sha], { cwd: work, encoding: 'utf8', env: { ...process.env, PATH: `${bin}:${process.env.PATH}` } });
  return { work, log, run, head: () => git(work, 'rev-parse', 'HEAD') };
}

describe('deploy-if-fresh.sh', () => {
  it('deploys when the built commit is the tip of main', () => {
    const s = setup();
    const out = s.run(s.head());
    expect(out).toMatch(/Deploying/);
    expect(readFileSync(s.log, 'utf8')).toMatch(/wrangler@4\.161\.0 deploy/);
  });

  it('skips an older build after main has moved on', () => {
    const s = setup();
    const old = s.head();
    writeFileSync(join(s.work, 'f'), '2');
    git(s.work, 'commit', '-qam', 'b');
    git(s.work, 'push', '-q', 'origin', 'HEAD:main');
    const out = s.run(old);
    expect(out).toMatch(/skipping deploy of older build/);
    expect(existsSync(s.log)).toBe(false);
  });
});
