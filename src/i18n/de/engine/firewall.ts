// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { Translation } from '../../types.ts';
import type { firewall as en } from '../../en/engine/firewall.ts';

/** Texte des Firewall-Plans (src/engine/firewall.ts). */
export const firewall: Translation<typeof en> = {
  // Word for word as it was: the cluster script compares the file with the one on the servers.
  header: [
    'Proxmox-VE-Firewall, erzeugt von StrataProx.',
    'Ausgeschaltet geschrieben (enable: 0): Das Cluster-Skript fragt am Ende, ob es sie einschalten soll.',
  ],
  ipset: {
    storage: 'Speichernetz',
    monitoring: 'Monitoring-System',
    manager: 'Proxmox Datacenter Manager',
    management: 'Admin-Quellen: Weboberfläche, SSH und Konsolen',
    nodes: 'Management-Adressen der Server',
    corosync: 'Corosync-Links',
    migration: 'Migrationsnetz',
    ceph: 'Ceph-Netze',
  },
  rule: {
    ospf: 'OSPF zwischen den Servern (Full Mesh)',
    ping: 'Pings zwischen den Servern, für die Prüfungen',
    ups: 'USV-Status zwischen den Servern (NUT)',
    monitoring: 'API für das Monitoring-System',
    manager: 'API für den Datacenter Manager',
    gui: 'Weboberfläche und API von den Admin-Quellen',
    ssh: 'SSH von den Admin-Quellen',
    api: 'API zwischen den Servern',
    nodeSsh: 'SSH zwischen den Servern',
    corosync: 'Corosync',
    migrationSsh: 'Migration (sicher, über SSH)',
    migration: 'Migration',
    vxlan: 'SDN-VXLAN-Tunnel',
    bgp: 'SDN-EVPN (BGP)',
    cephMon: 'Ceph-Monitore (msgr2)',
    cephMonLegacy: 'Ceph-Monitore (msgr1)',
    cephOsd: 'Ceph-OSDs und -Manager',
  },
};
