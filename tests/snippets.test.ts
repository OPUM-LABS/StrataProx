// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { filledText, fillSnippet, looksSecret, needsServer, PLACEHOLDERS, planValues, snippetParts, wantedOf } from '../src/engine/snippets.ts'; // prettier-ignore
import { tagsFrom } from '../src/lib/snippetTypes.ts';
import { cleanConfig } from './helpers.ts';

const values = (change: (c: ReturnType<typeof cleanConfig>) => void = () => {}, node = 1) => {
  const c = cleanConfig();
  change(c);
  return planValues(c, planNetwork(c), node, '2026-12-28');
};
const fill = (text: string, v = values(), given: Record<string, string> = {}) =>
  filledText(fillSnippet(text, v, given));

describe('placeholders', () => {
  it('become what the plan says, for the chosen server', () => {
    const c = cleanConfig();
    const v = values(undefined, 2);
    expect(fill('ssh root@{server-ip} # {server}', v)).toMatch(/^ssh root@\d+\.\d+\.\d+\.\d+ # \S*2$/); // prettier-ignore
    expect(v['server-ip']).not.toBe(values()['server-ip']);
    expect(v.servers.split(' ')).toHaveLength(c.cluster.nodeCount);
    expect(fill('{gateway} {domain} {today}')).toBe(
      `${c.network.addressing.gateway} ${c.network.addressing.domain} 2026-12-28`,
    );
  });

  it('leaves the braces of a script alone', () => {
    for (const text of [
      'echo ${server} ${domain:-x}',
      `awk '{print $1}' {a,b} {print} {}`,
      'jq "{name: .server}"',
      '{Server} {server ip} {unknown-name}',
      'find . -exec rm {} \\;',
    ]) {
      expect(snippetParts(text), text).toEqual([{ kind: 'text', text }]);
      expect(fill(text)).toBe(text);
    }
  });

  it('asks for the rest, each once, also for what the plan does not have', () => {
    const text = 'qm start {?VM ID} && qm status {?VM ID}; ping {backup-server}; {? }';
    const v = values((c) => {
      c.backup.solution = 'none';
    });
    expect(wantedOf(text, v)).toEqual([
      { kind: 'ask', name: 'VM ID' },
      { kind: 'plan', name: 'backup-server' },
    ]);
    expect(fill(text, v)).toBe(text);
    expect(fill(text, v, { '{?VM ID}': ' 100 ', '{backup-server}': '192.0.2.9' })).toBe(
      'qm start 100 && qm status 100; ping 192.0.2.9; {? }',
    );
    // Pasted with a line break, it does not become a command of its own.
    expect(fill('echo {?a}', v, { '{?a}': 'x\nrm -rf /' })).toBe('echo x rm -rf /');
  });

  it('knows when a server has to be chosen', () => {
    expect([needsServer('a {server}'), needsServer('a {servers} {cluster}')]).toEqual([
      true,
      false,
    ]);
  });

  it('puts nothing in twice: a value that looks like a placeholder stays one', () => {
    expect(fill('{?a}', values(), { '{?a}': '{domain}' })).toBe('{domain}');
  });

  it('has a value for each, or says that there is none', () => {
    const v = values();
    expect(Object.keys(v).sort()).toEqual([...PLACEHOLDERS].sort());
    const single = values((c) => {
      c.cluster.deployment = 'standalone';
    });
    expect(single.cluster).toBe('');
  });
});

describe('passwords', () => {
  it('are noticed', () => {
    for (const text of [
      'mysql --password hunter2x',
      'PASSWORD=hunter2x ./run',
      'token: abcdef123456',
      'curl https://admin:hunter2@nas.example.com/',
      '-----BEGIN OPENSSH PRIVATE KEY-----',
      'curl -H "Authorization: PVEAPIToken=root@pam!x=12345678-1234-1234-1234-123456789012"',
    ])
      expect(looksSecret(text), text).toBe(true);
  });
  it('are not seen where there is none', () => {
    for (const text of [
      'pveum passwd admin@pve',
      'read -s PASSWORD; run --password "$PASSWORD"',
      'run --password {?Password}',
      'PASS=$(cat /root/x)',
      'token=/etc/token',
      'curl https://{server-ip}:8006/api2/json',
      'pvesm add pbs x --password',
    ])
      expect(looksSecret(text), text).toBe(false);
  });
  it('tags are short, each once', () => {
    expect(tagsFrom(' Ceph, updates ,ceph,, a  b ')).toEqual(['ceph', 'updates', 'a b']);
  });
});
