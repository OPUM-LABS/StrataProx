// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

/**
 * What a finding says about a cluster that runs already, where it differs from the plan of a new
 * one; by rule id. It takes the place of a title that never changes and of the detail.
 */
export const running: Record<string, { title?: string; detail?: string }> = {
  'spof.boot-disk': {
    detail:
      'If this disk fails, the server stops, has to be installed again and join the cluster again. A mirror can only be made by installing the server again, so do it one server at a time, best together with another replacement. Until then, keep a spare disk at hand.',
  },
  'network.jumbo-frames': {
    detail:
      'A single port left at MTU 1500 causes hard-to-debug stalls (small packets work, large ones are dropped). Test every storage path with `ping -M do -s 8972 <peer>`, again after each change to a switch.',
  },
  'network.sdn-for-cluster': {
    detail:
      'With Linux bridges every guest VLAN is set up on each server by hand, and a server that misses one cannot run the guests that use it, which breaks migration and HA. Proxmox SDN defines the VLANs once for the whole cluster. The two work side by side, so guests can move to it one after the other.',
  },
  'quorum.qdevice-placement': {
    title: 'The QDevice belongs outside the cluster',
    detail:
      'Check that corosync-qnetd runs on a host that does not depend on the cluster (not a VM inside it), ideally on separate power and network paths.',
  },
  'network.oob-none': {
    title: 'No out-of-band management',
    detail:
      'Without BMC access (iDRAC, iLO, IPMI), a server that loses its network can only be fixed on site. Most servers have such a port already: connect it to a small management network and change the factory password.',
  },
  'operations.only-root': {
    title: 'Everyone signs in as root',
    detail:
      'Everyone signing in as root@pam shares one password, and the task log cannot say who changed what. Give each person an admin account with a second factor (Datacenter → Permissions), and keep root for the console.',
  },
  'power.no-ups': {
    title: 'No UPS',
  },
  'backup.none': {
    title: 'No backups',
    detail:
      'HA, RAID, Ceph replication and snapshots protect against hardware failure — not against deletion, corruption, ransomware or a lost cluster. Set up a backup target, best a Proxmox Backup Server on hardware of its own.',
  },
};
