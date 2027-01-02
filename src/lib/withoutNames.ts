// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { directoriesOf, OWN_REALM, peopleOf, withPeople } from '../model/people.ts';
import { allNodes } from '../engine/networkRenderer.ts';
import { mainStorageId } from '../model/extraStorage.ts';
import { createDefaultConfig } from '../model/defaults.ts';
import {
  DEFAULT_NAMING,
  type PortLink,
  type ProjectConfig,
  type ProjectData,
} from '../model/schema.ts';

const PLAIN = createDefaultConfig(new Date(0));
const EXAMPLE = 'example.com';
/** What an open change is called then. */
export const NAMELESS_CHANGE = 'Change';

/**
 * A design without the names in it: who it is for and by, people, what servers, devices, rooms
 * and storages are called, and what the user wrote. The design itself stays the same, IP
 * addresses included, as it means nothing without them. What refers to a name follows it.
 */
export function configWithoutNames(config: ProjectConfig): ProjectConfig {
  const c = structuredClone(config);
  const { meta, cluster, network, storage, backup, security, notifications } = c;
  meta.name = PLAIN.meta.name;
  // Whose key it is can be looked up, and these keep the names of what they are about.
  delete meta.guestKey;
  delete meta.hidden;
  delete meta.kept;
  cluster.clusterName = PLAIN.cluster.clusterName;
  delete c.migration.host;
  delete c.migration.user;
  delete c.migration.folder;

  network.naming = { ...structuredClone(DEFAULT_NAMING), start: network.naming.start };
  network.addressing.nodeNamePrefix = PLAIN.network.addressing.nodeNamePrefix;
  network.addressing.domain = PLAIN.network.addressing.domain;
  delete network.addressing.timeServers;
  delete network.sockets;
  network.sdn.zoneId = PLAIN.network.sdn.zoneId;
  const mainAt = network.sdn.vnets.findIndex((v) => v.id === network.sdn.mainVnet);
  if (mainAt >= 0) network.sdn.mainVnet = `vnet${mainAt + 1}`;
  else delete network.sdn.mainVnet;
  const vnets = new Map(network.sdn.vnets.map((v, i) => [v.id, `vnet${i + 1}`]));
  network.sdn.vnets = network.sdn.vnets.map((v, i) => ({ ...v, id: `vnet${i + 1}`, alias: '' }));

  const ids = new Map<string, string>();
  const main = mainStorageId(config);
  delete storage.mainName;
  delete storage.arrayDisks;
  delete storage.ceph.pool;
  delete network.bridge;
  if (network.vlanNames)
    network.vlanNames = Object.fromEntries(Object.keys(network.vlanNames).map((v) => [v, '']));
  if (network.serverNets) network.serverNets = network.serverNets.map((n) => ({ ...n, name: '' }));
  if (network.guestVlans) network.guestVlans = network.guestVlans.map((v) => ({ ...v, name: '' }));
  if (network.devices)
    network.devices = network.devices.map(({ device, ...d }, i) => ({
      ...{ ...d, name: `Device ${i + 1}` },
      // The key of a storage has its name in it.
      ...(device && !/^(?:nas|san|fc)-/.test(device) && { device }),
    }));
  const bridges = new Map((network.bridges ?? []).map((b, i) => [b.name, `vmbr${i + 1}`]));
  const onBridge = (l: PortLink) => (l.bridge ? { ...l, bridge: bridges.get(l.bridge)! } : l);
  if (network.bridges)
    network.bridges = network.bridges.map((b) => ({ ...b, name: bridges.get(b.name)!, note: '' }));
  // Who routes a network is said by its name.
  if (network.router?.routes)
    network.router = {
      ...network.router,
      routes: Object.fromEntries(
        Object.entries(network.router.routes).flatMap(([key, way]) => {
          const m = /^(vnet|bridge):(.*)$/.exec(key);
          const now = m && (m[1] === 'vnet' ? vnets : bridges).get(m[2]!);
          return m ? (now ? [[`${m[1]}:${now}`, way]] : []) : [[key, way]];
        }),
      ),
    };
  if (network.portLayout) network.portLayout = network.portLayout.map(onBridge);
  for (const own of Object.values(network.nodePorts ?? {}))
    if (own.portLayout) own.portLayout = own.portLayout.map(onBridge);
  ids.set(main, mainStorageId(c));
  storage.extra = storage.extra.map((s, i) => {
    ids.set(s.id, `storage-${i + 1}`);
    const plain = { ...s, id: `storage-${i + 1}` };
    delete plain.arrayDisks;
    return plain;
  });
  const hosts = allNodes(c);
  const renamed = new Map(allNodes(config).map((n, i) => [n.hostname, hosts[i]!.hostname]));
  delete backup.datastore;
  delete backup.product;
  delete backup.pbsStorage;
  // Still one of its own, or its jobs would be those of the whole datastore.
  if (backup.pbsNamespace) backup.pbsNamespace = 'cluster';
  if (backup.jobs)
    backup.jobs = backup.jobs.map((j) => ({
      ...j,
      // An ID can be a name somebody gave.
      id: undefined,
      storage: j.storage && (ids.get(j.storage) ?? 'backup'),
      pool: j.pool && 'pool',
      node: j.node && (renamed.get(j.node) ?? ''),
    }));

  // Everybody keeps their rights, and those of one directory stay together.
  const directories = [...new Set([security.realm, ...directoriesOf(c)])].filter(
    (r) => r !== OWN_REALM,
  );
  const directory = (realm: string) =>
    realm === OWN_REALM ? realm : `corp${directories.indexOf(realm) || ''}`;
  const people = peopleOf(c).map((p, i) => ({
    ...p,
    name: `admin${i + 1}`,
    realm: directory(p.realm),
  }));
  security.realm = directory(security.realm);
  const anonymous = withPeople({ security }, people).security;
  delete security.about;
  Object.assign(security, anonymous);
  delete security.sourceNames;
  if (security.acme?.email) security.acme.email = `admin@${EXAMPLE}`;
  // Still set, so that the design does not ask for them again.
  const mail = (address: string) => address && `admin@${EXAMPLE}`;
  notifications.mailto = mail(notifications.mailto);
  notifications.mailtoMore &&= notifications.mailtoMore.map((_, i) => `admin${i + 2}@${EXAMPLE}`);
  notifications.mails &&= notifications.mails.map((m, k) => ({
    ...m,
    to: m.to.map((_, i) => `team${k + 2}-${i + 1}@${EXAMPLE}`),
  }));
  delete c.monitoring.organization;
  delete c.monitoring.bucket;
  notifications.smtpServer &&= `mail.${EXAMPLE}`;
  notifications.gotifyUrl &&= `https://gotify.${EXAMPLE}`;
  c.install.mailto = mail(c.install.mailto);

  c.rooms.names = ['', '', '', ''];
  c.report = { ...c.report, customer: '', company: '', intro: '' };
  delete c.report.help;
  if (c.order) {
    // Models, articles and who gets the order are the user's own words.
    delete c.order.own;
    delete c.order.models;
    // What somebody was offered is between them and the supplier.
    delete c.order.prices;
    delete c.order.exact;
    delete c.order.delivery;
    // It holds the words of their own lines.
    delete c.order.sent;
  }
  if (c.racks) {
    for (const list of Object.values(c.racks.rooms ?? {})) for (const r of list ?? []) r.name = '';
    if (c.racks.own)
      c.racks.own = c.racks.own.map((x, i) => (x.name ? { ...x, name: `Device ${i + 1}` } : x));
  }
  // How the switches were drawn, and the numbers of ports: their keys have names of storages in them.
  delete c.network.switch.drawn;
  const { oob } = c.network;
  const unnamed = <T>(list: Record<string, T>) =>
    Object.fromEntries(Object.entries(list).filter(([key]) => !/^(?:nas|san|fc)-/.test(key)));
  if (oob.hosts) oob.hosts = unnamed(oob.hosts);
  if (oob.given) oob.given = unnamed(oob.given);
  delete oob.noPort;
  // A NAS or a UPS has its name in the key as well.
  if (c.network.jackOn)
    c.network.jackOn = Object.fromEntries(
      Object.entries(c.network.jackOn).filter(([key]) => /^oob\/bmc-/.test(key)),
    );
  if (c.network.devicePorts)
    c.network.devicePorts = Object.fromEntries(
      Object.entries(c.network.devicePorts).filter(([key]) => !key.startsWith('nas-')),
    );
  if (c.network.portVlans)
    c.network.portVlans = Object.fromEntries(
      Object.entries(c.network.portVlans).filter(([key]) => !/^(?:nas|san|ups)/.test(key)),
    );
  if (c.network.jackKept)
    c.network.jackKept = c.network.jackKept.filter((key) => /^oob\/bmc-/.test(key));
  // The port of a cable is kept by the key of its device: that of a storage has its name in it.
  for (const f of Object.values(c.switchFaces?.faces ?? {})) {
    const named = (key: string) => /^(?:nas|san|fc)-/.test(key);
    if (f?.place) f.place = Object.fromEntries(Object.entries(f.place).filter(([k]) => !named(k)));
    if (f?.moved) f.moved = f.moved.filter((k) => !named(k));
  }
  if (c.switchFaces?.own)
    c.switchFaces.own = c.switchFaces.own.map(({ device, ...x }, i) => ({
      ...x,
      name: x.name && `Device ${i + 1}`,
      note: '',
      // The key of a storage has its name in it.
      ...(device && !/^(?:nas|san|fc)-/.test(device) && { device }),
    }));
  return c;
}

/** The whole project without names; accepted risks have reasons in words, so they go too. */
export function projectWithoutNames(project: ProjectData): ProjectData {
  const { change, asRuns } = project;
  return {
    ...project,
    config: configWithoutNames(project.config),
    riskAcceptances: {},
    // The ticks of a change are kept by server name.
    checklistState: Object.fromEntries(
      Object.entries(project.checklistState).filter(([key]) => !key.startsWith('change.')),
    ),
    ...(change
      ? {
          change: {
            ...{ ...change, name: NAMELESS_CHANGE, guests: undefined, by: undefined },
            ...{ paused: undefined, prepared: undefined },
            before: configWithoutNames(change.before),
          },
        }
      : {}),
    ...(asRuns ? { asRuns: configWithoutNames(asRuns) } : {}),
  };
}
