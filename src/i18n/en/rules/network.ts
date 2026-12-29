import type { SubnetProblem } from '../../../engine/addressPlan.ts';
import type { TrafficRole } from '../../../model/schema.ts';
import type { PortLayoutProblem } from '../../../engine/networkGenerator.ts';
import type { SdnProblemText } from '../../../engine/sdnGenerator.ts';
import type { SdnZoneType } from '../../../model/schema.ts';

const ZONE: Record<SdnZoneType, string> = {
  vlan: 'VLAN',
  vxlan: 'VXLAN',
  evpn: 'EVPN',
  simple: 'Simple',
};

/** One problem of the IP plan's networks as a sentence; `name` gives a network's name. */
function subnetProblem(p: SubnetProblem, name: (n: TrafficRole | 'oob') => string): string {
  switch (p.code) {
    case 'overlap':
      return `the subnets of ${name(p.a)} and ${name(p.b)} overlap`;
    case 'gatewayOutside':
      return `the gateway ${p.gateway} is not a host address in the management subnet ${p.subnet}`;
    case 'gatewayIsServer':
      return `${p.host} has the same address as the gateway (${p.gateway})`;
    case 'serversDontFit':
      return `not all servers fit in the subnet ${p.subnet} (${name(p.network)})`;
    case 'sameAddress':
      return `${p.a} and ${p.b} have the same address ${p.address}`;
    case 'oobDontFit':
      return `${p.ports === 1 ? '1 maintenance port gets' : `${p.ports} maintenance ports get`} no address in the subnet ${p.subnet}: choose a larger one`;
  }
}

/** One SDN problem as a sentence. The English text is also the acceptance fingerprint. */
function sdnProblem(p: SdnProblemText): string {
  switch (p.code) {
    case 'noVnets':
      return `Zone ${p.zone} has no VNets — guests cannot attach to it`;
    case 'duplicateId':
      return `VNet ID ${p.id} is used twice`;
    case 'duplicateTag':
      return `${p.id} and ${p.other} use the same tag ${p.tag}`;
    case 'tagRange':
      return `${p.id}: VLAN tag ${p.tag} is above 4094 (VLAN zones use 802.1Q IDs)`;
    case 'infraVlan':
      return `${p.id} uses VLAN ${p.tag}, which also carries the host’s own ${p.role} traffic — guests would join that network`;
    case 'gatewayWithoutSubnet':
      return `${p.id}: a gateway needs a subnet`;
    case 'gatewayOutside':
      return `${p.id}: gateway ${p.gateway} is outside ${p.subnet}`;
    case 'gatewayReserved':
      return `${p.id}: gateway ${p.gateway} is the network or broadcast address`;
    case 'infraOverlap':
      return `${p.id}: subnet ${p.subnet} overlaps the ${p.role} network ${p.infraSubnet}`;
    case 'vnetOverlap':
      return `${p.id} and ${p.other} have overlapping subnets`;
    case 'noGateway':
      return `${p.id}: ${ZONE[p.zone]} zones route on the servers — without a subnet and gateway its guests cannot leave the VNet`;
    case 'noCoreRoute':
      return `EVPN zone ${p.zone}: no BGP peering with the core routers, so the network outside the cluster does not know ${p.subnets} — add the core routers, set static routes on the core towards the exit nodes, or enable SNAT`;
  }
}

/** A NIC name problem: `where` is "pve2 nic3" or "nic3"; `message` the English conflict text. */
export interface NicNameIssue {
  where: string;
  message: string;
}

/** Texts of the rules in src/engine/rules/network.rules.ts, keyed by rule id (see cluster.ts). */
export const network = {
  /** Ends a finding on ports that only some servers have. */
  onServers: (hosts: string) => `This is about ${hosts}.`,
  portNamesOf: (hosts: string) =>
    `The port names are those on ${hosts}; other servers call theirs differently.`,
  /** Not a rule: the sentence for one SDN problem (also used by the SDN section). */
  sdnProblem,
  subnetProblem,
  'network.subnets': {
    label: 'Subnets and gateway fit together',
    title: 'Subnets do not fit together',
    /** `problems`: sentences from subnetProblem(), joined with "; ". */
    detail: (problems: string) =>
      `${problems[0]!.toUpperCase()}${problems.slice(1)}. Change this under Networking → Networks.`,
  },
  'network.collision': {
    label: 'Networks on one port can be told apart',
    title: 'Two networks cannot be told apart',
    untagged: (a: string, b: string) => `${a} and ${b} are both untagged on one port`,
    vlan: (a: string, b: string, vlan: number) => `${a} and ${b} are both in VLAN ${vlan}`,
    detail: (pairs: string) =>
      `${pairs}. For the switch that is a single network, so the addresses of one of them would be left out. Give it a VLAN of its own, or let it use the other network.`,
  },
  'network.address-conflict': {
    label: 'No IP address is used twice',
    title: 'IP address used twice',
    conflict: (address: string, device: string, other: string) =>
      `${address}: ${device} and ${other}`,
    detail: (conflicts: string) =>
      `${conflicts}. Two devices with the same address disturb each other. Change it under Networking → Addresses.`,
  },
  'network.address-outside': {
    label: 'Devices are in their network',
    title: 'Device is outside its network',
    device: (device: string, address: string, subnet: string) =>
      `${device} (${address}) is not in ${subnet}`,
    detail: (devices: string) =>
      `${devices}. Its traffic then goes through the gateway instead of directly: slower, and dependent on the router.`,
  },
  'network.firewall-vm': {
    label: 'The way between the networks does not depend on the cluster',
    title: 'The firewall runs on the cluster it serves',
    detail: (cluster: boolean, pair: boolean) =>
      `After a power failure there is no internet and no way between the networks until ${cluster ? 'the cluster has its majority' : 'the server runs'} and ${pair ? 'one of the VMs' : 'the VM of the firewall'} has started. Let it start before all other guests, and have a computer or a port in the network of the servers, so that you get to them without it.`,
  },
  'spof.router-one-switch': {
    label: 'The way to the internet reaches both switches',
    title: {
      router: (letter: string) => `The internet router is connected to switch ${letter} only`,
      firewall: (letter: string) => `The firewall is connected to switch ${letter} only`,
    },
    detail: {
      router:
        'When this switch fails, the guests have no internet and reach no other network, although there is a second switch. Keep a cable ready for the other one, or use a firewall with a cable to each.',
      firewall:
        'When this switch fails, the guests have no internet and reach no other network, although there is a second switch. A second cable to the other switch closes the gap: as LACP when the switches act as one, otherwise as a failover pair.',
    },
  },
  'rooms.between': {
    label: 'The line between the rooms is enough',
    title: {
      none: 'Nothing connects the two rooms yet',
      copper: 'Copper cables between the rooms',
      fibres: 'Too few fibres between the rooms',
    },
    none: (fibres: number, other: number) =>
      `The plan needs ${[fibres ? `${fibres} fibres` : '', other ? `${other} copper or ready-made cables` : ''].filter(Boolean).join(' and ')} between them. Between two buildings, laying them takes weeks: settle it before you order anything.`,
    fewFibres: (need: number, have: number) =>
      `The plan needs ${need} single fibres, and ${have} are free. Put both switches where most servers stand, use the faster ports, or have more fibres laid.`,
    copper: (n: number) =>
      `${n === 1 ? '1 cable does' : `${n} cables do`} not go over the fibres of the building: RJ45, DAC and AOC. Between buildings copper also brings lightning and different earths into the servers. Choose fibre for these cables, or a switch in each room.`,
  },
  'network.plug-fits': {
    label: 'Every cable fits its port',
    title: (n: number, onlyModules: boolean) =>
      onlyModules
        ? n === 1
          ? '1 cable needs a module at the switch'
          : `${n} cables need a module at the switch`
        : n === 1
          ? '1 cable does not fit its switch port'
          : `${n} cables do not fit their switch ports`,
    detail: (no: boolean, module: boolean) =>
      [
        no &&
          'The plug of a DAC or a transceiver does not go into an RJ45 jack, nor RJ45 into a QSFP slot.',
        module &&
          'An RJ45 cable goes into an SFP slot only with a copper module (RJ45), one for each. At 10 GbE it gets warm and reaches about 30 m, and not every switch takes one: ask its maker.',
        'Put the cable into another port, choose another cable at the server ports or on the card of the switch port, or correct the connector of the switch port in its picture.',
      ]
        .filter(Boolean)
        .join(' '),
    item: (face: string, port: string, has: string, takes: string) =>
      `${has} into ${takes}: ${face}, port ${port}`,
  },
  'spof.single-router': {
    label: 'The way to the internet is there twice',
    title: { router: 'Only one internet router', firewall: 'Only one firewall' },
    detail: {
      router:
        'When it fails, the guests have no internet and reach no other network; the cluster itself goes on. Keep its settings saved outside of it, so that another one takes its place quickly.',
      firewall:
        'When it fails, the guests have no internet and reach no other network; the cluster itself goes on. A second one that takes over closes the gap. Without it, keep the settings saved outside of it and know which device takes its place.',
    },
  },
  'spof.single-nic': {
    label: 'Redundant network interfaces',
    title: 'Single NIC per server',
    detail:
      'One cable, port or NIC failure isolates the server, and all traffic (management, Corosync, storage, VMs) competes for the same link. Add at least a second NIC.',
  },
  'corosync.no-dedicated-link': {
    titleShared: 'Corosync shares its ports',
    detailShared: (others: string) =>
      `With these ports, none is left for Corosync alone: every link shares its port with ${others}. When it is busy, Corosync’s messages are late, and with HA a server can then restart itself. Two more ports of 1 GbE are enough for it.`,
    label: 'Corosync can get its own link',
    title: 'No dedicated Corosync link',
    detailHaCeph:
      'Corosync must share links with Ceph. Ceph recovery or backfill can saturate them, delay Corosync tokens and make HA servers self-fence (reboot). Add a NIC (1 GbE is enough) dedicated to Corosync.',
    detail:
      'Corosync needs low, stable latency (< 5 ms). With ≤ 2 NICs it shares links with storage and migration traffic, which can cause token timeouts. A separate NIC — even 1 GbE — for Corosync link0 is recommended.',
    detailMoved: (others: string) =>
      `Corosync shares its ports with: ${others}. When they are busy, its messages are late, and with HA a server can then restart itself. Arranged by StrataProx, it would have a quiet port.`,
  },
  'corosync.single-link': {
    label: 'Corosync has a redundant link',
    title: 'Only one Corosync link possible',
    detail:
      'Corosync (kronosnet) supports up to 8 links and fails over between them. With a single NIC there is no link1, so one port failure removes the server from the cluster.',
  },
  'spof.single-switch': {
    label: 'Switches are redundant',
    title: 'Single switch is a single point of failure',
    detail:
      'If the only switch fails, every server loses Corosync at once and the whole cluster stops, HA included. Use two switches (MLAG/stacking) or at least put Corosync link1 on a second, independent switch.',
  },
  'spof.single-uplink': {
    label: 'VMs, storage and Corosync survive the loss of a switch',
    title: (links: string) => `Only on one switch: ${links}`,
    what: (traffic: ('vm' | 'ceph' | 'storage' | 'corosync')[]) =>
      traffic
        .map((x) => ({ vm: 'VMs', ceph: 'Ceph', storage: 'storage', corosync: 'Corosync' })[x])
        .join(', '),
    detail: (fences: boolean) =>
      `There are two switches, but these links are a single port to one of them. If that switch fails, this traffic stops on every server${fences ? ', and without Corosync HA restarts all servers at once' : ''}. Give each of these links a second port of the same speed, or move the network to two ports that work together.`,
    detailApart:
      'On these servers all cables of the link go to one switch, unlike on the others. If that switch fails, this traffic stops there. Plug one of the cables into another switch.',
  },
  'network.management-one-switch': {
    label: 'The web interface survives the loss of a switch',
    title: (link: string) => `Management only on one switch: ${link}`,
    detail:
      'If that switch fails, the guests go on, but the web interface and SSH of every server are out of reach until it is back. A second port of the same speed, on the other switch, keeps the way in open.',
  },
  'network.oob-none': {
    label: 'Out-of-band management is planned',
    title: 'No out-of-band management planned',
    detail:
      'Without BMC access (iDRAC, iLO, IPMI), a server that loses its network can only be fixed on site, and a storage controller only from its own network. Plan a small management network for the BMCs and management ports (Networking → Switches & cables, Remote maintenance).',
  },
  'network.oob-shared': {
    label: 'Out-of-band management has its own switch',
    title: 'Out-of-band management shares the cluster switches',
    detail:
      'A failed cluster switch then also takes the remote console of the servers on it, right when you need it. A small 1 GbE switch for it alone keeps that way in.',
  },
  'network.switch-vlan': {
    label: 'Every switch can separate its networks',
    title: (letters: string) => `Switch ${letters} cannot separate the networks on it`,
    detail: (letters: string[]) =>
      `Several networks share a port there, or have a VLAN, and ${letters.length === 1 ? 'this switch does' : 'these switches do'} not know VLANs. Put these ports on another switch, or take one that can.`,
  },
  'network.no-vlan': {
    label: 'Traffic can be separated',
    title: 'Not enough NICs to separate traffic without VLANs',
    detail: (needed: number, nics: number) =>
      `This design needs ${needed} separate networks (management/VMs, Corosync, storage…) but has ${nics} NIC${nics === 1 ? '' : 's'} and no 802.1Q VLANs. Traffic types will share one untagged network.`,
  },
  'network.dedicated-storage-ports': {
    label: 'Dedicated storage network has ports',
    title: 'No ports left for the dedicated storage network',
    detail: (link: string) =>
      `A dedicated storage network is chosen, but the storage shares ${link} with the VMs: there is no free port that is fast enough. Add two ports of 10 GbE or more, or move one of the two to other ports.`,
  },
  'network.slow-links': {
    label: 'Links fast enough for migration and storage',
    title: 'Shared storage over sub-10 GbE links',
    detail: (target: 'SAN' | 'NAS', gbps: number) =>
      `All guest disk I/O goes over the network to the ${target}. At ${gbps} GbE this becomes the bottleneck for VMs, live migration and backups; 10 GbE or more is recommended.`,
  },
  'network.lacp-unsupported': {
    label: 'Bonding mode',
    title: 'Bonds will use active-backup',
    detail:
      'Without LACP (802.3ad) on the switch, bonds fail over but do not aggregate bandwidth. active-backup needs no switch configuration and works across two independent switches.',
  },
  'network.mlag-without-lacp': {
    label: 'Two switches and the bonds agree',
    title: 'Two switches without LACP',
    detail:
      'Connect each link of a bond to a different switch: the bond uses one at a time and changes over when a switch fails. If the switches can act as one (MLAG or stacking), LACP would use both links at once.',
  },
  'network.jumbo-frames': {
    label: 'Jumbo frames',
    title: 'Verify MTU 9000 end to end',
    detail:
      'A single port left at MTU 1500 causes hard-to-debug stalls (small packets work, large ones are dropped). After setup, test every storage path with `ping -M do -s 8972 <peer>`.',
  },
  'network.sdn': {
    label: 'SDN prerequisites',
    title: (zone: SdnZoneType) => `SDN ${zone === 'simple' ? 'simple' : zone.toUpperCase()} zone`,
    detail: {
      vlan: 'VLAN zones tag guest traffic on the VM bridge: allow every VNet tag on the server switch ports (trunk). Changes take effect only after Apply.',
      vxlan:
        'VXLAN tunnels guest traffic between the servers over the management network. Guests must use an MTU 50 bytes below the underlay (1450 on a 1500 network), or the underlay needs jumbo frames.',
      evpn: 'EVPN routes between VNets on the servers (anycast gateway) using BGP. Install frr-pythontools on every server, set the guest MTU 50 bytes below the underlay, and make the exit nodes reachable from your upstream router.',
      simple:
        'Simple zones create an isolated bridge on every server: guests on different servers cannot reach each other, and SNAT is the only way out. Good for labs, not for HA guests.',
    } satisfies Record<SdnZoneType, string>,
  },
  'sdn.config': {
    label: 'SDN zone and VNets are valid',
    title: 'Invalid SDN configuration',
    /** `problems`: sentences from sdnProblem(), joined with "; ". */
    detail: (problems: string) => `${problems}.`,
  },
  'sdn.overlap': {
    label: 'Guest networks are separate from infrastructure',
    title: 'SDN design needs attention',
    /** `problems`: sentences from sdnProblem(), joined with "; ". */
    detail: (problems: string) => `${problems}.`,
  },
  'network.sdn-for-cluster': {
    label: 'Cluster defines its guest networks with SDN',
    title: 'Guest networks without SDN',
    detail:
      'Without SDN a guest network is only a number: every VM has its VLAN tag, and nothing says which networks exist or who may use them. Proxmox SDN defines them once for the whole cluster, with a name and permissions, and writes them to every server (Datacenter → SDN). It is worth it with many networks or several people; a few VLANs on one bridge work well without it.',
  },
  'sdn.vlan-switch': {
    label: 'VLAN zone has switch VLAN support',
    title: 'SDN VLAN zone without switch VLAN support',
    detail:
      'VLAN zone VNets send 802.1Q-tagged frames, which a switch without VLAN support drops. Enable VLANs on the switch, or use a VXLAN/EVPN zone that tunnels over the existing network.',
  },
  'sdn.slow-tunnels': {
    label: 'VXLAN/EVPN tunnels run on fast ports',
    title: (zone: string, gbps: number) => `${zone} tunnels run over ${gbps} GbE`,
    detail: (link: string, gbps: number, vmLink: string, vmGbps: number) =>
      `The tunnels use the management network, so all VM traffic between servers shares ${link} (${gbps} GbE) with it, while ${vmLink} (${vmGbps} GbE) carries none of it. Move the management network to ${vmLink}, or use a VLAN zone.`,
  },
  'network.vlan-aware-without-8021q': {
    label: 'VLAN-aware bridges have VLAN support',
    title: 'VLAN-aware bridges without switch VLAN support',
    detail:
      'Tagged guest traffic is dropped by a switch without 802.1Q. Enable VLANs on the switch ports (trunk), or turn off VLAN-aware bridges.',
  },
  'network.host-names': {
    label: 'Server and device names are unique',
    title: 'A name is used twice',
    detail: (names: string) =>
      `More than one server or device is called ${names}. Change the name of its own or the start number under “Names”: in a cluster and in DNS every name can exist only once.`,
  },
  'network.nic-names': {
    label: 'NIC names are unique',
    title: (count: number) => `Conflicting NIC name${count === 1 ? '' : 's'}`,
    detail: (issues: NicNameIssue[]) =>
      `${issues.map((i) => `${i.where}: ${i.message}`).join('; ')}. The generated /etc/network/interfaces would be invalid.`,
  },
  'network.port-layout': {
    label: 'The ports arranged by hand add up',
    title: 'The ports arranged by hand do not add up',
    detail: (problems: PortLayoutProblem[]) =>
      problems
        .map((p) => {
          switch (p.code) {
            case 'missingPorts':
              return `${p.count} assigned port${p.count === 1 ? ' no longer exists' : 's no longer exist'} (NICs were removed); assign the current ports again.`;
            case 'noFrontend':
              return 'No link carries the VM bridge; the fastest link is used for it.';
            case 'mixedSpeeds':
              return `${p.link} bonds ports of different speeds; LACP only aggregates ports of the same speed.`;
            case 'meshPorts':
              return `The full mesh needs ${p.expected} mesh port${p.expected === 1 ? '' : 's'} per server, ${p.got} ${p.got === 1 ? 'is' : 'are'} assigned; mesh traffic falls back to the switched network.`;
            case 'lacpUnsupported':
              return `${p.links.join(', ')} ${p.links.length === 1 ? 'uses' : 'use'} LACP, but the switch has no LACP; use active-backup or enable LACP on the switch.`;
          }
        })
        .join(' '),
  },
  'network.slow-switch-ports': {
    label: 'Every cable is in a switch port that is fast enough',
    title: (n: number) =>
      n === 1 ? 'A cable is in a slow switch port' : `${n} cables are in slow switch ports`,
    detail: (slow: boolean, links: boolean) =>
      [
        slow &&
          'The connection only gets as fast as the port, and a plug for SFP+ does not fit into an RJ45 port.',
        links &&
          'What goes from one switch to the other has to fit through the cables between them, and a faster port is free.',
        'Move them in the picture of the switches, or change the speed of the ports there.',
      ]
        .filter(Boolean)
        .join(' '),
    port: (face: string, port: string, cable: string, speed: string, needs: string | null) =>
      `${face}, port ${port} (${speed}): ${cable}${needs ? `, ${needs}` : ''}`,
  },
  'network.switch-alone': {
    label: 'Every switch is connected to something',
    title: (switches: string) => `Nothing is plugged into: ${switches}`,
    detail:
      'No server, no device and no other switch has a cable to it, so nothing there reaches the rest of the network. Enter its cable to another switch in both pictures (“Other device”), or remove the switch.',
  },
  'network.switch-ports': {
    label: 'The switches have enough ports',
    title: 'Not enough switch ports',
    detail: (needed: number, available: number, letters: string[], switches: number) =>
      `The servers need ${needed} port${needed === 1 ? '' : 's'} on ${switches === 1 ? 'the switch' : `Switch ${letters.join(' and ')}`}, but only ${available} ${available === 1 ? 'is' : 'are'} free. Use a larger switch, fewer cables per server, or more switches; the peer link and uplinks need ports of their own.`,
    noPort: (what: string) =>
      `No free port on the switch is fast enough for: ${what}. Enter more or faster ports under Switches, or use fewer cables.`,
  },
};
