import { describe, expect, it } from 'vitest';
import { importCluster } from '../src/engine/clusterImport.ts';
import { buildDeploymentPlan } from '../src/engine/deploymentPlan.ts';
import { guestNetworks, guestCommands } from '../src/engine/guestGuide.ts';
import { guestNotices } from '../src/engine/guestList.ts';
import {
  bridgeOnServer,
  guestsOnBridge,
  mainBridge,
  withBridge,
} from '../src/engine/mainBridge.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';

import { allNodes, renderInterfaces } from '../src/engine/networkRenderer.ts';
import { verifyServers } from '../src/engine/verifyServers.ts';
import { createDefaultProject } from '../src/model/defaults.ts';
import { parseProjectFile, serializeProject } from '../src/model/projectFile.ts';
import { BridgeNameSchema } from '../src/model/schema.ts';
import { createProjectStore, pickProjectData } from '../src/store/projectStore.ts';
import { fakeCluster, type Raw } from './clusterFixture.ts';

const ZONES = `# /etc/pve/sdn/zones.cfg
vlan: lan
	bridge vmbr5
# /etc/pve/sdn/vnets.cfg
vnet: web
	zone lan
	tag 100
vnet: dns
	zone lan
	tag 200`;
/** The guests' bridge has another name, and there is one more with a port of its own. */
const renamed = (sdn: boolean): Raw[] =>
  (JSON.parse(JSON.stringify(fakeCluster()).replaceAll('vmbr0', 'vmbr5')) as Raw[]).map((s) => {
    s.network.nics.push({ name: 'ens9', speed: '10000', max: '10000', state: 'up' });
    s.network.links.push(
      { ...s.network.links[1], ifname: 'ens9', master: 'vmbr99' },
      { ...s.network.links.find((l: Raw) => l.ifname === 'vmbr1'), ifname: 'vmbr99' },
      { ...s.network.links.find((l: Raw) => l.ifname === 'vmbr1'), ifname: 'vmbr2' },
    );
    if (sdn) {
      s.network.sdn = ZONES;
      s.guestConfigs = s.guestConfigs
        .replaceAll('bridge=vmbr5,tag=100', 'bridge=web')
        .replaceAll('bridge=vmbr5,firewall=1,tag=100', 'bridge=web,firewall=1')
        // Directly on the bridge, without a VNet.
        .replaceAll(',tag=200', '');
    }
    return s;
  });
const run = (raw: Raw[]) => {
  const r = importCluster(raw as never, createDefaultProject());
  if (!r.ok) throw new Error(r.error);
  return r;
};
const problems = ({ project }: ReturnType<typeof run>) => {
  const plan = planNetwork(project.config);
  return project.guests.flatMap((g) => guestNotices(g, [], project.config, plan).notes);
};

describe('a cluster whose bridge is not called vmbr0', () => {
  it('keeps the name with SDN, and knows a guest directly on the bridge', () => {
    const r = run(renamed(true));
    const { config, guests } = r.project;
    expect(config.network.stack).toBe('sdn');
    expect(config.network.bridge).toBe('vmbr5');
    expect(guests.map((g) => g.network)).toEqual(['web', 'web', 'vmbr5']);
    expect(problems(r)).toEqual([]);
    const own = guestNetworks(config, planNetwork(config)).at(-1)!;
    expect(own).toMatchObject({ id: 'vmbr5', bridge: 'vmbr5', tag: null });
    expect(own.label).toContain('without a VNet');
    const back = parseProjectFile(serializeProject(r.project));
    expect(back.ok && back.project.config.network.bridge).toBe('vmbr5');
  });

  it('keeps the name without SDN, and still points out another VLAN', () => {
    const r = run(renamed(false));
    expect(r.project.guests.map((g) => g.network)).toEqual(['vmbr5', 'vmbr5', 'vmbr5 VLAN 200']);
    expect(problems(r)).toEqual(['The network vmbr5 VLAN 200 is not in the plan.']);
  });

  it('does not take an untagged guest for one in the VLAN of the plan', () => {
    const raw = renamed(false);
    for (const s of raw) s.guestConfigs = s.guestConfigs.replaceAll(',tag=200', '');
    expect(run(raw).project.guests.at(-1)!.network).toBe('vmbr5 untagged');
  });

  it('names the bridges it has no place for', () => {
    const unclear = run(renamed(true))
      .lines.filter((l) => l.state === 'unclear')
      .map((l) => l.text)
      .join('\n');
    expect(unclear).toContain('vmbr2, vmbr99 (ens9)');
    // It carries the management network, which is in the plan.
    expect(unclear).not.toContain('vmbr1');
    expect(unclear).not.toContain('web');
  });

  it('has the name in the network file, the SDN commands and those for a guest', () => {
    const { config, guests, servers } = run(renamed(true)).project;
    const plan = planNetwork(config);
    const files = renderInterfaces(config, plan, allNodes(config)[0]!);
    expect(files).toContain('iface vmbr5 inet');
    expect(files).not.toContain('vmbr0');
    const steps = JSON.stringify(buildDeploymentPlan(config, plan, 'en', servers));
    expect(steps).toContain('--bridge vmbr5');
    expect(steps).not.toMatch(/bridge[ =]vmbr0/);
    const { steps: code } = guestCommands(guests.at(-1)!, config, plan, servers);
    expect(JSON.stringify(code)).toContain('bridge=vmbr5');
  });
});

describe('a project from before the plan knew the name', () => {
  const old = () => {
    const { project } = run(renamed(true));
    delete project.config.network.bridge;
    return project;
  };

  it('can take it over from the servers', () => {
    const p = old();
    expect(bridgeOnServer(p.config, 1, p.servers['1']!)).toBe('vmbr5');
    const lines = (q: typeof p) =>
      verifyServers(q.config, planNetwork(q.config), q.servers).servers[0]!.lines;
    expect(lines(p).find((l) => l.take === 'bridge')?.text).toBe(
      'The bridge for the guests is called vmbr5, not vmbr0',
    );
    const store = createProjectStore();
    store.getState().loadProject(p);
    store.getState().takeFromServers([{ node: 1, what: 'bridge' }]);
    const after = pickProjectData(store.getState());
    expect(after.config.network.bridge).toBe('vmbr5');
    expect(after.asRuns).toBeUndefined();
    expect(after.guests.map((g) => g.network)).toEqual(['web', 'web', 'vmbr5']);
    expect(lines(after).some((l) => l.take === 'bridge')).toBe(false);
  });

  it('can get it by hand, which is no change of the running cluster', () => {
    const store = createProjectStore();
    store.getState().loadProject(old());
    store.getState().setBridge('vmbr5');
    expect(mainBridge(store.getState().config)).toBe('vmbr5');
    expect(store.getState().asRuns).toBeUndefined();
  });

  it('takes the guests of the plan’s own bridge along', () => {
    const { project } = run(fakeCluster());
    const next = withBridge(project.config, 'lan');
    const moved = guestsOnBridge(project.guests, project.config, next);
    expect(moved.map((g) => g.network)).toEqual(['lan', 'lan', 'vmbr0 VLAN 200']);
    expect(withBridge(next, 'vmbr0').network).not.toHaveProperty('bridge');
  });
});

it('takes only names a VLAN still fits behind', () => {
  for (const ok of ['vmbr0', 'vmbr99', 'lan', 'LAN_trunk'])
    expect(BridgeNameSchema.safeParse(ok).success, ok).toBe(true);
  for (const bad of ['', 'lo', 'bond0', '0br', 'much-too-long', 'a b', 'elevenchars'])
    expect(BridgeNameSchema.safeParse(bad).success, bad).toBe(false);
});
