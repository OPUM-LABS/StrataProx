import { hasCeph, mainStorageId, ZFS_POOL } from '../model/extraStorage.ts';
import { MESSAGES } from '../i18n/messages.ts';
import type { Locale } from '../i18n/types.ts';
import type { ProjectConfig, TrafficRole } from '../model/schema.ts';
import { currentReads, type ServerFacts } from '../model/serverFacts.ts';
import { nodeStepKey } from './deploymentPlan.ts';
import { planForNode, type NetworkPlan } from './networkGenerator.ts';
import { allNodes, nodeCidr, nodeIp, roleIp, type NodeInfo } from './networkRenderer.ts';

/**
 * Checks a read made after the setup against the plan (PLAN.md v1.5 item 3): addresses on
 * the planned interfaces, ports and bonds up at the planned speed, jumbo frames, pings
 * between the servers, time sync, repository, cluster, Ceph, ZFS and backup storage. Each group
 * of checks proves one plan step; a step passes when all its checks pass.
 */

export type CheckState = 'pass' | 'fail' | 'unknown';
export interface CheckLine {
  state: CheckState;
  text: string;
  /** Names the matter when the text also counts, e.g. hours. */
  key?: string;
}
export interface ServerCheck {
  node: NodeInfo;
  /** When the server was read; '' = not read. */
  collectedAt: string;
  lines: CheckLine[];
}
export interface VerifyReport {
  servers: ServerCheck[];
  cluster: CheckLine[];
  /** Plan step keys whose checks all pass. */
  passing: string[];
  /** Step keys with at least one failing check. */
  failing: string[];
}

/** Every address the servers should answer on, with its MTU, for `--peers`. */
export function checkPeers(config: ProjectConfig, base: NetworkPlan): string[] {
  const out = new Set<string>();
  for (const node of allNodes(config)) {
    const plan = planForNode(config, node.index, base);
    for (const a of plan.assignments) {
      if (!a.hostAddressed || a.sharesAddressWith) continue;
      const ip =
        a.link === 'mesh' && plan.mesh
          ? nodeIp(node, plan.mesh.role, plan.mesh.subnet)
          : roleIp(plan, a.role, node);
      const mtu = a.link === 'mesh' && plan.mesh ? plan.mesh.mtu : a.mtu;
      if (ip) out.add(mtu === 1500 ? ip : `${ip}:${mtu}`);
    }
  }
  const gw = config.network.addressing.gateway;
  if (gw) out.add(gw);
  return [...out];
}

/** The collector command for the check: every server, every planned address. */
export function checkCommand(config: ProjectConfig, base: NetworkPlan, file: string): string {
  const cluster = allNodes(config).length > 1 ? ' --cluster' : '';
  return `bash ${file}${cluster} --peers ${checkPeers(config, base).join(',')}`;
}

export function verifyServers(
  config: ProjectConfig,
  base: NetworkPlan,
  allReads: Record<string, ServerFacts>,
  locale: Locale = 'en',
): VerifyReport {
  const servers = currentReads(allReads);
  const t = MESSAGES[locale].engine.verify;
  const roles = MESSAGES[locale].common.labels.trafficRole;
  const num = MESSAGES[locale].common.num;
  const gbe = (gbps: number) => `${num(String(gbps))} GbE`;
  const nodes = allNodes(config);
  const groups = new Map<string, CheckState[]>();
  const add = (lines: CheckLine[], key: string | null, state: CheckState, text: string) => {
    lines.push({ state, text });
    if (key) groups.set(key, [...(groups.get(key) ?? []), state]);
  };

  const serverChecks = nodes.map((node): ServerCheck => {
    const f = servers[String(node.index)];
    const lines: CheckLine[] = [];
    if (!f) return { node, collectedAt: '', lines };
    const key = (id: string) => nodeStepKey(id, node.index);
    const live = f.live;
    if (live.ifaces.length === 0) {
      add(lines, key('network.deploy'), 'unknown', t.oldRead);
      return { node, collectedAt: f.collectedAt, lines };
    }
    const plan = planForNode(config, node.index, base);
    const iface = (name: string) => live.ifaces.find((i) => i.name === name);
    const nic = (name: string) => f.nics.find((n) => n.name === name);

    // Addresses on the planned interfaces.
    for (const a of plan.assignments) {
      if (!a.hostAddressed || a.sharesAddressWith) continue;
      const label = [
        a.role,
        ...plan.assignments.filter((b) => b.sharesAddressWith === a.role).map((b) => b.role),
      ]
        .map((r: TrafficRole) => roles[r])
        .join(', ');
      if (a.link === 'mesh' && plan.mesh) {
        const ip = nodeIp(node, plan.mesh.role, plan.mesh.subnet);
        const on = live.ifaces.find((i) => i.addrs.some((x) => x.startsWith(`${ip}/`)));
        if (on) add(lines, key('network.deploy'), 'pass', t.address(label, `${ip}`, on.name));
        else add(lines, key('network.deploy'), 'fail', t.addressMissing(label, `${ip}`));
        continue;
      }
      const cidr = nodeCidr(node, a.role, a.subnet);
      if (!cidr) continue;
      const i = iface(a.iface);
      if (!i) add(lines, key('network.deploy'), 'fail', t.ifaceMissing(label, a.iface));
      else if (!i.addrs.includes(cidr))
        add(
          lines,
          key('network.deploy'),
          'fail',
          t.addressWrong(label, a.iface, cidr, i.addrs.join(', ') || t.none),
        );
      else if (!i.up) add(lines, key('network.deploy'), 'fail', t.ifaceDown(a.iface));
      else add(lines, key('network.deploy'), 'pass', t.address(label, cidr, a.iface));
    }

    // Ports and bonds: up, in the right bond, at the planned speed.
    // `nicN` is the plan's placeholder, but also what Proxmox VE 9 calls pinned ports.
    const named = plan.links.every((l) =>
      l.members.every((m) => m.name !== m.slot || iface(m.name)?.kind === 'nic'),
    );
    if (!named) add(lines, null, 'unknown', t.portsUnnamed);
    for (const l of named ? plan.links : []) {
      if (l.purposes.length === 1 && l.purposes[0] === 'unused') continue;
      const step = key(l.kind === 'bond' ? 'network.bonds' : 'network.deploy');
      const problems: string[] = [];
      if (l.kind === 'bond') {
        const b = iface(l.name);
        if (!b || b.kind !== 'bond') {
          add(lines, step, 'fail', t.bondMissing(l.name));
          continue;
        }
      }
      for (const m of l.members) {
        const port = iface(m.name);
        const speed = nic(m.name)?.speedMbps ?? null;
        if (!port) problems.push(t.portMissing(m.name));
        else if (l.kind === 'bond' && port.master !== l.name)
          problems.push(t.notInBond(m.name, l.name));
        else if (!port.up) problems.push(t.portDown(m.name));
        else if (speed !== null && speed !== l.gbps * 1000)
          problems.push(t.portSpeed(m.name, gbe(speed / 1000), gbe(l.gbps)));
      }
      const names = l.members.map((m) => m.name).join(', ');
      // Virtual cards tell no speed: up, but not proven to run as planned.
      const told = l.members.every((m) => (nic(m.name)?.speedMbps ?? null) !== null);
      const speed = told ? gbe(l.gbps) : null;
      if (problems.length > 0) {
        // A single port is named in its own problem already.
        const single = l.kind === 'nic' && l.members.length === 1;
        add(
          lines,
          step,
          'fail',
          single ? problems.join('; ') : `${l.name}: ${problems.join('; ')}`,
        );
      } else
        add(
          lines,
          step,
          'pass',
          l.kind === 'bond' ? t.bondUp(l.name, names, speed) : t.portUp(names, speed),
        );
    }

    // Jumbo frames: MTU on the interfaces, and pings that get through unfragmented.
    const jumbo = [
      ...plan.links.filter((l) => l.mtu === 9000).map((l) => l.name),
      ...plan.bridges.filter((b) => b.mtu === 9000).map((b) => b.name),
    ];
    for (const name of jumbo) {
      const found = iface(name);
      if (!found) continue; // reported as missing above
      const mtu = found.mtu;
      if (mtu >= 9000) add(lines, key('network.mtu'), 'pass', t.mtu(name, mtu));
      else add(lines, key('network.mtu'), 'fail', t.mtuWrong(name, mtu, 9000));
    }
    // Without pings the jumbo frames are not proven: the switch may still drop them.
    if (live.pings === null)
      add(lines, jumbo.length > 0 ? key('network.mtu') : null, 'unknown', t.noPings);
    else {
      const failed = live.pings.filter((p) => !p.ok);
      for (const p of failed)
        add(lines, p.mtu > 1500 ? key('network.mtu') : null, 'fail', t.pingFailed(p.target, p.mtu));
      const ok = live.pings.filter((p) => p.ok);
      if (ok.length > 0) add(lines, null, 'pass', t.pingsOk(ok.length));
      if (ok.some((p) => p.mtu > 1500))
        groups.set(key('network.mtu'), [...(groups.get(key('network.mtu')) ?? []), 'pass']);
    }

    // Time and repository.
    if (live.timeSynced === null) add(lines, key('repos.time'), 'unknown', t.timeUnknown);
    else
      add(
        lines,
        key('repos.time'),
        live.timeSynced ? 'pass' : 'fail',
        live.timeSynced ? t.timeOk : t.timeOff,
      );
    const repo = config.backup.repository;
    if (f.repository === repo) add(lines, key('repos.configure'), 'pass', t.repository(repo));
    else add(lines, key('repos.configure'), 'fail', t.repositoryWrong(repo, f.repository));

    // The ZFS pool of the guests, and its storage in Proxmox VE.
    const { primary, zfs, bootDisk } = config.storage;
    if (primary === 'zfs-replication' && (zfs.place === 'own' || bootDisk === 'zfs-mirror')) {
      const step = 'storage.zfs-pools';
      const id = mainStorageId(config);
      const pools = f.setup?.zpools;
      // An imported cluster may call its storage and pool otherwise.
      if (id === ZFS_POOL && pools) {
        const pool = pools.find((p) => p.name === ZFS_POOL);
        if (!pool) add(lines, step, 'fail', t.poolMissing(ZFS_POOL));
        else if (!pool.health) add(lines, step, 'unknown', t.poolHealthUnknown(ZFS_POOL));
        else
          add(
            lines,
            step,
            pool.health === 'ONLINE' ? 'pass' : 'fail',
            t.pool(ZFS_POOL, pool.health),
          );
      }
      const storage = live.storageStatus?.find((s) => s.id === id);
      if (live.storageStatus === null) add(lines, step, 'unknown', t.storageUnknown);
      else if (!storage) add(lines, step, 'fail', t.storageMissing(id));
      else
        add(
          lines,
          step,
          storage.active ? 'pass' : 'fail',
          storage.active ? t.storageActive(id) : t.storageInactive(id),
        );
    }

    // Backup storage reachable from this server.
    if (config.backup.solution === 'pbs' || config.backup.solution === 'pbs+veeam') {
      const pbs = (live.storageStatus ?? []).filter((s) => s.type === 'pbs');
      if (live.storageStatus === null)
        add(lines, 'backup.pbs-connect', 'unknown', t.storageUnknown);
      else if (pbs.length === 0) add(lines, 'backup.pbs-connect', 'fail', t.pbsMissing);
      else
        for (const s of pbs)
          add(
            lines,
            'backup.pbs-connect',
            s.active ? 'pass' : 'fail',
            s.active ? t.pbsActive(s.id) : t.pbsInactive(s.id),
          );
    }
    return { node, collectedAt: f.collectedAt, lines };
  });

  // Cluster-wide: membership, quorum, Corosync links, Ceph health.
  const cluster: CheckLine[] = [];
  const read = nodes.map((n) => servers[String(n.index)]).filter((f): f is ServerFacts => !!f);
  if (nodes.length > 1 && read.length > 0) {
    const name = config.cluster.clusterName;
    const all = read.length === nodes.length;
    if (!all) add(cluster, 'cluster.verify', 'unknown', t.notAllRead(read.length, nodes.length));
    const wrong = read.filter(
      (f) => f.cluster?.name !== name || f.cluster.nodes.length !== nodes.length,
    );
    if (wrong.length > 0)
      add(
        cluster,
        'cluster.verify',
        'fail',
        t.clusterWrong(name, nodes.length, wrong.map((f) => f.host).join(', ')),
      );
    else add(cluster, 'cluster.verify', 'pass', t.clusterOk(name, nodes.length));
    const quorum = read.map((f) => f.live.quorate);
    if (quorum.includes(null)) add(cluster, 'cluster.verify', 'unknown', t.quorumUnknown);
    else if (quorum.every(Boolean)) add(cluster, 'cluster.verify', 'pass', t.quorate);
    else add(cluster, 'cluster.verify', 'fail', t.notQuorate);
    const online = read.map((f) => f.live.online?.length ?? null);
    if (online.every((o) => o === nodes.length))
      add(cluster, 'cluster.verify', 'pass', t.allOnline(nodes.length));
    else if (!online.includes(null))
      add(
        cluster,
        'cluster.verify',
        'fail',
        t.someOffline(Math.min(...(online as number[])), nodes.length),
      );
    const down = read.map((f) => f.live.corosyncDown);
    if (down.includes(null)) add(cluster, 'cluster.verify', 'unknown', t.corosyncUnknown);
    else if (down.every((d) => d === 0)) add(cluster, 'cluster.verify', 'pass', t.corosyncOk);
    else
      add(
        cluster,
        'cluster.verify',
        'fail',
        t.corosyncDown((down as number[]).reduce((a, b) => a + b, 0)),
      );
  }
  if (hasCeph(config) && read.length > 0) {
    const health = read.map((f) => f.live.cephHealth).find((h) => h);
    if (!health) add(cluster, null, 'unknown', t.cephUnknown);
    else add(cluster, null, health === 'HEALTH_OK' ? 'pass' : 'fail', t.ceph(health));
  }

  const passing: string[] = [];
  const failing: string[] = [];
  for (const [k, states] of groups) {
    if (states.includes('fail')) failing.push(k);
    else if (states.every((s) => s === 'pass')) passing.push(k);
  }
  return { servers: serverChecks, cluster, passing, failing };
}
