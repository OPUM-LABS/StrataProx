import { describe, expect, it } from 'vitest';
import { generateChecklist } from '../src/engine/checklistGenerator.ts';
import { exportMarkdown } from '../src/engine/markdownExport.ts';
import { planNetwork, vlanLabel } from '../src/engine/networkGenerator.ts';
import { switchPortPlan } from '../src/engine/switchPortPlan.ts';
import { explicitLayout } from '../src/engine/portPlan.ts';
import { evaluate } from '../src/engine/rulesEngine.ts';
import {
  describeSdn,
  guestVnet,
  untouchedVnets,
  planSdn,
  renderSdnCommands,
  sdnProblems,
} from '../src/engine/sdnGenerator.ts';
import { summaryFacts } from '../src/engine/summaryFacts.ts';
import { buildTopology } from '../src/engine/topology.ts';
import { createDefaultProject } from '../src/model/defaults.ts';
import {
  ProjectConfigSchema,
  ProjectDataSchema,
  type ProjectConfig,
  type SdnConfig,
  type Vnet,
} from '../src/model/schema.ts';
import { cleanConfig } from './helpers.ts';

const vnet = (v: Partial<Vnet> & Pick<Vnet, 'id' | 'tag'>): Vnet => ({
  alias: '',
  subnet: '',
  gateway: '',
  snat: false,
  ...v,
});

function sdn(patch: Partial<SdnConfig> = {}, extra: Parameters<typeof cleanConfig>[0] = {}) {
  const c = cleanConfig(extra);
  c.network.stack = 'sdn';
  c.network.sdn = { ...c.network.sdn, ...patch };
  return c;
}

const TWO = [
  vnet({ id: 'servers', tag: 200, alias: 'Servers', subnet: '10.20.0.0/24', gateway: '10.20.0.1' }),
  vnet({
    id: 'dmz',
    tag: 210,
    alias: 'DMZ (public)',
    subnet: '10.21.0.0/24',
    gateway: '10.21.0.1',
  }),
];

const ruleHit = (c: ProjectConfig, id: string) =>
  evaluate(c, {}).findings.find((f) => f.ruleId === id);
const problems = (c: ProjectConfig) => sdnProblems(c, planNetwork(c));

describe('the guest network in two places', () => {
  it('warns when VNet and IP plan have different subnets for one VLAN', () => {
    const vm = cleanConfig().network.addressing.vlans.vm;
    const c = sdn({ vnets: [vnet({ id: 'vms', tag: vm.id!, subnet: '10.99.0.0/24' })] });
    const codes = () => problems(c).map((p) => p.text.code);
    expect(codes()).toEqual(['guestSubnet']);
    expect(ruleHit(c, 'sdn.overlap')?.detail).toContain('10.99.0.0/24');
    c.network.sdn.vnets[0]!.subnet = vm.subnet;
    expect(codes()).toEqual([]);
    // No subnet, another VLAN: nothing to compare.
    c.network.sdn.vnets = [vnet({ id: 'vms', tag: vm.id! }), vnet({ ...TWO[0]!, gateway: '' })];
    expect(codes()).toEqual([]);
  });
});

describe('planSdn', () => {
  it('is off for the Linux stack', () => {
    const c = cleanConfig();
    c.network.stack = 'linux';
    expect(planSdn(c, planNetwork(c))).toBeNull();
    expect(renderSdnCommands(c, planNetwork(c))).toBeNull();
  });

  it('places VLAN zones on the VM bridge', () => {
    const c = sdn({ vnets: TWO });
    const p = planSdn(c, planNetwork(c))!;
    expect(p.bridge).toBe('vmbr0');
    expect(p.peers).toEqual([]);
    expect(p.mtu).toBeNull();
  });

  it('peers VXLAN/EVPN zones over management with a reduced MTU', () => {
    const c = sdn({ zoneType: 'evpn', vnets: TWO });
    const p = planSdn(c, planNetwork(c))!;
    expect(p.peers).toEqual(['10.10.10.11', '10.10.10.12', '10.10.10.13']);
    expect(p.mtu).toBe(1450);
    expect(p.exitNodes).toEqual(['pve1', 'pve2']);
  });
});

describe('renderSdnCommands', () => {
  it('renders a VLAN zone', () => {
    const c = sdn({ vnets: TWO });
    expect(renderSdnCommands(c, planNetwork(c))).toMatchSnapshot();
  });

  it('renders an EVPN zone with controller, VRF and SNAT', () => {
    const c = sdn({
      zoneType: 'evpn',
      zoneId: 'tenants',
      evpnAsn: 65010,
      vnets: [
        { ...TWO[0]!, tag: 20000, snat: true },
        { ...TWO[1]!, tag: 21000 },
      ],
    });
    const text = renderSdnCommands(c, planNetwork(c))!;
    expect(text).toContain('apt install frr-pythontools');
    expect(text).toContain(
      'pvesh create /cluster/sdn/controllers --controller evpn --type evpn --asn 65010 --peers 10.10.10.11,10.10.10.12,10.10.10.13',
    );
    expect(text).toContain(
      'pvesh create /cluster/sdn/zones --zone tenants --type evpn --controller evpn --vrf-vxlan 10000 --exitnodes pve1,pve2 --mtu 1450 --ipam pve',
    );
    expect(text).toContain(
      'pvesh create /cluster/sdn/vnets/servers/subnets --subnet 10.20.0.0/24 --type subnet --gateway 10.20.0.1 --snat 1',
    );
    expect(text).not.toMatch(/dmz\/subnets .*--snat/);
  });

  it('peers the exit nodes with the core routers over BGP', () => {
    const c = sdn({
      zoneType: 'evpn',
      evpnAsn: 65010,
      vnets: TWO,
      corePeers: ['10.10.10.2', '10.10.10.3'],
      coreAsn: 65001,
    });
    const text = renderSdnCommands(c, planNetwork(c))!;
    for (const host of ['pve1', 'pve2'])
      expect(text).toContain(
        `pvesh create /cluster/sdn/controllers --controller bgp${host} --type bgp --node ${host} --asn 65010 --peers 10.10.10.2,10.10.10.3 --ebgp 1\n`,
      );
    expect(text).toContain('remote AS 65010');
    expect(text).toContain('10.10.10.11, 10.10.10.12');
    // Same AS = iBGP; a core outside the management subnet needs more than one hop.
    c.network.sdn.coreAsn = 65010;
    expect(renderSdnCommands(c, planNetwork(c))).not.toContain('--ebgp');
    c.network.sdn.coreAsn = 65001;
    c.network.sdn.corePeers = ['192.0.2.1'];
    expect(renderSdnCommands(c, planNetwork(c))).toContain('--ebgp 1 --ebgp-multihop 2');
  });

  it('warns when EVPN subnets have no way to the core', () => {
    const c = sdn({ zoneType: 'evpn', vnets: TWO });
    const hit = problems(c).find((p) => p.text.code === 'noCoreRoute');
    expect(hit?.severity).toBe('warning');
    expect(hit?.message).toContain('10.20.0.0/24, 10.21.0.0/24');
    c.network.sdn.corePeers = ['10.10.10.2'];
    expect(problems(c).some((p) => p.text.code === 'noCoreRoute')).toBe(false);
    c.network.sdn.corePeers = [];
    c.network.sdn.vnets = TWO.map((v) => ({ ...v, snat: true }));
    expect(problems(c).some((p) => p.text.code === 'noCoreRoute')).toBe(false);
  });

  it('loads an older project without core peers', () => {
    const c = createDefaultProject().config;
    const old: Partial<SdnConfig> = { ...c.network.sdn };
    delete old.corePeers;
    delete old.coreAsn;
    const parsed = ProjectConfigSchema.parse({ ...c, network: { ...c.network, sdn: old } });
    expect(parsed.network.sdn.corePeers).toEqual([]);
    expect(parsed.network.sdn.coreAsn).toBe(65001);
  });

  it('renders VXLAN peers and simple zones without tags', () => {
    const vx = sdn({ zoneType: 'vxlan', vnets: TWO });
    expect(renderSdnCommands(vx, planNetwork(vx))).toContain(
      '--type vxlan --peers 10.10.10.11,10.10.10.12,10.10.10.13 --mtu 1450',
    );
    const simple = sdn({ zoneType: 'simple', vnets: TWO });
    const text = renderSdnCommands(simple, planNetwork(simple))!;
    expect(text).toContain('--zone main --type simple --ipam pve');
    expect(text).not.toContain('--tag');
  });

  it('quotes descriptions for the shell', () => {
    const c = sdn({ vnets: TWO });
    expect(renderSdnCommands(c, planNetwork(c))).toContain("--alias 'DMZ (public)'");
  });
});

describe('SDN problems and rules', () => {
  it('accepts a clean design', () => {
    expect(problems(sdn({ vnets: TWO }))).toEqual([]);
    expect(ruleHit(sdn({ vnets: TWO }), 'sdn.config')).toBeUndefined();
  });

  it('rejects duplicate IDs, duplicate tags and VLAN tags above 4094', () => {
    const c = sdn({
      vnets: [TWO[0]!, { ...TWO[1]!, id: 'servers', tag: 200 }, vnet({ id: 'big', tag: 5000 })],
    });
    const msgs = problems(c).map((p) => p.message);
    expect(msgs).toContain('VNet ID servers is used twice');
    expect(msgs.some((m) => m.includes('same tag 200'))).toBe(true);
    expect(msgs.some((m) => m.includes('above 4094'))).toBe(true);
    const f = ruleHit(c, 'sdn.config');
    expect(f?.severity).toBe('critical');
    expect(f?.overridable).toBe(false);
  });

  it('allows VNIs above 4094 in VXLAN zones', () => {
    expect(problems(sdn({ zoneType: 'vxlan', vnets: [vnet({ id: 'a', tag: 50000 })] }))).toEqual(
      [],
    );
  });

  it('checks gateways and overlapping subnets', () => {
    const msgs = problems(
      sdn({
        vnets: [
          vnet({ id: 'a', tag: 200, subnet: '10.20.0.0/24', gateway: '10.30.0.1' }),
          vnet({ id: 'b', tag: 201, subnet: '10.20.0.0/23', gateway: '10.20.1.255' }),
          vnet({ id: 'c', tag: 202, gateway: '10.40.0.1' }),
        ],
      }),
    ).map((p) => p.message);
    expect(msgs.some((m) => m.includes('outside 10.20.0.0/24'))).toBe(true);
    expect(msgs.some((m) => m.includes('broadcast'))).toBe(true);
    expect(msgs.some((m) => m.includes('a gateway needs a subnet'))).toBe(true);
    expect(msgs.some((m) => m.includes('overlapping subnets'))).toBe(true);
  });

  it('warns when guests would join infrastructure VLANs or subnets', () => {
    const c = sdn({
      vnets: [vnet({ id: 'oops', tag: 30, subnet: '10.10.10.0/25', gateway: '10.10.10.1' })],
    });
    const p = problems(c);
    expect(p.every((x) => x.severity === 'warning')).toBe(true);
    expect(p.some((x) => x.message.includes('VLAN 30'))).toBe(true);
    expect(p.some((x) => x.message.includes('management network'))).toBe(true);
    expect(ruleHit(c, 'sdn.overlap')?.severity).toBe('warning');
  });

  it('warns about routed zones without a gateway', () => {
    const c = sdn({ zoneType: 'evpn', vnets: [vnet({ id: 'a', tag: 20000 })] });
    expect(problems(c).some((p) => p.message.includes('cannot leave the VNet'))).toBe(true);
  });

  it('warns about VLAN zones without switch VLAN support', () => {
    const c = sdn({ vnets: TWO }, { network: { switch: { vlan8021q: false } } });
    expect(ruleHit(c, 'sdn.vlan-switch')?.severity).toBe('warning');
    expect(ruleHit(sdn({ zoneType: 'vxlan', vnets: TWO }), 'sdn.vlan-switch')).toBeUndefined();
  });

  it('warns when tunnels run over slow management ports while faster ones exist', () => {
    const c = createDefaultProject().config;
    const hit = () => ruleHit(c, 'sdn.slow-tunnels');
    expect(hit()).toBeUndefined();
    for (const zoneType of ['vxlan', 'evpn'] as const) {
      c.network.sdn.zoneType = zoneType;
      expect(hit()?.severity).toBe('warning');
      expect(hit()?.detail).toContain('nic1 (1 GbE)');
      expect(hit()?.detail).toContain('bond0 (10 GbE)');
    }
    // What the warning advises: management on the VM link.
    const layout = explicitLayout(c);
    for (const l of layout) l.roles = l.roles.filter((r) => r !== 'management');
    layout.find((l) => l.roles.includes('frontend'))!.roles.push('management');
    c.network.portLayout = layout;
    expect(hit()).toBeUndefined();
    // Nothing faster to move to.
    delete c.network.portLayout;
    c.network.nicGroups = [{ count: 4, speed: '1G' }] as typeof c.network.nicGroups;
    expect(hit()).toBeUndefined();
  });

  it('flags a zone without VNets', () => {
    expect(problems(sdn({ vnets: [] }))[0]?.message).toContain('no VNets');
  });

  it('validates IDs and descriptions in imported files', () => {
    const bad = (patch: Partial<SdnConfig>) => ProjectConfigSchema.safeParse(sdn(patch)).success;
    expect(bad({ zoneId: 'TooLongZone' })).toBe(false);
    expect(bad({ vnets: [vnet({ id: '1abc', tag: 5 })] })).toBe(false);
    expect(bad({ vnets: [vnet({ id: 'a', tag: 5, alias: "it's" })] })).toBe(false);
    expect(bad({ vnets: TWO })).toBe(true);
  });
});

describe('SDN in other outputs', () => {
  it('summarises the zone', () => {
    const c = sdn({ vnets: TWO });
    expect(describeSdn(c, planNetwork(c))).toBe('VLAN zone main on vmbr0 · 2 VNets (200, 210)');
    const net = summaryFacts(c, planNetwork(c)).find((g) => g.title === 'Network')!;
    expect(Object.fromEntries(net.facts).SDN).toContain('VLAN zone main');
  });

  it('puts the commands into the checklist and Markdown export', () => {
    const c = sdn({ vnets: TWO });
    const step = generateChecklist(c).find((s) => s.id === 'features.sdn')!;
    expect(step.detail).toContain('VLAN zone “main” and its 2 VNets');
    expect(step.commands).toContain('pvesh set /cluster/sdn');
    const md = exportMarkdown(
      { config: c, riskAcceptances: {}, checklistState: {}, servers: {} },
      { now: new Date('2026-01-01T00:00:00Z') },
    );
    expect(md).toContain('pvesh create /cluster/sdn/zones');
  });

  it('loads older projects without SDN settings', () => {
    const data = createDefaultProject(new Date('2026-01-01T00:00:00Z'));
    const legacy = structuredClone(data) as unknown as {
      config: { network: Record<string, unknown> };
    };
    delete legacy.config.network.sdn;
    const loaded = ProjectDataSchema.parse(legacy).config.network.sdn;
    expect(loaded.vnets[0]?.id).toBe('vnet100');
    // Planned when the zone was called so; a zone cannot be renamed.
    expect(loaded.zoneId).toBe('guests');
  });
});

describe('SDN by default for clusters (v1.8)', () => {
  it('starts new projects, which are clusters, on SDN with the guest VLAN as VNet', () => {
    const c = createDefaultProject().config;
    expect(c.cluster.nodeCount).toBeGreaterThan(1);
    expect(c.network.stack).toBe('sdn');
    expect(c.network.sdn.vnets).toEqual([guestVnet(c.network.addressing.vlans)]);
  });

  it('builds the VNet from the guest VLAN', () => {
    const c = cleanConfig();
    c.network.addressing.vlans.vm = { id: 230, subnet: '10.1.230.0/24' };
    expect(guestVnet(c.network.addressing.vlans)).toMatchObject({
      id: 'vnet230',
      tag: 230,
      subnet: '10.1.230.0/24',
    });
  });

  it('recommends SDN for a cluster on Linux bridges, not for one server', () => {
    const hit = (c: ProjectConfig) =>
      evaluate(c, {}).findings.find((f) => f.ruleId === 'network.sdn-for-cluster');
    const c = cleanConfig();
    c.network.stack = 'linux';
    expect(hit(c)?.severity).toBe('info');
    c.network.stack = 'sdn';
    expect(hit(c)).toBeUndefined();
    const one = cleanConfig({
      cluster: { deployment: 'standalone', nodeCount: 1, haRequired: false },
    });
    one.network.stack = 'linux';
    expect(hit(one)).toBeUndefined();
  });

  it('shows the VNet tags on the lane that carries the guests', () => {
    const c = cleanConfig();
    c.network.stack = 'sdn';
    c.network.sdn = {
      ...c.network.sdn,
      zoneType: 'vlan',
      vnets: [vnet({ id: 'a', tag: 100 }), vnet({ id: 'b', tag: 200 })],
    };
    const lanes = JSON.stringify(buildTopology(c));
    expect(lanes).toContain('SDN VLAN 100, 200');
    c.network.stack = 'linux';
    expect(JSON.stringify(buildTopology(c))).not.toContain('SDN VLAN');
  });
});

describe('the VNets are the VM networks of an SDN plan', () => {
  const plan = (patch: Partial<ProjectConfig['network']['sdn']>) => {
    const c = createDefaultProject().config;
    c.network.sdn = {
      ...c.network.sdn,
      vnets: [
        vnet({ id: 'web', tag: 230, subnet: '10.10.230.0/24' }),
        vnet({ id: 'db', tag: 231, subnet: '' }),
      ],
      ...patch,
    };
    return { c, net: planNetwork(c) };
  };
  const tagged = ({ c, net }: ReturnType<typeof plan>) =>
    JSON.stringify(switchPortPlan(c, net))
      .match(/"tagged":\[[^\]]*\]/g)!
      .join();

  it('puts their VLANs on the switch ports, not the one of the IP plan', () => {
    const p = plan({});
    expect(p.c.network.addressing.vlans.vm?.id).toBe(100);
    expect(p.net.assignments.filter((a) => a.role === 'vm').map((a) => [a.iface, a.vlan])).toEqual([
      ['web', 230],
      ['db', 231],
    ]);
    expect(tagged(p)).toMatch(/\b230,231\b/);
    expect(tagged(p)).not.toMatch(/\b100\b/);
  });

  it('has no VM VLAN on the switches with tunnels', () => {
    const p = plan({ zoneType: 'vxlan' });
    const vm = p.net.assignments.filter((a) => a.role === 'vm');
    expect(vm.map((a) => vlanLabel(a, 'untagged'))).toEqual(['VNI 230', 'VNI 231']);
    expect(vm[0]?.mtu).toBe(1450);
    expect(vm[0]?.link).toBe(p.net.assignments.find((a) => a.role === 'management')?.link);
    expect(tagged(p)).not.toMatch(/\b(100|230|231)\b/);
  });

  it('uses the VLAN of the IP plan again without SDN', () => {
    const { c } = plan({});
    c.network.stack = 'linux';
    expect(planNetwork(c).assignments.find((a) => a.role === 'vm')?.vlan).toBe(100);
  });

  it('takes over the VM VLAN only while the VNets are untouched', () => {
    expect(untouchedVnets(createDefaultProject().config.network.sdn.vnets)).toBe(true);
    expect(untouchedVnets([])).toBe(true);
    expect(untouchedVnets(plan({}).c.network.sdn.vnets)).toBe(false);
  });
});
