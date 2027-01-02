// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

/// <reference types="node" />
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { Deployments, LEGACY } from '../service/deployments.ts';
import { Projects } from '../service/projects.ts';
import { createDefaultProject } from '../src/model/defaults.ts';
import { serializeProject } from '../src/model/projectFile.ts';

const PASS = 'a passphrase long enough';

/** One deployment per project (PLAN.md v2.0 item 5). */
describe('the deployments of the projects', { timeout: 30_000 }, () => {
  // Short: the key agent's socket lies in a deployment's folder.
  const dir = mkdtempSync('/tmp/spx-');
  afterAll(() => rmSync(dir, { recursive: true, force: true }));
  const data = join(dir, 'data');
  const projects = new Projects(data);
  const save = (edit: (p: ReturnType<typeof createDefaultProject>) => void = () => {}) => {
    const p = createDefaultProject();
    edit(p);
    const id = crypto.randomUUID();
    projects.save(id, null, serializeProject(p));
    return id;
  };
  const one = save();
  const same = save((p) => (p.config.meta.name = 'Same servers'));
  const other = save((p) => {
    p.config.meta.name = 'Other servers';
    p.config.network.naming.start = 11;
    p.config.network.addressing.firstHostId = 21;
  });
  let all: Deployments;

  it('moves the one deployment of before into the folder of its project', () => {
    // As the service left it: everything right in deploy/.
    const root = join(data, 'deploy');
    mkdirSync(join(root, 'logs'), { recursive: true });
    writeFileSync(join(root, 'logs', '1.log'), 'old output');
    writeFileSync(join(root, 'key.pub'), 'ssh-ed25519 AAAA old\n');
    writeFileSync(
      join(root, 'deployment.json'),
      JSON.stringify({
        version: 1,
        project: 'Gone project',
        cluster: 'old',
        createdAt: '2026-12-21T10:41:08.000Z',
        publicKey: 'ssh-ed25519 AAAA old',
        sealed: {},
        runs: [],
        servers: [{ index: 1, hostname: 'old1', address: '192.0.2.50', hostKey: '' }],
      }),
    );
    all = new Deployments(data, () => {}, { projects });
    expect(existsSync(join(root, 'deployment.json'))).toBe(false);
    expect(readFileSync(join(root, LEGACY, 'logs', '1.log'), 'utf8')).toBe('old output');
    expect(all.list()).toEqual([
      {
        projectId: LEGACY,
        project: 'Gone project',
        createdAt: '2026-12-21T10:41:08.000Z',
        open: false,
        running: 0,
        hosts: ['old1'],
      },
    ]);
    expect(all.get(one)).toBeNull();
  });

  it('gives each project its own, and never two the same servers', async () => {
    await all.create(one, '', PASS);
    await expect(all.create(one, '', PASS)).rejects.toMatchObject({ code: 'exists' });
    await expect(all.create(same, '', PASS)).rejects.toMatchObject({ code: 'overlap' });
    expect(existsSync(join(data, 'deploy', same))).toBe(false);
    await all.create(other, '', PASS);
    await expect(all.create(crypto.randomUUID(), '', PASS)).rejects.toMatchObject({
      code: 'notFound',
    });
    await expect(all.create(LEGACY, '', PASS)).rejects.toMatchObject({ code: 'input' });
    expect(all.list().map((d) => d.projectId)).toEqual(
      expect.arrayContaining([LEGACY, one, other]),
    );
    expect(
      all
        .of(one)
        .state()!
        .servers.map((s) => s.hostname),
    ).toEqual(['pve1', 'pve2', 'pve3']);
    expect(
      all
        .of(other)
        .state()!
        .servers.map((s) => s.hostname),
    ).toEqual(['pve11', 'pve12', 'pve13']);
    expect(() => all.of(same)).toThrow('notFound');
  });

  it('lets each installer ask its own deployment, by the token in its ISO', () => {
    const ask = (id: string) =>
      all.answer(
        `Bearer ${all.of(id).auto.state().token}`,
        JSON.stringify({ network_interfaces: [{ mac: 'bc:24:11:00:00:01', link: true }] }),
        'https://192.0.2.5:8443',
      );
    expect(ask(one)).toMatchObject({
      again: expect.stringContaining('Machines that asked') as string,
    });
    expect(all.of(one).auto.state().machines).toHaveLength(1);
    expect(all.of(other).auto.state().machines).toHaveLength(0);
    expect(all.answer('Bearer strataprox:wrong', '{}', 'https://x')).toEqual({ status: 401 });
    expect(all.report('{"token":"wrong"}')).toBe(false);
    expect(all.firstBoot('A'.repeat(32))).toBeNull();
  });

  it('ends one without touching the others, and survives a restart', async () => {
    expect(await all.end(LEGACY, true)).toEqual([]);
    expect(existsSync(join(data, 'deploy', LEGACY))).toBe(false);
    // No server was connected, so nothing is left on one.
    expect(await all.end(one, false)).toEqual([]);
    expect(all.get(one)).toBeNull();
    all.close();
    all = new Deployments(data, () => {}, { projects });
    expect(all.list().map((d) => d.projectId)).toEqual([other]);
    // Its servers are free again.
    await all.create(same, '', PASS);
    expect(all.list()).toHaveLength(2);
    all.close();
  });
});
