// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { linkedPairs } from './peerFailure.ts';
import { simulateReal } from './onServers.ts';
import { switchWord } from './switchNames.ts';
import { siteName, siteOf, siteRoom, switchRoom } from '../model/derive.ts';
import { nameableDevices } from '../model/naming.ts';
import { twoStorageNetworks } from '../model/inactive.ts';
import { hasCeph, mainStorageId } from '../model/extraStorage.ts';
import { MESSAGES } from '../i18n/messages.ts';
import type { Locale } from '../i18n/types.ts';
import { isRouterPair, routerOf } from '../model/router.ts';
import type { ProjectConfig } from '../model/schema.ts';
import type { ChecklistStep } from './checklistGenerator.ts';
import { failureOptions, simulateFailure, type FailureScenario } from './failures.ts';
import type { NetworkPlan } from './networkGenerator.ts';
import { allNodes, roleIp } from './networkRenderer.ts';
import { letterOf, networkSwitches } from '../model/switches.ts';
import { uplinksOf } from './switchFailure.ts';

const siteOfRoom = (room: string): 0 | 1 => (room === 'b' ? 1 : 0);
/** Whether a SAN or NAS stands in the room. */
const storageIn = (config: ProjectConfig, site: 0 | 1): boolean =>
  nameableDevices(config).some((d) => /^(?:nas|san)-/.test(d.key) && d.room === siteRoom(site));

/**
 * Guided failover tests for the Verify stage (PLAN.md v1.6 item 5): one per failure the
 * simulation offers and the plan should survive. Each says what to do, what to expect (the
 * simulation's own report), what to watch and how to recover. A failure that is an outage
 * by design (the only switch, a standalone server) is a planning finding, not a test.
 */
export function failoverTests(
  config: ProjectConfig,
  plan: NetworkPlan,
  locale: Locale = 'en',
  /** With what no server has, which cannot be tested, but is not well either. */
  whole: { config: ProjectConfig; plan: NetworkPlan } = { config, plan },
): ChecklistStep[] {
  const t = MESSAGES[locale].engine.checklist['validate.failover'];
  const nodes = allNodes(config);
  const cluster = nodes.length > 1;
  const ceph = hasCeph(config);
  const ha = cluster && config.cluster.haRequired;
  const bonds = uplinksOf(plan).filter((l) => l.kind === 'bond');
  const host = (n: number) => nodes[n - 1]?.hostname ?? `#${n}`;
  // Watch from a server that stays up.
  const other = (n: number) => host(n === 1 ? 2 : 1);

  const steps: ChecklistStep[] = [];
  const add = (
    id: string,
    s: FailureScenario,
    title: string,
    action: string,
    watch: string[],
    recover: string,
  ) => {
    const sim = simulateReal(whole.config, whole.plan, { config, plan }, s, locale);
    // With two switches somebody has to try both, also the one the router hangs on: the test says it.
    if (sim.verdict === 'outage' && !(s.kind === 'switch' && networkSwitches(config).length > 1 && !sim.everything)) return; // prettier-ignore
    const expect = sim.effects.map((e) => e.text).join(' ') || t.nothing;
    steps.push({
      id,
      phase: 'validate',
      title,
      detail: `${action} ${t.expect} ${expect} ${recover}`,
      commands: watch.length ? watch.join('\n') : undefined,
      test: { action, expect, recover },
    });
  };
  const rings =
    cluster &&
    plan.assignments.filter((a) => a.role === 'corosync0' || a.role === 'corosync1').length > 1;
  const clusterWatch = (on: string) => [
    on,
    ...(cluster ? ['pvecm status', 'corosync-cfgtool -s'] : []),
    ...(ha ? ['ha-manager status'] : []),
    ...(ceph ? ['ceph -s'] : []),
  ];

  // Whether the failure takes the management network (SSH, web UI) away.
  const mgmt = plan.assignments.find((a) => a.role === 'management');
  const mgmtDown = (s: FailureScenario) =>
    mgmt !== undefined && simulateFailure(config, plan, s, locale).links[mgmt.link] === 'down';

  for (const o of failureOptions(config, plan, locale)) {
    const s = o.scenario;
    switch (s.kind) {
      case 'switch': {
        const letter = letterOf(config, s.index);
        const word = switchWord(config, s.index);
        add(
          `validate.fail-switch-${letter.toLowerCase()}`,
          s,
          t.switch.title(word),
          t.switch.action(word),
          [
            ...clusterWatch(mgmtDown(s) ? t.onConsole(host(1)) : t.on(host(1))),
            ...bonds.map((b) => `cat /proc/net/bonding/${b.name}`),
          ],
          t.switch.recover(word, rings),
        );
        break;
      }
      case 'server':
        add(
          'validate.fail-server',
          s,
          t.server.title(host(s.node)),
          t.server.action(host(s.node), config.network.oob.placement !== 'none'),
          clusterWatch(t.on(other(s.node))),
          t.server.recover(host(s.node), ceph),
        );
        break;
      case 'disk':
        if (s.zfs)
          add(
            'validate.fail-zfs-disk',
            s,
            t.zfsDisk.title(host(s.node)),
            t.zfsDisk.action(host(s.node)),
            [
              t.on(host(s.node)),
              `zpool status ${mainStorageId(config)}`,
              `zpool offline ${mainStorageId(config)} <DISK>`,
              `zpool status ${mainStorageId(config)}`,
            ],
            t.zfsDisk.recover(mainStorageId(config)),
          );
        else if (ceph)
          add(
            'validate.fail-osd',
            s,
            t.osd.title(host(s.node)),
            t.osd.action(host(s.node)),
            [
              t.on(host(s.node)),
              'ceph osd tree',
              'systemctl stop ceph-osd@<ID>',
              'ceph osd out <ID>',
              'ceph -s',
              'ceph osd df tree',
            ],
            t.osd.recover,
          );
        else if (config.storage.bootDisk === 'zfs-mirror')
          add(
            'validate.fail-boot-disk',
            s,
            t.bootDisk.title(host(s.node)),
            t.bootDisk.action(host(s.node)),
            [
              t.on(host(s.node)),
              'zpool status rpool',
              'zpool offline rpool <DISK>',
              'zpool status rpool',
            ],
            t.bootDisk.recover,
          );
        else if (config.storage.bootDisk === 'hw-raid')
          add(
            'validate.fail-boot-disk',
            s,
            t.bootDisk.title(host(s.node)),
            t.bootDisk.actionRaid(host(s.node)),
            [],
            t.bootDisk.recoverRaid,
          );
        // A single boot disk failing is the server failing: covered by that test.
        break;
      case 'bond-cable':
        add(
          `validate.fail-bond-${s.link}`,
          s,
          t.bond.title(s.link, host(s.node)),
          t.bond.action(s.link, host(s.node)),
          [
            t.on(host(s.node)),
            `cat /proc/net/bonding/${s.link}`,
            `ip -br link show master ${s.link}`,
          ],
          t.bond.recover(s.link),
        );
        break;
      case 'site': {
        const room = MESSAGES[locale].wizard.cluster.sites.roomOption(siteName(config, s.site));
        const stays = nodes.find((n) => siteOf(config, n.index) !== s.site);
        if (!stays) break;
        add(
          `validate.fail-room-${s.site === 0 ? 'a' : 'b'}`,
          s,
          t.room.title(room),
          t.room.action(
            room,
            networkSwitches(config).some((i) => siteOfRoom(switchRoom(config, i)) === s.site),
            storageIn(config, s.site),
          ),
          clusterWatch(mgmtDown(s) ? t.onConsole(stays.hostname) : t.on(stays.hostname)),
          t.room.recover(room, ceph),
        );
        break;
      }
      case 'router': {
        // One alone would simply be off: there is nothing to see but the outage.
        const router = routerOf(config);
        if (!router || !isRouterPair(router)) break;
        const { gateway } = config.network.addressing;
        add(
          'validate.fail-firewall',
          s,
          t.firewall.title,
          t.firewall.action,
          [t.on(host(1)), `ping -c 30 ${gateway}`],
          t.firewall.recover,
        );
        break;
      }
      case 'mesh-cable': {
        const c = plan.mesh!.cabling[s.cable]!;
        const mode = plan.mesh!.mode;
        const routing =
          mode === 'frr-openfabric'
            ? ["vtysh -c 'show openfabric topology'"]
            : mode === 'frr-ospf'
              ? ["vtysh -c 'show ip ospf neighbor'", "vtysh -c 'show ip route ospf'"]
              : [];
        const peer = roleIp(plan, plan.mesh!.role, nodes[c.b.node - 1]!) ?? '<PEER-IP>';
        add(
          'validate.fail-mesh',
          s,
          t.mesh.title(host(c.a.node), host(c.b.node)),
          t.mesh.action(host(c.a.node), host(c.b.node), c.a.port),
          [t.on(host(c.a.node)), ...routing, `ping -c 3 ${peer}`, ...(ceph ? ['ceph -s'] : [])],
          t.mesh.recover,
        );
        break;
      }
      case 'peer': {
        // One of two that are a bundle: nothing to see.
        if (!linkedPairs(config).some((x) => x.cables === 1 && x.pair.every((i) => s.pair.includes(i)))) break; // prettier-ignore
        const [a, b] = s.pair.map((i) => switchWord(config, i)) as [string, string];
        add(
          'validate.fail-peer',
          s,
          t.peer.title(a, b),
          t.peer.action(a, b),
          clusterWatch(t.on(host(1))),
          t.peer.recover,
        );
        break;
      }
      case 'storage':
        // One controller of two; the whole storage is an outage by design.
        if (s.controller)
          add(
            'validate.fail-controller',
            s,
            t.controller.title(mainStorageId(config)),
            t.controller.action,
            [t.on(host(1)), 'pvesm status', config.storage.primary === 'shared-file' ? `ls /mnt/pve/${mainStorageId(config)}` : 'multipath -ll'], // prettier-ignore
            t.controller.recover,
          );
        break;
    }
  }
  // The one thing two paths are for; the simulation of a cable only knows bonds.
  const [one, two] = (['storage', 'storage2'] as const).map((r) => plan.assignments.find((a) => a.role === r)); // prettier-ignore
  if (one && two && one.link !== two.link && twoStorageNetworks(config)) {
    const action = t.path.action(one.link, host(1));
    steps.push({
      ...{ id: 'validate.fail-san-path', phase: 'validate', title: t.path.title(host(1)) },
      detail: `${action} ${t.expect} ${t.path.expect} ${t.path.recover(one.link)}`,
      commands: [t.on(host(1)), 'multipath -ll', `ip -br link show ${one.link}`].join('\n'),
      test: { action, expect: t.path.expect, recover: t.path.recover(one.link) },
    });
  }
  return steps;
}

/** The failures no test is made of, as something stops then: what fails, and what follows. */
export function failuresThatStop(
  config: ProjectConfig,
  plan: NetworkPlan,
  locale: Locale = 'en',
): { title: string; effect: string }[] {
  // Each server by name: of one alone somebody concludes that the others are no problem (round 27).
  return failureOptions(config, plan, locale, true).flatMap((o) => {
    const sim = simulateFailure(config, plan, o.scenario, locale);
    if (sim.verdict !== 'outage') return [];
    const effect = sim.effects.filter((e) => e.severity === 'critical').map((e) => e.text).join(' '); // prettier-ignore
    return [{ title: o.label, effect }];
  });
}
