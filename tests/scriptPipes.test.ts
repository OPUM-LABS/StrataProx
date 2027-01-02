// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

/// <reference types="node" />
import { spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'; // prettier-ignore
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { renderJoinScript } from '../src/engine/joinScript.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { allNodes } from '../src/engine/networkRenderer.ts';
import { cleanConfig } from './helpers.ts';

/**
 * A script with `pipefail` must not look through the output of a command with something that
 * stops at the first hit (`cmd | grep -q x`). If the command still writes then, it is cut off and
 * the whole counts as failed: the script ends without a word, or takes a “yes” for a “no”. How
 * often depends on the computer. `grep … > /dev/null` is no way out, as GNU grep stops there, too.
 * Instead: `grep -q x <<< "$(cmd)"`, and awk without `exit`.
 */
const EARLY = [
  /[^|]\|\s*grep\s+-[a-zA-Z]*q/,
  /[^|]\|\s*grep\b[^|]*>\s*\/dev\/null/,
  /[^|]\|\s*grep\s+(-[a-zA-Z]+\s+)*-[a-zA-Z]*m\s*\d/,
  /[^|]\|\s*awk\b.*\bexit\b/,
];
/** Whose commands run with `pipefail` although the file does not set it itself. */
const ALSO = ['guestGuide.ts', 'netback.ts', 'accessRestore.ts'];

const dir = mkdtempSync(join(tmpdir(), 'strataprox-pipes-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe('scripts that stop at an error', () => {
  it('never cut off a command they look through', () => {
    const at = 'src/engine';
    const files = readdirSync(at).filter(
      (f) => ALSO.includes(f) || /set -\w+ pipefail/.test(f.endsWith('.ts') ? readFileSync(join(at, f), 'utf8') : ''), // prettier-ignore
    );
    expect(files.length).toBeGreaterThan(8);
    const wrong = files.flatMap((f) =>
      readFileSync(join(at, f), 'utf8')
        .split('\n')
        // What fails does not matter there.
        .filter((l) => EARLY.some((x) => x.test(l)) && !l.includes('|| true'))
        .map((l) => `${f}: ${l.trim()}`),
    );
    expect(wrong).toEqual([]);
  });

  it('see that a server is in the cluster, however slowly pvecm answers', () => {
    const config = cleanConfig();
    const node = allNodes(config)[1]!;
    const bin = join(dir, 'bin');
    mkdirSync(bin);
    const stub = (name: string, body: string) => {
      writeFileSync(join(bin, name), `#!/bin/bash\n${body}\n`);
      chmodSync(join(bin, name), 0o755);
    };
    stub('hostname', `echo ${node.hostname}`);
    const lines = [`Name:             ${config.cluster.clusterName}`, 'Quorate:          Yes', 'Votes: 2']; // prettier-ignore
    stub('pvecm', lines.map((l) => `echo "${l}"`).join('; sleep 0.1; '));
    stub('sleep', 'exec /bin/sleep "$1"');
    const r = spawnSync('bash', [], {
      input: renderJoinScript(config, planNetwork(config), node, 'ssh-ed25519 AAAA'),
      encoding: 'utf8',
      env: { ...process.env, PATH: `${bin}:${process.env.PATH}`, STRATAPROX_ROOT: dir },
      timeout: 20_000,
    });
    expect([r.status, r.stderr]).toEqual([0, '']);
    expect(r.stdout.split('\n')[0]).toContain('Waiting');
    expect(r.stdout).toContain(node.hostname);
  });
});
