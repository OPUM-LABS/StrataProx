// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it, vi } from 'vitest';
import { addressList, subnetProblems } from '../src/engine/addressPlan.ts';
import { jobCommand, jobGuests, jobKeep } from '../src/engine/backupJobs.ts';
import { billOfMaterials } from '../src/engine/billOfMaterials.ts';
import { generateChecklist } from '../src/engine/checklistGenerator.ts';
import { importCluster } from '../src/engine/clusterImport.ts';
import { computeSizing } from '../src/engine/computeSizing.ts';
import { exportMarkdown } from '../src/engine/markdownExport.ts';
import { planForNode, planNetwork } from '../src/engine/networkGenerator.ts';
import { allNodes, renderHosts, renderInterfaces } from '../src/engine/networkRenderer.ts';
import { portStrip } from '../src/engine/portStrip.ts';
import { compareServer, serverMarks } from '../src/engine/serverImport.ts';
import { switchPortPlan } from '../src/engine/switchPortPlan.ts';
import { buildTopology } from '../src/engine/topology.ts';
import { verifyServers } from '../src/engine/verifyServers.ts';
import { decodeShare, encodeShare } from '../src/lib/shareLink.ts';
import { licensing } from '../src/model/licensing.ts';
import { parseProjectFile, serializeProject } from '../src/model/projectFile.ts';
import { configForNode, namedNics, nicNameProblems } from '../src/model/nicNames.ts';
import { newProject } from '../src/store/newProject.ts';
import { fakeCluster, type Raw } from './clusterFixture.ts';

/** An imported cluster whose servers differ (PLAN.md v1.35). */
const mixed = (change: (s: Raw, i: number) => void = () => {}) => {
  const r = importCluster(
    fakeCluster((s, i) => {
      if (i === 1) {
        // One 25 GbE port without a bond carries what the bond carries elsewhere.
        s.network.nics = [
          { name: 'eno1', speed: '1000', max: '1000', state: 'up' },
          { name: 'eno2', speed: '1000', max: '1000', state: 'up' },
          { name: 'ens5', speed: '25000', max: '25000', state: 'up' },
        ];
        s.network.links = s.network.links
          .filter((l: Raw) => !['ens1f0', 'ens1f1'].includes(l.ifname))
          .map((l: Raw) =>
            l.ifname === 'bond0'
              ? { ...l, ifname: 'ens5', linkinfo: undefined }
              : l.link === 'bond0'
                ? { ...l, link: 'ens5', ifname: l.ifname.replace('bond0', 'ens5') }
                : l,
          );
        for (const a of s.network.addresses) a.ifname = a.ifname.replace('bond0', 'ens5');
        s.system.cpu.lscpu[1].data = '8';
        s.system.cpu.lscpu[2].data = '1';
        s.system.meminfo = 'MemTotal:       131000000 kB';
      }
      if (i === 2) s.network.addresses[1].addr_info[0].local = '192.168.20.99';
      s.cluster.jobs =
        'vzdump: a\n\tschedule 22:30\n\tall 1\n\texclude 101\n\tenabled 1\n\tprune-backups keep-all=1\n\tstorage backup1\n\n' +
        'vzdump: b\n\tschedule sat 02:00\n\tvmid 101,200\n\tenabled 1\n\tprune-backups keep-last=3,keep-weekly=2\n\tstorage backup1\n\tnode pve2';
      change(s, i);
    }),
    newProject(),
  );
  if (!r.ok) throw new Error('import failed');
  return { ...r, config: r.project.config, plan: planNetwork(r.project.config) };
};

describe('an imported cluster whose servers differ', () => {
  it('keeps ports and their use per server', () => {
    const { config, plan, lines } = mixed();
    expect(Object.keys(config.network.nodePorts!)).toEqual(['2']);
    expect(namedNics(config, 2).map((n) => `${n.name} ${n.speed}`)).toEqual(['eno1 1G', 'eno2 1G', 'ens5 25G']); // prettier-ignore
    expect(namedNics(config, 1)).toHaveLength(4);
    expect(nicNameProblems(config)).toEqual([]);
    expect(lines.filter((l) => l.state === 'unclear' && /ports/i.test(l.text))).toEqual([]);

    const rows = portStrip(config, plan);
    expect(rows.map((r) => r.ports.length)).toEqual([4, 3, 4]);
    const main = rows[1]!.ports.find((p) => p.name === 'ens5')!;
    expect(main.traffic).toEqual(rows[0]!.ports.find((p) => p.name === 'ens1f0')!.traffic);
    const cables = switchPortPlan(config, plan).switches.flatMap((s) => s.rows);
    expect(cables.filter((r) => r.node === 2).map((r) => r.port)).toContain('ens5');
    expect(cables.filter((r) => r.node === 2 && r.port === 'ens1f0')).toEqual([]);

    const file = renderInterfaces(config, plan, allNodes(config)[1]!);
    expect(file).toContain('ens5');
    expect(file).not.toContain('bond0');
  });

  it('matches what the servers really have', () => {
    const { config, plan, project } = mixed();
    const report = verifyServers(config, plan, project.servers);
    const wrong = report.servers.flatMap((s) => s.lines.filter((l) => l.state === 'fail'));
    expect(wrong.filter((l) => /192\.168\.[23]0\.|ens5/.test(l.text))).toEqual([]);
    for (const [node, facts] of Object.entries(project.servers))
      expect(
        compareServer(config, Number(node), facts, project.servers).lines.filter(
          (l) => l.kind === 'change',
        ),
      ).toEqual([]);
    const marks = Object.values(serverMarks(config, project.servers));
    expect(marks.every((m) => m.state === 'from')).toBe(true);
  });

  it('uses the real addresses everywhere', () => {
    const { config, plan } = mixed();
    const ring = addressList(config, plan).filter((r) => r.network === 'corosync0');
    expect(ring.map((r) => r.address)).toEqual(['192.168.20.11', '192.168.20.12', '192.168.20.99']);
    expect(renderInterfaces(config, plan, allNodes(config)[2]!)).toContain('192.168.20.99/24');
    expect(renderHosts(config, plan)).toContain('192.168.10.13');
    expect(subnetProblems(config, plan).filter((p) => p.code === 'serversDontFit')).toEqual([]);
    // Another subnet: the old address no longer counts.
    config.network.addressing.vlans.corosync0.subnet = '10.9.0.0/24';
    const moved = addressList(config, planNetwork(config));
    expect(moved.filter((r) => r.network === 'corosync0').at(-1)!.address).toBe('10.9.0.13');
  });

  it('counts each server with its own CPU and RAM', () => {
    const { config } = mixed();
    expect(config.cluster.compute).toMatchObject({ coresPerSocket: 16, socketsPerNode: 2 });
    expect(config.cluster.compute.nodes).toEqual({
      '2': { coresPerSocket: 8, socketsPerNode: 1, ramPerNodeGb: 128 },
    });
    expect(licensing(config)).toMatchObject({ sockets: 5, socketsPerServer: null });
    const s = computeSizing(config);
    expect(s.hosts[0]!.guestGb - s.hosts[1]!.guestGb).toBeGreaterThan(100);
    expect(s.vcpuRatio).toBeCloseTo(config.cluster.compute.plannedVcpu / 72);
    // After a failure one of the two larger servers is missing.
    expect(s.vcpuRatioAfterFailure).toBeCloseTo(config.cluster.compute.plannedVcpu / 40);
  });

  it('keeps every backup job', () => {
    const { config, project } = mixed();
    const jobs = config.backup.jobs!;
    expect(jobs.map((j) => jobGuests(j, project.guests))).toEqual([
      'All guests except gpu',
      '2 guests: gpu, dns, only on pve2',
    ]);
    expect(jobs.map((j) => jobKeep(j, 'de'))).toEqual(['Alle', '3 neueste, 2 wöchentliche']);
    expect(jobCommand(jobs[1]!)).toBe(
      "pvesh create /cluster/backup --schedule 'sat 02:00' --storage backup1 --vmid 101,200 --node pve2 --prune-backups keep-last=3,keep-weekly=2 --mode snapshot --enabled 1 --notes-template '{{guestname}}'",
    );
    const step = generateChecklist(config).find((s) => s.id === 'backup.job'); // prettier-ignore
    expect(step?.commands).toContain('--all 1 --exclude 101');
    expect(step?.commands).toContain('sat 02:00');
  });

  it('shows them in the diagram, the parts list and the documents', () => {
    const { config, plan, project } = mixed();
    const topo = buildTopology(config, plan);
    const own = topo.nodes.find((n) => n.id === 'node2')!;
    expect(own.rows.map((r) => r.label).join()).toContain('ens5');
    expect(own.ports.every((p) => topo.lanes.some((l) => l.link === p.link))).toBe(true);
    const nic = billOfMaterials(config, plan).filter((l) => l.id.startsWith('nic-'));
    expect(nic.map((l) => [l.id, l.count, l.reason])).toEqual([
      ['nic-1G', 6, '2 per server'],
      ['nic-10G', 4, '2/0/2 per server'],
      ['nic-25G', 1, '0/1/0 per server'],
    ]);
    expect(exportMarkdown(project)).toContain('ens5');
  });

  it('survives an export and a link, and goes back to the shared values', async () => {
    const { config, project } = mixed();
    const back = parseProjectFile(serializeProject(project));
    expect(back.ok && back.project).toEqual(project);
    const link = await decodeShare(await encodeShare(project, { servers: true, guests: true }));
    expect(link.ok && link.project.config.network.nodePorts).toEqual(config.network.nodePorts);

    // Node has no localStorage, and the store of the app saves every change.
    vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {}, removeItem: () => {} }); // prettier-ignore
    vi.resetModules();
    const { projectStore } = await import('../src/store/projectStore.ts');
    projectStore.getState().loadProject(project);
    projectStore.getState().setNodeNicName(2, 1, 0, 'fast0');
    const named = projectStore.getState().config;
    expect(namedNics(named, 2).map((n) => n.name)).toEqual(['eno1', 'eno2', 'fast0']);
    expect(named.network.nodeNicNames).toEqual(config.network.nodeNicNames);
    projectStore.getState().updateNetwork({ nodePorts: undefined });
    const same = projectStore.getState().config;
    expect(configForNode(same, 2)).toBe(same);
    expect(planForNode(same, 2, planNetwork(same)).nics).toHaveLength(4);
  });

  it('adds nothing for servers that are all alike', () => {
    const r = importCluster(fakeCluster(), newProject());
    if (!r.ok) throw new Error('import failed');
    const { network, cluster, backup } = r.project.config;
    expect([network.nodePorts, network.addressing.own, cluster.compute.nodes, backup.jobs]).toEqual(
      [undefined, undefined, undefined, undefined],
    );
  });
});
