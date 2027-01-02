// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { importCluster } from '../src/engine/clusterImport.ts';
import { answerOf, openQuestions } from '../src/engine/confirm.ts';
import { createDefaultProject } from '../src/model/defaults.ts';
import { fakeCluster, type Raw } from './clusterFixture.ts';

const run = (change: (r: Raw, i: number) => void = () => {}) => {
  const raw = fakeCluster();
  raw.forEach(change);
  const r = importCluster(raw as never, createDefaultProject());
  if (!r.ok) throw new Error(r.error);
  const texts = (state: string) => r.lines.filter((l) => l.state === state).map((l) => l.text);
  return { config: r.project.config, texts };
};

describe('settings an import takes over', () => {
  it('names what an older script did not read', () => {
    const { texts, config } = run();
    const left = texts('missing').find((t) => t.startsWith('Not read: '));
    expect(left).toBe('Not read: admin accounts, certificates, notifications, UPS.');
    expect(openQuestions(config)).toEqual(
      expect.arrayContaining(['accounts', 'certificate', 'syslog', 'alerts']),
    );
  });

  it('answers the questions about what it read, also when there is nothing', () => {
    const { config, texts } = run((r) => {
      Object.assign(r.cluster, { admins: 'root@pam', adminSources: '', metrics: '' });
      r.cluster.notifications = '';
      r.operations = { ...r.operations, certificate: 'self-signed', logServers: '' };
    });
    expect(config.security).toMatchObject({ admins: [], certificate: 'self-signed' });
    expect(texts('found')).toContain('Only root manages the cluster');
    expect(answerOf(config, 'certificate')).toBe('no');
    expect(answerOf(config, 'syslog')).toBe('no');
    expect(answerOf(config, 'alerts')).toBe('no');
    const open = openQuestions(config);
    for (const id of ['accounts', 'certificate', 'syslog', 'alerts'])
      expect(open).not.toContain(id);
  });

  it('keeps everybody with an account of their own, also from two realms', () => {
    const { config, texts } = run((r) => {
      r.cluster.admins = 'alice@corp\nbob@corp\ncarol@pve\ndave@pam\nroot@pam';
    });
    expect(config.security).toMatchObject({
      admins: ['alice', 'bob', 'carol'],
      realm: 'corp',
      about: { carol: { realm: 'pve' } },
    });
    expect(texts('unclear').join()).toContain('dave@pam');
    expect(texts('unclear').join()).not.toContain('carol');
    expect(texts('unclear').join()).not.toContain('root@pam');
  });

  it('says when the servers differ in their certificate', () => {
    const { config, texts } = run((r, i) => {
      r.operations = { ...r.operations, certificate: i === 0 ? 'self-signed' : 'custom' };
    });
    expect(config.security.certificate).toBe('custom');
    expect(texts('unclear').join()).toContain('an uploaded one');
  });

  it('knows encrypted Ceph disks and cards in guests', () => {
    expect(run().config.security.osdEncryption).toBe(false);
    const { config } = run((r) => {
      for (const d of r.storage.disks.blockdevices)
        for (const c of d.children ?? [])
          if (c.name.startsWith('ceph--')) {
            c.fstype = 'crypto_LUKS';
            c.children = [{ name: 'osd', type: 'crypt', fstype: 'ceph_bluestore' }];
          }
      r.guestConfigs = r.guestConfigs.replace(
        'onboot: 1',
        'onboot: 1\nhostpci0: 0000:01:00,pcie=1',
      );
    });
    expect(config.security.osdEncryption).toBe(true);
    expect(answerOf(config, 'diskEncryption')).toBe('yes');
    expect(config.backup.features.gpuPassthrough).toBe(true);
  });

  it('takes the part of the datastore that the backups go to', () => {
    const { config, texts } = run((r) => {
      r.storage.storageCfg = r.storage.storageCfg.replace(/^pbs: \S+\n/m, (l: string) => `${l}\tnamespace sites/north\n`); // prettier-ignore
    });
    expect(config.backup.pbsNamespace).toBe('sites/north');
    expect(texts('found').join()).toContain('namespace sites/north');
    expect(run().config.backup.pbsNamespace).toBeUndefined();
  });

  it('takes the size of the backup storage from the servers', () => {
    const { config, texts } = run((r) => {
      const id = /^pbs: (\S+)/m.exec(r.storage.storageCfg)![1];
      r.checks = {
        ...r.checks,
        storageStatus: [{ storage: id, type: 'pbs', active: 1, total: 8e12 }],
      };
    });
    expect(config.backup.pbsDiskTb).toBe(8);
    expect(texts('found').join()).toContain('holds 8 TB');
  });
});
