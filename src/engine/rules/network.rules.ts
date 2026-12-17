import { nicNameProblems } from '../../model/nicNames.ts';
import { planNetwork } from '../networkGenerator.ts';
import { sdnProblems } from '../sdnGenerator.ts';
import { DOCS, type Rule } from './types.ts';

/** Number of separate networks a design wants when VLANs are unavailable. */
function requiredNetworks(ctx: Parameters<Rule['evaluate']>[0]): number {
  const { config, d } = ctx;
  let n = 1; // management + VM traffic
  if (d.isCluster) n++; // Corosync
  if (
    d.isCluster &&
    config.storage.primary !== 'shared-file' &&
    config.storage.primary !== 'shared-block'
  )
    n++; // Ceph / replication
  if (config.storage.primary === 'shared-block' || config.storage.primary === 'shared-file') n++; // SAN/NAS
  return n;
}

export const networkRules: Rule[] = [
  {
    id: 'spof.single-nic',
    category: 'spof',
    label: 'Redundant network interfaces',
    step: 'network',
    field: 'network.nicGroups',
    docs: DOCS.network,
    evaluate: ({ config, d }) =>
      d.totalNics === 1
        ? {
            severity: config.cluster.haRequired ? 'critical' : d.isCluster ? 'warning' : 'info',
            title: 'Single NIC per node',
            detail:
              'One cable, port or NIC failure isolates the node, and all traffic (management, Corosync, storage, VMs) competes for the same link. Add at least a second NIC.',
            inputs: { nics: 1, cluster: d.isCluster, ha: config.cluster.haRequired },
          }
        : null,
  },
  {
    id: 'corosync.no-dedicated-link',
    category: 'corosync',
    label: 'Corosync can get its own link',
    step: 'network',
    field: 'network.nicGroups',
    docs: DOCS.cluster,
    evaluate: ({ config, d }) => {
      if (!d.isCluster || d.totalNics >= 3) return null;
      const severe = config.cluster.haRequired && d.isHyperConverged;
      return {
        severity: severe ? 'critical' : 'warning',
        title: 'No dedicated Corosync link',
        detail: severe
          ? 'Corosync must share links with Ceph. Ceph recovery or backfill can saturate them, delay Corosync tokens and make HA nodes self-fence (reboot). Add a NIC (1 GbE is enough) dedicated to Corosync.'
          : 'Corosync needs low, stable latency (< 5 ms). With ≤ 2 NICs it shares links with storage and migration traffic, which can cause token timeouts. A separate NIC — even 1 GbE — for Corosync link0 is recommended.',
        inputs: { nics: d.totalNics, ha: config.cluster.haRequired, ceph: d.isHyperConverged },
      };
    },
  },
  {
    id: 'corosync.single-link',
    category: 'corosync',
    label: 'Corosync has a redundant link',
    step: 'network',
    field: 'network.nicGroups',
    docs: DOCS.cluster,
    evaluate: ({ d }) =>
      d.isCluster && d.totalNics === 1
        ? {
            severity: 'warning',
            title: 'Only one Corosync link possible',
            detail:
              'Corosync (kronosnet) supports up to 8 links and fails over between them. With a single NIC there is no link1, so one port failure removes the node from the cluster.',
            inputs: { nics: 1 },
          }
        : null,
  },
  {
    id: 'spof.single-switch',
    category: 'spof',
    label: 'Switches are redundant',
    step: 'network',
    field: 'network.switch.redundantSwitches',
    docs: DOCS.network,
    evaluate: ({ config, d }) =>
      d.isCluster && config.cluster.haRequired && !config.network.switch.redundantSwitches
        ? {
            severity: 'warning',
            title: 'Single switch is a single point of failure',
            detail:
              'If the only switch fails, every node loses Corosync at once and the whole cluster stops, HA included. Use two switches (MLAG/stacking) or at least put Corosync link1 on a second, independent switch.',
            inputs: { ha: true, redundantSwitches: false },
          }
        : null,
  },
  {
    id: 'network.no-vlan',
    category: 'network',
    label: 'Traffic can be separated',
    step: 'network',
    field: 'network.switch.vlan8021q',
    docs: DOCS.network,
    evaluate: (ctx) => {
      const { config, d } = ctx;
      const needed = requiredNetworks(ctx);
      return !config.network.switch.vlan8021q && d.totalNics < needed
        ? {
            severity: 'warning',
            title: 'Not enough NICs to separate traffic without VLANs',
            detail: `This design needs ${needed} separate networks (management/VMs, Corosync, storage…) but has ${d.totalNics} NIC${d.totalNics === 1 ? '' : 's'} and no 802.1Q VLANs. Traffic types will share one untagged network.`,
            inputs: { vlan: false, nics: d.totalNics, needed },
          }
        : null;
    },
  },
  {
    id: 'network.dedicated-storage-ports',
    category: 'network',
    label: 'Dedicated storage network has ports',
    step: 'network',
    field: 'network.nicGroups',
    docs: DOCS.network,
    evaluate: ({ config, d }) =>
      config.storage.dedicatedStorageNetwork && d.totalNics < 3 && !d.isFullMesh
        ? {
            severity: 'warning',
            title: 'Dedicated storage network with too few NICs',
            detail: `A dedicated storage network needs its own ports. With ${d.totalNics} NIC${d.totalNics === 1 ? '' : 's'} either storage shares links with other traffic or something else loses redundancy.`,
            inputs: { nics: d.totalNics, dedicated: true },
          }
        : null,
  },
  {
    id: 'network.slow-links',
    category: 'network',
    label: 'Links fast enough for migration and storage',
    step: 'network',
    field: 'network.nicGroups',
    docs: DOCS.network,
    evaluate: ({ config, d }) =>
      d.isCluster &&
      !d.isHyperConverged &&
      d.fastestNicGbps < 10 &&
      config.storage.primary !== 'zfs-replication'
        ? {
            severity: 'warning',
            title: 'Shared storage over sub-10 GbE links',
            detail: `All guest disk I/O goes over the network to the ${config.storage.primary === 'shared-block' ? 'SAN' : 'NAS'}. At ${d.fastestNicGbps} GbE this becomes the bottleneck for VMs, live migration and backups; 10 GbE or more is recommended.`,
            inputs: { fastest: d.fastestNicGbps, storage: config.storage.primary },
          }
        : null,
  },
  {
    id: 'network.lacp-unsupported',
    category: 'network',
    label: 'Bonding mode',
    step: 'network',
    field: 'network.switch.lacp8023ad',
    docs: DOCS.network,
    evaluate: ({ config, d }) =>
      d.totalNics >= 2 && !config.network.switch.lacp8023ad
        ? {
            severity: 'info',
            title: 'Bonds will use active-backup',
            detail:
              'Without LACP (802.3ad) on the switch, bonds fail over but do not aggregate bandwidth. active-backup needs no switch configuration and works across two independent switches.',
            inputs: {},
          }
        : null,
  },
  {
    id: 'network.mlag-without-lacp',
    category: 'network',
    label: 'Redundant switches and bonding agree',
    step: 'network',
    field: 'network.switch.lacp8023ad',
    docs: DOCS.network,
    evaluate: ({ config }) =>
      config.network.switch.redundantSwitches && !config.network.switch.lacp8023ad
        ? {
            severity: 'info',
            title: 'Redundant switches without LACP',
            detail:
              'MLAG/stacking is typically used to build one LACP bond across both switches. Without LACP, connect each bond member to a different switch and use active-backup.',
            inputs: {},
          }
        : null,
  },
  {
    id: 'network.jumbo-frames',
    category: 'network',
    label: 'Jumbo frames',
    step: 'network',
    field: 'network.jumboFramesStorage',
    docs: DOCS.network,
    evaluate: ({ config, d }) =>
      config.network.jumboFramesStorage &&
      (d.isCluster || config.storage.primary.startsWith('shared'))
        ? {
            severity: 'info',
            title: 'Verify MTU 9000 end to end',
            detail:
              'A single port left at MTU 1500 causes hard-to-debug stalls (small packets work, large ones are dropped). After setup, test every storage path with `ping -M do -s 8972 <peer>`.',
            inputs: {},
          }
        : null,
  },
  {
    id: 'network.sdn',
    category: 'network',
    label: 'SDN prerequisites',
    step: 'network',
    field: 'network.sdn',
    docs: DOCS.sdn,
    evaluate: ({ config }) => {
      if (config.network.stack !== 'sdn') return null;
      const type = config.network.sdn.zoneType;
      const detail = {
        vlan: 'VLAN zones tag guest traffic on the VM bridge: allow every VNet tag on the node switch ports (trunk). Changes take effect only after Apply.',
        vxlan:
          'VXLAN tunnels guest traffic between the nodes over the management network. Guests must use an MTU 50 bytes below the underlay (1450 on a 1500 network), or the underlay needs jumbo frames.',
        evpn: 'EVPN routes between VNets on the nodes (anycast gateway) using BGP. Install frr-pythontools on every node, set the guest MTU 50 bytes below the underlay, and make the exit nodes reachable from your upstream router.',
        simple:
          'Simple zones create an isolated bridge on every node: guests on different nodes cannot reach each other, and SNAT is the only way out. Good for labs, not for HA guests.',
      }[type];
      return {
        severity: 'info',
        title: `SDN ${type === 'simple' ? 'simple' : type.toUpperCase()} zone`,
        detail,
        inputs: { zone: type },
      };
    },
  },
  {
    id: 'sdn.config',
    category: 'network',
    label: 'SDN zone and VNets are valid',
    step: 'network',
    field: 'network.sdn',
    docs: DOCS.sdn,
    overridable: false,
    evaluate: ({ config }) => {
      const problems = sdnProblems(config, planNetwork(config)).filter(
        (p) => p.severity === 'critical',
      );
      if (!problems.length) return null;
      return {
        severity: 'critical',
        title: `Invalid SDN configuration`,
        detail: `${problems.map((p) => p.message).join('; ')}.`,
        inputs: { problems: problems.map((p) => p.message).join('|') },
      };
    },
  },
  {
    id: 'sdn.overlap',
    category: 'network',
    label: 'Guest networks are separate from infrastructure',
    step: 'network',
    field: 'network.sdn',
    docs: DOCS.sdn,
    evaluate: ({ config }) => {
      const problems = sdnProblems(config, planNetwork(config)).filter(
        (p) => p.severity === 'warning',
      );
      if (!problems.length) return null;
      return {
        severity: 'warning',
        title: `SDN design needs attention`,
        detail: `${problems.map((p) => p.message).join('; ')}.`,
        inputs: { problems: problems.map((p) => p.message).join('|') },
      };
    },
  },
  {
    id: 'sdn.vlan-switch',
    category: 'network',
    label: 'VLAN zone has switch VLAN support',
    step: 'network',
    field: 'network.switch.vlan8021q',
    docs: DOCS.sdn,
    evaluate: ({ config }) =>
      config.network.stack === 'sdn' &&
      config.network.sdn.zoneType === 'vlan' &&
      !config.network.switch.vlan8021q
        ? {
            severity: 'warning',
            title: 'SDN VLAN zone without switch VLAN support',
            detail:
              'VLAN zone VNets send 802.1Q-tagged frames, which a switch without VLAN support drops. Enable VLANs on the switch, or use a VXLAN/EVPN zone that tunnels over the existing network.',
            inputs: { zone: 'vlan', vlan: false },
          }
        : null,
  },
  {
    id: 'network.vlan-aware-without-8021q',
    category: 'network',
    label: 'VLAN-aware bridges have VLAN support',
    step: 'backup',
    field: 'backup.features.vlanAwareBridges',
    docs: DOCS.network,
    evaluate: ({ config }) =>
      config.backup.features.vlanAwareBridges && !config.network.switch.vlan8021q
        ? {
            severity: 'warning',
            title: 'VLAN-aware bridges without switch VLAN support',
            detail:
              'Tagged guest traffic is dropped by a switch without 802.1Q. Enable VLANs on the switch ports (trunk), or turn off VLAN-aware bridges.',
            inputs: { vlanAware: true, vlan: false },
          }
        : null,
  },
  {
    id: 'network.nic-names',
    category: 'network',
    label: 'NIC names are unique',
    step: 'network',
    field: 'network.nicNames',
    docs: DOCS.network,
    overridable: false,
    evaluate: ({ config }) => {
      const problems = nicNameProblems(config);
      if (problems.length === 0) return null;
      return {
        severity: 'critical',
        title: `Conflicting NIC name${problems.length === 1 ? '' : 's'}`,
        detail: `${problems
          .map(
            (p) =>
              `${p.node === null ? '' : `${config.network.addressing.nodeNamePrefix}${p.node} `}${p.nic.slot}: ${p.message}`,
          )
          .join('; ')}. The generated /etc/network/interfaces would be invalid.`,
        inputs: { names: problems.map((p) => `${p.node ?? '*'}:${p.nic.name}`).join(',') },
      };
    },
  },
];
