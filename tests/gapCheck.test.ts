// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { importCluster } from '../src/engine/clusterImport.ts';
import { readCollectorFile } from '../src/engine/collector.ts';
import { exportMarkdown } from '../src/engine/markdownExport.ts';
import { guestNotices } from '../src/engine/guestList.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { evaluate } from '../src/engine/rulesEngine.ts';
import { UNREAD_RULES } from '../src/engine/rules/unread.ts';
import { registry } from '../src/engine/rulesEngine.ts';
import { newProject } from '../src/store/newProject.ts';
import { fakeCluster, type Raw } from './clusterFixture.ts';
import { named } from './findingItems.ts';
import { runCollectorSandbox } from './collectorSandbox.ts';
import { SCRIPT_TEST } from './helpers.ts';

const project = (change?: (s: Raw, i: number) => void) => {
  const r = importCluster(fakeCluster(change), newProject());
  if (!r.ok) throw new Error(r.error);
  return r.project;
};
const check = (p = project()) => evaluate(p.config, {}, undefined, 'en', p.servers);
const hit = (id: string, change?: (s: Raw, i: number) => void) =>
  check(project(change)).findings.find((f) => f.ruleId === id);
const job = (props: string) => (s: Raw) => {
  s.cluster.jobs = `vzdump: j1\n\tstorage backup1\n\t${props}\n\tschedule 22:30\n\tenabled 1`;
};
const config = (from: string | RegExp, to: string) => (s: Raw) => {
  const next = s.guestConfigs.replace(from, to);
  if (next === s.guestConfigs) throw new Error(`not in the fixture: ${from}`);
  s.guestConfigs = next;
};
const DAY = 86_400;
const READ = Date.parse('2026-12-19T10:00:00Z') / 1000;

describe('gaps on a running cluster', () => {
  it('finds none on a cluster without any, and says so', () => {
    const p = project();
    for (const s of Object.values(p.servers)) s.nics.forEach((n, i) => (n.name = `nic${i}`));
    const { findings, passed } = check(p);
    expect(findings.filter((f) => f.live).map((f) => f.ruleId)).toEqual([]);
    expect(passed.filter((r) => r.id.startsWith('live.'))).toHaveLength(23);
  });

  it('recommends fixed names for the network cards, from Proxmox VE 9 on', () => {
    const f = hit('live.nic-names');
    expect([f?.severity, f?.guide]).toEqual(['info', 'nic-names']);
    expect(named(f)).toContain('eno1, eno2');
    const old = project();
    for (const s of Object.values(old.servers)) s.pveVersion = '8.4.14';
    expect(check(old).findings.some((x) => x.ruleId === 'live.nic-names')).toBe(false);
  });

  it('finds servers on Proxmox VE 8, which is out of support', () => {
    const p = project();
    const servers = Object.values(p.servers);
    servers[0]!.pveVersion = '8.4.14';
    const f = check(p).findings.find((x) => x.ruleId === 'live.pve-eol');
    expect(f?.severity).toBe('critical');
    expect(f?.title).toBe('1 server runs Proxmox VE 8, which is out of support');
    expect(named(f)).toBe(`${servers[0]!.host} (8.4.14)`);
    // The plan's own rule leaves an imported cluster to this one.
    p.config.meta.pveVersion = 8;
    expect(check(p).findings.some((x) => x.ruleId === 'cluster.pve-eol')).toBe(false);
  });

  it.each([
    ['vmid 100,200', '1 guest', 'gpu (101)'],
    ['all 1\n\texclude 100,101', '2 guests', 'web (100), gpu (101)'],
    ['pool prod', '2 guests', 'gpu (101), dns (200)'],
    ['all 1\n\tnode pve1', '2 guests', 'gpu (101), dns (200)'],
  ])('finds the guests a job with “%s” leaves out', (props, count, names) => {
    const f = hit('live.guest-backup', (s) => {
      job(props)(s);
      s.guests[0].pool = 'prod';
    });
    expect(f?.title).toBe(`${count} without a backup job`);
    expect(named(f)).toBe(names);
    expect(f?.severity).toBe('warning');
  });

  it('cannot tell with jobs of old versions, nor when the file lacks the jobs', () => {
    const none = (p: ReturnType<typeof project>) => {
      const e = check(p);
      return [...e.findings.map((f) => f.ruleId), ...e.passed.map((r) => r.id)];
    };
    expect(
      none(
        project((s) => {
          job('vmid 100')(s);
          s.cluster.oldJobs = 1;
        }),
      ),
    ).not.toContain('live.guest-backup');
    expect(none(project((s) => delete s.cluster.jobs))).not.toContain('live.guest-backup');
  });

  it('finds disks that backups leave out, but no shared folders', () => {
    const f = hit('live.guest-disks', (s) => {
      config('size=32G', 'size=32G,backup=0')(s);
      config(
        'size=8G',
        'size=8G\nmp0: ceph_vms:vm-200-disk-1,mp=/data,size=9G\nmp1: /srv,mp=/srv\nmp2: ceph_vms:vm-200-disk-2,mp=/db,backup=1',
      )(s);
    });
    expect(named(f)).toBe('web (100: scsi0), dns (200: mp0)');
  });

  const mounts = (lines: string) => (s: Raw) => {
    config('size=8G', `size=8G\n${lines}`)(s);
    s.storage.zpoolList = 'rpool\t1\t1\tONLINE\ntank\t1\t1\tONLINE';
  };

  it('finds folders without which a container starts all the same', () => {
    const entry = (options: string) =>
      mounts(`lxc.mount.entry: /tank/media srv/media none rbind,create=dir${options} 0 0`);
    expect(hit('live.folder-optional', entry(''))).toBeUndefined();
    const f = hit('live.folder-optional', entry(',optional'));
    expect(f).toMatchObject({
      severity: 'warning',
      title: '1 guest would start without its folders',
    });
    expect(named(f)).toBe('dns (200: /tank/media)');
    // Off, it is most likely an old copy.
    const off = (s: Raw) => {
      entry(',optional')(s);
      s.guests[2].status = 'stopped';
    };
    expect(hit('live.folder-optional', off)).toBeUndefined();
    // Devices are no folders.
    expect(
      hit('live.folder-optional', mounts('lxc.mount.entry: /dev/dri dev/dri none bind,optional')),
    ).toBeUndefined();
  });

  it('lists every folder, and writes the list into the Markdown file', () => {
    const p = project(
      mounts(
        'lxc.mount.entry: /tank/a srv/a none rbind,optional 0 0\nlxc.mount.entry: /tank/b srv/b none rbind,optional 0 0',
      ),
    );
    const f = check(p).findings.find((x) => x.ruleId === 'live.folder-optional');
    expect(named(f)).toBe('dns (200: /tank/a, /tank/b)');
    expect(f?.detail).toMatch(/^These folders/);
    // Short as before v1.45, so accepted findings stay accepted.
    expect(f?.fingerprint).toContain('guests=200/tank/a, …');
    expect(exportMarkdown(p)).toContain('\n  - dns (200): /tank/a, /tank/b');
  });

  it('finds a whole ZFS pool in a container, not a folder of it', () => {
    expect(hit('live.folder-pool', mounts('mp0: /tank/media,mp=/media'))).toBeUndefined();
    expect(named(hit('live.folder-pool', mounts('mp0: /tank/,mp=/all')))).toBe('dns (200: /tank)');
  });

  it('names folders and pools that no backup job includes', () => {
    const f = hit('live.folder-backup', mounts('mp0: /tank/media,mp=/media'));
    expect(f?.severity).toBe('warning');
    expect(named(f)).toBe(
      'tank (ZFS pool that is no storage in Proxmox VE), /tank/media (folder mounted in a container)',
    );
    // Known to Proxmox VE: only the folder is left.
    const known = hit('live.folder-backup', (s) => {
      mounts('mp0: /tank/media,mp=/media')(s);
      s.storage.storageCfg += '\n\nzfspool: fast\n\tpool tank/vm\n\tcontent images';
    });
    expect(known?.severity).toBe('info');
    expect(named(known)).toBe('/tank/media (folder mounted in a container)');
  });

  it('finds containers whose backups copy everything first', () => {
    const on =
      (disk: string, props = 'all 1') =>
      (s: Raw) => {
        config('rootfs: ceph_vms:vm-200-disk-0,size=8G', disk)(s);
        job(props)(s);
      };
    const id = 'live.backup-copy';
    const root = 'rootfs: local:200/vm-200-disk-0.raw,size=8G';
    expect(hit(id, on(root))).toMatchObject({ severity: 'info' });
    expect(named(hit(id, on(root)))).toBe('dns (200: pve3)');
    expect(hit(id, on(root, 'all 1\n\tmode suspend'))).toBeDefined();
    expect(hit(id, on(root, 'all 1\n\tmode stop'))).toBeUndefined();
    expect(hit(id, on(root, 'vmid 100'))).toBeUndefined();
    expect(hit(id, on('rootfs: local-lvm:vm-200-disk-0,size=8G'))).toBeUndefined();
    // A further disk counts only when backups include it.
    const more = (backup: string) =>
      `rootfs: ceph_vms:vm-200-disk-0,size=8G\nmp0: local:200/vm-200-disk-1.raw,mp=/data${backup}`;
    expect(hit(id, on(more(',backup=1')))).toBeDefined();
    expect(hit(id, on(more('')))).toBeUndefined();
    const off = (s: Raw) => {
      on(root)(s);
      s.guests[2].status = 'stopped';
    };
    expect(hit(id, off)).toBeUndefined();
  });

  it('finds the backup server among the guests, or asks', () => {
    const named =
      (name: string, ip = '') =>
      (s: Raw) => {
        s.guests[1].name = name;
        if (ip) config('ip=10.0.100.21/24', `ip=${ip}/24`)(s);
      };
    // The import plans it as a VM; here the plan says something else.
    const hit = (id: string, change: (s: Raw) => void) => {
      const p = project(change);
      p.config.backup.pbsPlacement = 'dedicated';
      return check(p).findings.find((f) => f.ruleId === id);
    };
    const sure = hit('live.backup-server', named('gpu', '192.168.10.60'));
    expect(sure?.severity).toBe('warning');
    expect(sure?.detail).toMatch(/^It is the guest gpu \(101\)\. .*backs itself up/);
    const maybe = hit('live.backup-server', named('my-bkp'));
    expect(maybe).toMatchObject({ severity: 'info' });
    expect(maybe?.title).toMatch(/\?$/);
    expect(hit('live.backup-server', named('backups3d'))).toBeUndefined();
    // Once the plan says so, the other check tells it.
    const p = project(named('my-bkp'));
    expect(p.config.backup.pbsPlacement).toBe('vm');
    expect(check(p).findings.map((f) => f.ruleId)).not.toContain('live.backup-server');
    const planned = check(p).findings.find((f) => f.ruleId === 'backup.pbs-in-cluster');
    expect(planned?.detail).toMatch(/^The name of my-bkp \(101\) suggests it\. .*backs itself up/);
  });

  it('finds old copies, and warns when one starts by itself', () => {
    const copy =
      (onboot: number, status = 'stopped') =>
      (s: Raw) => {
        s.guests.push({ ...s.guests[2], vmid: 900, name: 'dns-old', status });
        s.guestConfigs += `\n# /etc/pve/nodes/pve3/lxc/900.conf\nnet0: name=eth0,bridge=vmbr0,ip=10.0.200.5/24\nonboot: ${onboot}\nrootfs: ceph_vms:vm-900-disk-0,size=8G`;
      };
    const off = hit('live.old-copy', copy(0));
    expect(off).toMatchObject({ severity: 'info', title: '1 guest looks like an old copy' });
    expect(named(off)).toBe('dns-old (900: as 200)');
    const starts = hit('live.old-copy', copy(1));
    expect(starts?.severity).toBe('warning');
    expect(named(starts)).toContain('(900: as 200, starts by itself)');
    expect(hit('live.old-copy', copy(1, 'running'))).toBeUndefined();
  });

  it('says nothing about folders and copies in a project read before', () => {
    const p = project();
    for (const s of Object.values(p.servers)) {
      delete s.setup?.zpools;
      delete s.setup?.backupServers;
      for (const g of s.guests.list ?? []) {
        delete g.check?.folders;
        delete g.check?.addresses;
      }
    }
    const e = check(p);
    const ids = [...e.findings.map((f) => f.ruleId), ...e.passed.map((r) => r.id)];
    expect(ids.filter((id) => /live\.(folder|backup-server|old)/.test(id))).toEqual([]);
  });

  it('finds snapshots after 30 days, not before', () => {
    const snap = (days: number) =>
      hit('live.snapshots', config('size=32G', `size=32G\nsnaptime: ${READ - days * DAY}`));
    expect(snap(29)).toBeUndefined();
    expect(snap(31)?.title).toBe('Old snapshots on 1 guest');
  });

  it('finds agent, autostart and CPU type', () => {
    const change = (s: Raw) => {
      config('agent: 1\ncpu: x86-64-v2-AES\n', '')(s);
      config(/onboot: 1\n/g, '')(s);
    };
    expect(hit('live.agent', change)?.title).toBe('Guest agent off on 1 VM');
    expect(named(hit('live.cpu-type', change))).toBe('web (100)');
    // HA starts web itself.
    expect(named(hit('live.autostart', change))).toBe('gpu (101), dns (200)');
  });

  it('lists them before advice on the design', () => {
    expect(check(project(job('vmid 100'))).findings[0]?.ruleId).toBe('live.guest-backup');
  });

  it('only mentions guests without a backup that are off', () => {
    const f = hit('live.guest-backup', (s) => {
      job('vmid 100,200')(s);
      s.guests[1].status = 'stopped';
    });
    expect(f?.severity).toBe('info');
    expect(named(f)).toMatch(/^gpu \(101: off\)/);
  });

  it('finds servers with everything on one port', () => {
    const f = hit('live.single-port', (s, i) => {
      if (i !== 0) return;
      s.network.addresses = [
        { ifname: 'vmbr1', addr_info: [{ family: 'inet', local: '192.168.10.11', prefixlen: 24 }] },
        { ifname: 'vmbr1.20', addr_info: [{ family: 'inet', local: '192.168.20.11', prefixlen: 24 }] }, // prettier-ignore
      ];
      s.network.links.push({
        ifname: 'vmbr1.20',
        link_type: 'ether',
        link: 'vmbr1',
        mtu: 1500,
        flags: ['UP', 'LOWER_UP'],
        linkinfo: { info_kind: 'vlan', info_data: { id: 20 } },
      });
    });
    expect(f?.title).toBe('All networks on one port (1 server)');
    expect(named(f)).toMatch(/^pve1 \(eno1\)/);
  });

  it('compares the running guests with the RAM of their own server', () => {
    const big = (status: string) => (s: Raw) => {
      s.guests[0].maxmem = 240 * 2 ** 30;
      s.guests[0].status = status;
    };
    expect(named(hit('live.ram', big('running')))).toBe('pve1 (240 of 251 GB)');
    expect(hit('live.ram', big('stopped'))).toBeUndefined();
    expect(hit('compute.ram-fit', big('running'))).toBeUndefined();
  });

  it('lets the old copy of a guest keep its name and address while it is off', () => {
    const copy = (status: string) =>
      project((s) => {
        s.guests.push({ ...s.guests[2], vmid: 900, status });
        s.guestConfigs += `\n${s.guestConfigs.split('\n').slice(-3).join('\n')}`.replace('200.conf', '900.conf'); // prettier-ignore
      });
    const warnings = (p: ReturnType<typeof project>, id: number) =>
      guestNotices(
        p.guests.find((g) => g.id === id)!,
        p.guests,
        p.config,
        planNetwork(p.config),
        p.servers,
      ).warnings;
    expect(warnings(copy('stopped'), 200)).toEqual([]);
    expect(warnings(copy('stopped'), 900)).toEqual([]);
    expect(warnings(copy('running'), 200).length).toBeGreaterThan(0);
  });

  it('finds a single Corosync link, different versions and Ceph warnings', () => {
    expect(
      hit('live.corosync-link', (s) => {
        s.cluster.corosync = s.cluster.corosync.replace(/\n\s+ring1_addr.*/g, '');
      })?.severity,
    ).toBe('warning');
    expect(
      named(
        hit('live.versions', (s, i) => {
          if (i === 2) s.system.pveversion = 'pve-manager/9.0.5/abc (running kernel: 6.17)';
        }),
      ),
    ).toBe('pve1 (9.1.2), pve2 (9.1.2), pve3 (9.0.5)');
    expect(
      hit('live.ceph-health', (s) => {
        s.storage.cephStatus.health.status = 'HEALTH_WARN';
      })?.title,
    ).toBe('Ceph reports HEALTH_WARN');
    // It is broken now, which says nothing about the design.
    const ill = project((s) => (s.storage.cephStatus.health.status = 'HEALTH_WARN'));
    expect(check(ill).score).toBe(check(project()).score);
  });

  it('does not check what a file of the older script lacks', () => {
    const p = project((s) => {
      delete s.guestDetails;
      delete s.operations.ssh;
    });
    const e = check(p);
    const told = [...e.findings.map((f) => f.ruleId), ...e.passed.map((r) => r.id)];
    for (const id of ['live.agent', 'live.snapshots', 'live.cpu-type'])
      expect(told).not.toContain(id);
    expect(e.unknown.map((u) => u.ruleId)).toContain('security.ssh-passwords');
  });

  it('marks the guests in the list', () => {
    const p = project(job('vmid 100,200'));
    const notices = (id: number) =>
      guestNotices(
        p.guests.find((g) => g.id === id)!,
        p.guests,
        p.config,
        planNetwork(p.config),
        p.servers,
      ).warnings;
    expect(notices(101)).toContain('No backup job includes this guest.');
    expect(notices(100)).not.toContain('No backup job includes this guest.');
  });

  it('knows jobs that write to another storage than a backup server', () => {
    const noPbs = (jobs: string) => (s: Raw) => {
      s.storage.storageCfg = s.storage.storageCfg.replace(/\npbs: [\s\S]*/, '');
      s.cluster.jobs = jobs;
    };
    const file = 'vzdump: a\n\tstorage local\n\tall 1\n\tschedule 1:00';
    expect(hit('backup.none', noPbs(file))?.severity).toBe('info');
    expect(hit('backup.none', noPbs(''))?.severity).toBe('critical');
  });
});

describe('what no server tells', () => {
  it('is no finding, and costs its worst answer until it is answered', () => {
    const p = project();
    const before = check(p);
    const ids = before.unknown.map((u) => u.ruleId);
    expect(ids).toEqual(expect.arrayContaining(['operations.only-root', 'power.no-ups']));
    expect(ids).toEqual(expect.arrayContaining(['spof.single-switch', 'backup.pbs-in-cluster']));
    expect(before.findings.map((f) => f.ruleId)).not.toContain('operations.only-root');
    expect(before.passed.map((r) => r.id)).not.toContain('spof.single-switch');

    p.config.meta.unread = p.config.meta.unread!.filter((id) => id !== 'operations.only-root');
    const after = check(p);
    expect(after.findings.map((f) => f.ruleId)).toContain('operations.only-root');
    // That answer was counted already: telling the truth costs nothing.
    expect(after.score).toBe(before.score);
    expect(after.questions.points).toBe(before.questions.points - 8);
  });

  it('takes a changed setting as the answer', () => {
    const p = project();
    p.config.power.ups = 'one';
    p.config.network.switch.redundantSwitches = false;
    const e = check(p);
    expect(e.unknown.map((u) => u.ruleId)).not.toContain('power.no-ups');
    expect(e.findings.map((f) => f.ruleId)).toContain('spof.single-switch');
  });

  it('is only for imported projects, also those imported before', () => {
    const p = project();
    delete p.config.meta.unread;
    expect(check(p).unknown.length).toBeGreaterThan(0);
    delete p.config.meta.running;
    expect(check(p).unknown).toEqual([]);
  });

  it('names rules that exist and is listed in the documents', () => {
    const ids = registry.map((r) => r.id);
    expect(UNREAD_RULES.filter((id) => !ids.includes(id))).toEqual([]);
    expect(exportMarkdown(project())).toContain('Not known: the servers do not tell');
  });

  it('takes SSH from the servers', () => {
    expect(project().config.security.sshKeysOnly).toBe(false);
    expect(hit('security.ssh-passwords')).toBeDefined();
    const keys = project((s) => {
      s.operations.ssh = 'permitrootlogin yes\npasswordauthentication no';
    });
    expect(keys.config.security.sshKeysOnly).toBe(true);
  });
});

describe('the script', () => {
  it('reads snapshot times, old jobs and SSH without anything else', SCRIPT_TEST, () => {
    const text = runCollectorSandbox(['--stdout'], { cluster: true });
    expect(text).not.toContain('S3cret');
    const raw = JSON.parse(text) as Raw;
    expect(raw.guestConfigs).toContain('snaptime: 1700000000');
    expect(raw.guestConfigs).toContain('agent: 1');
    expect(raw.guestConfigs).toContain('lxc.mount.entry: /tank/media srv/media');
    expect(raw.guestConfigs).not.toContain('before-update');
    expect(raw.guestConfigs).not.toContain('bridge=old');
    expect(raw.cluster.oldJobs).toBe(1);
    expect(raw.operations.ssh).toBe('permitrootlogin yes\npasswordauthentication no');
    const read = readCollectorFile(text)[0]!.parse;
    expect(read.ok && read.value.setup?.sshPasswords).toBe(false);
  });

  it('says null where there are no old jobs', SCRIPT_TEST, () => {
    const raw = JSON.parse(runCollectorSandbox(['--stdout'])) as Raw;
    expect(raw.cluster.oldJobs).toBeNull();
  });
});
