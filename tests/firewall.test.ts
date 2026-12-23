import { describe, expect, it } from 'vitest';
import { buildDeploymentPlan } from '../src/engine/deploymentPlan.ts';
import { CLUSTER_FW_PATH, firewallPlan, renderClusterFw } from '../src/engine/firewall.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { allNodes, roleIp, roleSubnet } from '../src/engine/networkRenderer.ts';
import { containsIp } from '../src/lib/ipv4.ts';
import { SAMPLES } from '../src/model/samples.ts';
import type { ProjectConfig, TrafficRole } from '../src/model/schema.ts';

const sample = (id: string): ProjectConfig => SAMPLES.find((s) => s.id === id)!.build().config;

/** Is a packet from `ip` to `proto/port` accepted by the rules? */
function allows(c: ProjectConfig, ip: string, proto: 'tcp' | 'udp', port: number): boolean {
  const fw = firewallPlan(c, planNetwork(c));
  return fw.rules.some((r) => {
    if ('macro' in r || r.proto !== proto) return false;
    const [lo, hi = lo] = r.dport.split(':').map(Number);
    if (port < lo! || port > hi!) return false;
    const set = fw.ipsets.find((s) => `+${s.name}` === r.source);
    return !!set?.entries.some((e) =>
      e.cidr.includes('/') ? containsIp(e.cidr, ip) : e.cidr === ip,
    );
  });
}

/** Every server's address in `role`, as the peers would send from it. */
const peers = (c: ProjectConfig, role: TrafficRole) =>
  allNodes(c)
    .map((n) => roleIp(planNetwork(c), role, n))
    .filter((ip): ip is string => ip !== null);

describe('firewall plan', () => {
  for (const s of SAMPLES) {
    const c = s.build().config;
    const cluster = c.cluster.deployment === 'cluster';

    it(`${s.id}: is written switched off, with a drop policy in`, () => {
      const fw = renderClusterFw(c, planNetwork(c));
      expect(fw).toMatch(/^\[OPTIONS\]\n\nenable: 0\npolicy_in: DROP\npolicy_out: ACCEPT$/m);
      expect(fw).toMatch(/^\[IPSET management\]/m);
      // Every rule's IP set exists.
      for (const m of fw.matchAll(/-source \+(\S+)/g)) expect(fw).toContain(`[IPSET ${m[1]}]`);
    });

    it(`${s.id}: allows every connection the plan needs`, () => {
      for (const ip of peers(c, 'management')) {
        expect(allows(c, ip, 'tcp', 8006), `GUI from ${ip}`).toBe(true);
        expect(allows(c, ip, 'tcp', 22), `SSH from ${ip}`).toBe(true);
      }
      if (cluster)
        for (const role of ['corosync0', 'corosync1'] as const)
          for (const ip of peers(c, role))
            expect(allows(c, ip, 'udp', 5405), `${role} from ${ip}`).toBe(true);
      if (c.storage.primary === 'ceph')
        for (const role of ['cephPublic', 'cephCluster'] as const)
          for (const ip of peers(c, role))
            for (const port of [3300, 6789, 6800, 7300])
              expect(allows(c, ip, 'tcp', port), `${role} ${port} from ${ip}`).toBe(true);
      if (cluster && roleSubnet(planNetwork(c), 'migration'))
        for (const ip of peers(c, 'migration'))
          expect(allows(c, ip, 'tcp', 22), `migration from ${ip}`).toBe(true);
    });

    it(`${s.id}: opens nothing the plan does not have`, () => {
      const fw = renderClusterFw(c, planNetwork(c));
      if (c.storage.primary !== 'ceph') expect(fw).not.toMatch(/ceph|6789|3300/i);
      if (!cluster) expect(fw).not.toMatch(/5405|corosync|\+nodes/);
      expect(fw).not.toMatch(/4789|dport 179\b/);
    });
  }

  it('admin sources replace the management subnet in the management IP set only', () => {
    const c = sample('ceph-3-node');
    c.security.adminSources = ['192.0.2.0/28', '198.51.100.7'];
    const fw = firewallPlan(c, planNetwork(c));
    expect(fw.adminDefault).toBe(false);
    expect(fw.ipsets.find((s) => s.name === 'management')!.entries.map((e) => e.cidr)).toEqual([
      '192.0.2.0/28',
      '198.51.100.7',
    ]);
    expect(allows(c, '192.0.2.5', 'tcp', 8006)).toBe(true);
    expect(allows(c, '10.10.10.99', 'tcp', 8006)).toBe(false);
    // The servers still reach each other.
    expect(allows(c, '10.10.10.12', 'tcp', 8006)).toBe(true);
  });

  it('opens the SDN tunnels of VXLAN and EVPN zones', () => {
    const c = sample('ceph-3-node');
    c.network.stack = 'sdn';
    c.network.sdn.zoneType = 'vxlan';
    expect(allows(c, '10.10.10.12', 'udp', 4789)).toBe(true);
    expect(allows(c, '10.10.10.12', 'tcp', 179)).toBe(false);
    c.network.sdn.zoneType = 'evpn';
    expect(allows(c, '10.10.10.12', 'tcp', 179)).toBe(true);
  });

  it('is a step of the cluster stage with the file, and is switched on in Operate', () => {
    const c = sample('ceph-3-node');
    const dp = buildDeploymentPlan(c, planNetwork(c));
    const step = dp.cluster.find((s) => s.id === 'security.firewall')!;
    expect(step.files.map((f) => f.name)).toEqual([CLUSTER_FW_PATH]);
    expect(step.detail).toContain('10.10.10.0/24');
    const on = dp.operate.find((s) => s.id === 'operate.firewall-on')!;
    expect(on.commands).toContain('pvesh set /cluster/firewall/options --enable 1');
    expect(on.commands).toContain('pve-firewall stop');
    const de = buildDeploymentPlan(c, planNetwork(c), 'de');
    expect(de.cluster.find((s) => s.id === 'security.firewall')!.files[0]!.code).toContain(
      'Ausgeschaltet',
    );
  });
});
