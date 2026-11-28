import { describe, expect, it } from 'vitest';
import { execFileSync } from 'node:child_process';
import { chmodSync, existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const SCRIPT = resolve(import.meta.dirname, '..', 'scripts', 'deploy-main.sh');
const git = (cwd: string, ...args: string[]): string =>
  execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', '-c', 'init.defaultBranch=main', ...args], {
    cwd,
    encoding: 'utf8',
  }).trim();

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
  const run = () =>
    execFileSync('bash', [SCRIPT], { cwd: work, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, PATH: `${bin}:${process.env.PATH}` } });
  const commitAndPush = (content: string) => {
    writeFileSync(join(s.work, 'f'), content);
    git(s.work, 'commit', '-qam', content);
    git(s.work, 'push', '-q', 'origin', 'HEAD:main');
  };
  const s = { work, log, run, commitAndPush };
  return s;
}

describe('deploy-main.sh', () => {
  it('deploys when HEAD is the tip of main', () => {
    const s = setup();
    expect(s.run()).toMatch(/Deploying .* \(main\)/);
    expect(readFileSync(s.log, 'utf8')).toMatch(/wrangler@4\.161\.0 deploy/);
  });

  it('still deploys (never skips) when main advanced during the run', () => {
    const s = setup();
    const built = git(s.work, 'rev-parse', 'HEAD');
    s.commitAndPush('2'); // main moves on …
    git(s.work, 'checkout', '-q', built); // … while this run built the older tip
    const out = s.run();
    expect(out).toMatch(/main advanced/);
    expect(readFileSync(s.log, 'utf8')).toMatch(/deploy/);
  });

  it('works from a shallow checkout (as in GitHub Actions) when main advanced', () => {
    const s = setup();
    const originUrl = `file://${git(s.work, 'remote', 'get-url', 'origin')}`;
    const shallow = join(s.work, '..', 'shallow');
    git(join(s.work, '..'), 'clone', '-q', '--depth', '1', '--branch', 'main', originUrl, shallow);
    s.commitAndPush('3'); // main advances after the shallow checkout
    const out = execFileSync('bash', [SCRIPT], {
      cwd: shallow,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, PATH: `${join(s.work, '..', 'bin')}:${process.env.PATH}` },
    });
    expect(out).toMatch(/main advanced/);
    expect(readFileSync(s.log, 'utf8')).toMatch(/deploy/);
  });

  it('refuses to deploy a commit that is not on main', () => {
    const s = setup();
    git(s.work, 'checkout', '-q', '-b', 'side');
    writeFileSync(join(s.work, 'f'), 'x');
    git(s.work, 'commit', '-qam', 'side');
    expect(() => s.run()).toThrow();
    expect(existsSync(s.log)).toBe(false);
  });
});
