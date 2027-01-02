// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { CableKind } from '../../../model/schema.ts';
import type { SubnetProblem } from '../../../engine/addressPlan.ts';
import type { TrafficRole } from '../../../model/schema.ts';
import type { PortLayoutProblem } from '../../../engine/networkGenerator.ts';
import type { SdnProblemText } from '../../../engine/sdnGenerator.ts';
import type { SdnZoneType } from '../../../model/schema.ts';

const CABLE: Record<CableKind, string> = {
  copper: 'copper cable (RJ45)',
  dac: 'DAC',
  aoc: 'AOC',
  multimode: 'fibre multimode',
  singlemode: 'fibre single-mode',
};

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
    case 'bridgeOverlap':
      return `${p.bridge} has a subnet that overlaps with ${name(p.b)}, so each server would have two addresses in one network`;
    case 'netOverlap':
      return `the subnets of ${p.a} and ${p.b} overlap`;
    case 'netVlan':
      return `${p.net} is on no server, because something else uses VLAN ${p.vlan} there already`;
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
    case 'nameTaken':
      return `${p.id} is already the name of a bridge, bond or port of the servers`;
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
    detailServers: (problems: string) =>
      `${problems[0]!.toUpperCase()}${problems.slice(1)}. Change this under Networking → Addresses, at the server.`,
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
  'network.cable-too-long': {
    label: 'Every cable reaches as far as it has to',
    title: 'A cable is longer than its kind is made',
    cable: (kind: CableKind, speed: string, length: number, reach: number) =>
      `${CABLE[kind]}, ${speed}, ${length} m (reaches ${reach} m)`,
    detail: (cables: string) =>
      `${cables}. It would be on the order list like this. Take fibre for the long way, or correct the length: at the server ports, or on the card of the switch port.`,
  },
  'network.pair-one-cable': {
    label: 'Switches that act as one have two cables between them',
    title: 'One cable holds two switches together',
    titlePlain: 'Only one cable between the two switches',
    detailPlain: (lacp: boolean) =>
      `They cannot act as one, so each server uses one of them and changes over only when its own cable goes down. If the cable between the switches breaks, all cables of the servers stay up: nothing changes over, and whatever is used on the other switch is out of reach. Nothing reports a fault either. ${lacp ? 'Plug in a second cable of the same speed, and make both of them one bundle (LAG).' : 'A second cable would be a loop here, as a bundle needs LACP and these switches have none: keep a spare cable beside them, or take switches with LACP.'}`,
    detail:
      'If it fails, each of the two believes that it is alone. Depending on the maker, one of them then switches its ports off, or both go on and the bonds of the servers no longer work. Two cables avoid that.',
  },
  'network.switch-loop': {
    label: 'The cables between the switches make no loop',
    title: (switches: string) => `${switches}: more than one way between them`,
    detail:
      'These cables are not one LAG, so they are a loop: spanning tree has to block one of them, or the network stands still.',
    why: {
      lacp: 'One of the switches is without LACP. With it, the cables work as one; else take the second one out.',
      speed: 'A LAG takes only cables of one speed. Give both the same, or take one out.',
      ring: 'Make two of the switches act as one, take one cable out, or check that spanning tree is on at every one of them.',
    },
  },
  'network.time-server-here': {
    label: 'The time comes from outside the cluster',
    title: 'A time server has the address of a server',
    one: (address: string, host: string) => `${address} is ${host}`,
    detail: (list: string) =>
      `${list}. That server would ask itself, and the others would follow a clock nobody sets. Enter another one under Networking → Networks.`,
  },
  'network.address-outside': {
    label: 'Devices are in their network',
    title: 'Device is outside its network',
    titleRuns: 'A device is reached through the router',
    detailRuns: (devices: string) =>
      `${devices}. That works, and depends on the router: with it, the servers lose this device too. Leave its address as it is unless you plan to move it.`,
    titleFar: 'A device elsewhere has an address from here',
    detailFar: (devices: string) =>
      `${devices}: it stands at another site, but its address is one of a network of this cluster. The servers look for it here and do not find it. Enter the address it has over there.`,
    device: (device: string, address: string, subnet: string) =>
      `${device} (${address}) is not in ${subnet}`,
    detail: (devices: string, free: string) =>
      `${devices}. Its traffic then goes through the gateway instead of directly: slower, and dependent on the router.${free && ` Free in its network: ${free}. Enter it here, and give the device the same address.`}`,
  },
  'network.storage-beside': {
    label: 'Storages are in the storage network',
    title: 'A storage is not in the storage network',
    detail: (devices: string) =>
      `${devices}. It keeps working where it is, but its traffic does not go over the storage network. To move it, give it an address there, then change the VLAN of its switch ports and its entry in Proxmox VE.`,
  },
  'network.switch-more-ports': {
    label: 'The switches have ports for the new cables',
    title: (switches: string) => `${switches}: ports for the new cables?`,
    detail: (what: string) =>
      `The new cables need ports the switches had no use for until now (${what}). Look whether they have free ones, and enter their real ports under Networking → Switches & cables.`,
  },
  'network.guest-outside': {
    label: 'VMs are in their network',
    title: (n: number) =>
      n === 1 ? 'A VM is outside its network' : `${n} VMs are outside their network`,
    detail:
      'The fixed address does not belong to the network the VM is in: it reaches neither its gateway nor the others there. Change the address, or put the VM into the network it is meant for.',
    note: (address: string, subnet: string) => `${address} is not in ${subnet}`,
  },
  'network.router-port': {
    label: 'No network of the servers is on a cable to the internet router',
    title: (nets: string) => `On the cable to the internet router: ${nets}`,
    detail: (port: string) =>
      `${port} goes straight to the internet router, not to a switch: over it the servers do not find each other, and their network is open to the internet line. Put it on another port, or plug this one into a switch.`,
  },
  'network.router-many': {
    label: 'The internet router can keep the networks apart',
    title: (n: number) => `The internet router has to connect ${n} networks`,
    detail: (nets: string) =>
      `${nets}. Can yours keep several networks apart (VLANs, with rules between them)? The box of an internet line often knows one network only. A firewall can do it.`,
  },
  'network.plain-together': {
    label: 'Networks without a VLAN number do not meet on a switch',
    title: (nets: string) => `One network on the switch: ${nets}`,
    detail:
      'They go to the same switches untagged, and none has a number: the switch puts them all into one VLAN, and VMs on a further bridge are then in the network of the servers. Give each its number under Networking → Networks, so that whoever sets up the switch keeps them apart.',
    unsaid:
      'They leave the servers untagged, and nobody has written down their numbers. If the switch puts them into different VLANs, enter those under Networking → Networks: nothing changes on the servers by it. If not, they are one network.',
  },
  'network.vms-moved': {
    label: 'The change leaves every VM its network',
    title: (n: number) =>
      n === 1 ? 'A VM ends up in another network' : `${n} VMs end up in another network`,
    cut: (n: number) =>
      n === 1 ? 'A VM loses its network with this change' : `${n} VMs lose their network with this change`, // prettier-ignore
    detail:
      'Nobody touches these VMs, but the bridge or VLAN they are in changes. Give it a port of its own with its VLAN again, or move the VMs first.',
    none: (network: string) => `${network} reaches nothing any more`,
    away: (n: number) =>
      n === 1 ? 'A VM cannot be moved to every server any more' : `${n} VMs cannot be moved to every server any more`, // prettier-ignore
    into: (network: string, where: string) => `${network} is ${where} then`,
    notOn: (network: string, hosts: string) => `${network} is not on ${hosts} as before`,
  },
  'network.mtu-differs': {
    label: 'Every network has one packet size on all servers',
    title: (nets: string) => `Not the same packet size on every server: ${nets}`,
    at: (mtu: number, hosts: string) => `MTU ${mtu} on ${hosts}`,
    detail: (nets: string) =>
      `${nets}. Small packets get through and large ones are lost, so the network looks fine and stalls. It happens where the management network runs untagged on the same port as the storage: put it on another port there, or turn off large packets for all servers.`,
  },
  'network.vm-cut-off': {
    label: 'The firewall and the backup server get into the networks they serve',
    title: 'A VM cannot get into the network it is there for',
    firewall: (networks: string) =>
      `The firewall runs as a VM, but no bridge for VMs leads into these networks: ${networks}. The servers would have no gateway there.`,
    backup: (network: string) =>
      `The backup server runs as a VM and has its address in ${network}, but no bridge for VMs leads there.`,
    detail: 'Put the network on the ports of the VMs, or use a device of its own.',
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
        'When this switch fails, the VMs have no internet and reach no other network, although there is a second switch. Keep a cable ready for the other one, or use a firewall with a cable to each.',
      firewall:
        'When this switch fails, the VMs have no internet and reach no other network, although there is a second switch. A second cable to the other switch closes the gap: as LACP when the switches act as one, otherwise as a failover pair.',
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
    copper: (n: number, bothRooms: boolean) =>
      `${n === 1 ? '1 cable does' : `${n} cables do`} not go over the fibres of the building: RJ45, DAC and AOC. Between buildings copper also brings lightning and different earths into the servers. ${bothRooms ? 'Each room has a switch already, and every server has a cable to both: choose fibre for those that go across. Two switches in each room would avoid them, but StrataProx plans two in all, so ask your network supplier for that' : 'Choose fibre for these cables, or a switch in each room'}.`,
  },
  'network.switches-apart': {
    label: 'All switches reach each other',
    title: (switches: string) => `No cable to the other switches: ${switches}`,
    detail: (shared: boolean, servers: string) =>
      [
        servers
          ? `${servers} cannot reach the other servers like this.`
          : shared
            ? 'The same networks run on switches without a way to each other. As soon as one server uses its cable here and another one its cable there, they no longer find each other.'
            : 'What is plugged in there reaches nothing on the others.',
        'Plug in a cable between the switches; it carries the VLANs both sides need.',
      ].join(' '),
  },
  'network.vlan-mixed': {
    label: 'All switches know the VLANs, or none does',
    title: (switches: string) => `Knows no VLANs, while others do: ${switches}`,
    detail: (switches: string) =>
      `On the other switches the networks have numbers, on ${switches} everything is one network without a number. What is plugged in there does not reach its own network on the others, and sees those it should not. Use a switch that knows VLANs (802.1Q), or turn them on for it.`,
  },
  'network.bridge-port': {
    label: 'Further bridges are on ports of their own',
    title: (bridge: string, net: string) => `VMs on ${bridge} are in the network ${net}`,
    hit: (bridge: string, port: string, net: string) => `${bridge} is on ${port}, with ${net}`,
    detail: (hits: string) =>
      `${hits}. The port carries that network untagged, so everything on the bridge is in it as well: with a WAN bridge that is the internet. Give the bridge a port of its own, or move the network elsewhere.`,
  },
  'network.oob-vlan': {
    label: 'Remote maintenance has a VLAN of its own',
    title: (nets: string) => `Remote maintenance shares its VLAN with ${nets}`,
    titleManagement: 'Remote maintenance is in the network of the management',
    detailManagement:
      'That is common, and fine for smaller installations. Two things to know: whoever gets into this network also reaches the consoles of the servers (iLO, iDRAC) and can switch them off, and if this network fails, the consoles are out of reach too. A network of its own avoids the first, a switch of its own the second.',
    detailOthers: (nets: string) =>
      `${nets} and the remote maintenance are both in the network of the management. Whoever is in it reaches the consoles of the servers (iLO, iDRAC) and can switch them off. Give one of them a network of its own.`,
    detail: (vlan: number) =>
      `Both are in VLAN ${vlan}. Whoever is in it reaches the consoles of the servers (iLO, iDRAC) and can switch them off. Give remote maintenance a VLAN nothing else uses.`,
  },
  'network.no-number': {
    label: 'Networks on different ports have different VLANs',
    title: (n: number) => `${n} networks are one on the switch`,
    one: (net: string) => `${net} is in VLAN 1`,
    detail: (nets: string, tagOne: boolean) =>
      `${nets}: without a number, or with 1, a switch puts them all into the same network, whichever port they are on.${tagOne ? ' The bridge of the VMs also lets only VLANs from 2 on through.' : ''} Give each one a number of its own.`,
  },
  'corosync.busy-link': {
    label: 'Nothing heavy runs beside a Corosync link',
    title: (beside: string, link: string) => `${beside} on the port of ${link}`,
    detail: (port: string) =>
      `When ${port} is full, this link of Corosync drops out, and the other one is the only one left. Move the heavy network to a faster port, or let StrataProx arrange the ports.`,
  },
  'network.storage-behind': {
    label: 'The storage has the fastest ports',
    title: (ceph: boolean) => `${ceph ? 'Ceph' : 'The storage'} has slower ports than the VMs`,
    detail: (storage: string, slow: number, vm: string, fast: number) =>
      `${storage} has ports of ${slow} Gbit/s, ${vm} of the VMs has ${fast}. Every write of a VM goes over the storage network, several times with copies: it gains more from the fast ports.`,
  },
  'network.oob-unrouted': {
    label: 'What routes remote maintenance reaches it',
    title: {
      firewall: 'The firewall has no cable to remote maintenance',
      router: 'The router has no cable to remote maintenance',
    },
    detail: (name: string) =>
      `It is to connect that network with the others, but nothing goes to Switch ${name}. Plug in one of its ports there (click a free port, “One more cable of a device”), or say under “Routed by” (Networks → Management) that nothing does: then one reaches the consoles only on site.`,
  },
  'network.plugged-nowhere': {
    label: 'Everything plugged in is in a network',
    title: (n: number) =>
      n === 1
        ? 'A device is plugged in, and in no network'
        : `${n} devices are plugged in, and in no network`,
    detail:
      'No VLAN is chosen for these ports, so the switch gives them what its maker has set. Click the port under Networking → Switches & cables and choose its VLAN.',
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
    detail: ({ no, module, optics }: { no: boolean; module: boolean; optics: boolean }) =>
      [
        no &&
          'The plug of a DAC or a transceiver does not go into an RJ45 jack, nor RJ45 into a QSFP slot. SFP, SFP+ and SFP28 are small, QSFP+ and QSFP28 twice as wide: neither goes into the other.',
        optics &&
          'A module for fibre has one speed: in a slower port it gives no link. Take modules of the speed of the port, or faster ports.',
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
    assumed: 'assumed, as nobody has entered it: Networking → Networks',
    title: { router: 'Only one internet router', firewall: 'Only one firewall' },
    detail: {
      router:
        'When it fails, the VMs have no internet and reach no other network; the cluster itself goes on. Keep its settings saved outside of it, so that another one takes its place quickly.',
      firewall:
        'When it fails, the VMs have no internet and reach no other network; the cluster itself goes on. A second one that takes over closes the gap. Without it, keep the settings saved outside of it and know which device takes its place.',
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
      'Corosync (kronosnet) supports up to 8 links and fails over between them. With a single NIC both links run over the same port, so one port failure removes the server from the cluster.',
  },
  'spof.single-switch': {
    label: 'Switches are redundant',
    title: 'Single switch is a single point of failure',
    detailNoHa:
      'If the only switch fails, the servers lose each other and their VMs lose the network until it is replaced. Use two switches (MLAG/stacking), or keep a spare one ready.',
    detail:
      'If the only switch fails, every server loses Corosync at once and the whole cluster stops, HA included. Use two switches (MLAG/stacking) or at least put Corosync link1 on a second, independent switch.',
  },
  'spof.single-uplink': {
    label: 'VMs, storage and Corosync survive the loss of a switch',
    title: (links: string) => `Only on one switch: ${links}`,
    onBridge: (bridge: string) => `VMs on ${bridge}`,
    at: (link: string, hosts: string) => `${link} on ${hosts}`,
    what: (traffic: ('vm' | 'ceph' | 'storage' | 'corosync')[]) =>
      traffic
        .map((x) => ({ vm: 'VMs', ceph: 'Ceph', storage: 'storage', corosync: 'Corosync' })[x])
        .join(', '),
    detail: (fences: boolean) =>
      `There is more than one switch, but all cables of these links go to one of them. If that switch fails, this traffic stops on every server${fences ? ', and without Corosync HA restarts all servers at once' : ''}. Give each of these links a second port of the same speed, or plug one of its cables into another switch.`,
    detailLeftOut:
      'On these servers the second cable of the link was left out, so one switch takes all of it along. Plug it in again under Networking → Server ports: click the link there, then “Each port by itself”. Or accept it.',
    alone: (hosts: string, ha: boolean) =>
      `All cables of Corosync go there on ${hosts}: with that switch ${hosts.includes(',') ? 'these servers lose' : 'this server loses'} the cluster${ha ? ', and HA restarts it' : ''}.`.replace(
        'restarts it.',
        hosts.includes(',') ? 'restarts them.' : 'restarts it.',
      ),
    stops: (sw: string) =>
      `If ${sw} fails, the servers left have no majority any more: the whole cluster stands still, and nothing starts elsewhere.`,
    detailApart:
      'On these servers all cables of the link go to one switch, unlike on the others. If that switch fails, this traffic stops there. Plug one of the cables into another switch.',
  },
  'network.management-one-switch': {
    label: 'The web interface survives the loss of a switch',
    title: (link: string) => `Management only on one switch: ${link}`,
    detail:
      'If that switch fails, the VMs go on, but the web interface and SSH of every server are out of reach until it is back. A second port of the same speed, on the other switch, keeps the way in open.',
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
      `All VM disk I/O goes over the network to the ${target}. At ${gbps} GbE this becomes the bottleneck for VMs, live migration and backups; 10 GbE or more is recommended.`,
  },
  'network.slow-migration': {
    label: 'VMs move over a fast port',
    title: (gbps: number) => `VMs move over a port with ${gbps} GbE`,
    detail: (link: string, gbps: number, fast: number) =>
      `Migration runs on ${link} (${gbps} GbE), although there are ports with ${fast} GbE. Emptying a server before maintenance then takes many times as long, and fills that port meanwhile. Put Migration on a faster one.`,
  },
  'network.lacp-unsupported': {
    label: 'Bonding mode',
    title: 'Bonds will use active-backup',
    detail:
      'Without LACP (802.3ad) on the switch, bonds fail over but do not aggregate bandwidth. active-backup needs no switch configuration and works across two independent switches.',
  },
  'network.mlag-without-lacp': {
    label: 'Two switches and the bonds agree',
    title: 'Two switches that do not act as one',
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
      vlan: 'VLAN zones tag VM traffic on the VM bridge: allow every VNet tag on the server switch ports (trunk). Changes take effect only after Apply.',
      vxlan:
        'VXLAN tunnels VM traffic between the servers over the management network. VMs must use an MTU 50 bytes below the underlay (1450 on a 1500 network), or the underlay needs jumbo frames.',
      evpn: 'EVPN routes between VNets on the servers (anycast gateway) using BGP. Install frr-pythontools on every server, set the MTU of the VMs 50 bytes below the underlay, and make the exit nodes reachable from your upstream router.',
      simple:
        'Simple zones create an isolated bridge on every server: VMs on different servers cannot reach each other, and SNAT is the only way out. Good for labs, not for HA VMs.',
    } satisfies Record<SdnZoneType, string>,
  },
  'sdn.config': {
    label: 'SDN zone and VNets are valid',
    title: 'Invalid SDN configuration',
    /** `problems`: sentences from sdnProblem(), joined with "; ". */
    detail: (problems: string) => `${problems}.`,
  },
  'sdn.overlap': {
    label: 'Networks of VMs are separate from infrastructure',
    title: 'SDN design needs attention',
    /** `problems`: sentences from sdnProblem(), joined with "; ". */
    detail: (problems: string) => `${problems}.`,
  },
  'network.sdn-for-cluster': {
    label: 'Cluster defines the networks of its VMs with SDN',
    title: 'Networks of VMs without SDN',
    detail:
      'Without SDN a network for VMs is only a number: every VM has its VLAN tag, and nothing says which networks exist or who may use them. Proxmox SDN defines them once for the whole cluster, with a name and permissions, and writes them to every server (Datacenter → SDN). It is worth it with many networks or several people; a few VLANs on one bridge work well without it.',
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
      'Tagged VM traffic is dropped by a switch without 802.1Q. Enable VLANs on the switch ports (trunk), or turn off VLAN-aware bridges.',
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
              return `${p.links.join(', ')} ${p.links.length === 1 ? 'uses' : 'use'} LACP, ${p.apart ? 'but the two switches cannot act as one: a bundle over both does not come up. Use active-backup, or switches with MLAG or stacking.' : 'but the switch has no LACP; use active-backup or enable LACP on the switch.'}`;
          }
        })
        .join(' '),
  },
  'network.slow-switch-ports': {
    label: 'Every cable is in a switch port that is fast enough',
    title: (n: number) =>
      n === 1 ? 'A cable is in a slow switch port' : `${n} cables are in slow switch ports`,
    detail: (slow: boolean, links: boolean, smaller: boolean) =>
      [
        slow && 'The connection only gets as fast as the port.',
        smaller &&
          'SFP28 slots of the servers run at 10 GbE in SFP+ ports, if the network card can do that: ask for it. The order list has the cables for these ports.',
        links &&
          'What goes from one switch to the other has to fit through the cables between them, and both switches have faster ports free.',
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
      'No server, no device and no other switch has a cable to it, so nothing there reaches the rest of the network. For a switch that is there for remote maintenance alone, choose it under Networking → Switches & cables, Remote maintenance. Otherwise plug in a cable to another switch, or remove it.',
  },
  'network.switch-ports': {
    label: 'The switches have enough ports',
    title: 'Not enough switch ports',
    detail: (needed: number, available: number, letters: string[], switches: number) =>
      `The servers need ${needed} port${needed === 1 ? '' : 's'} on ${switches === 1 ? 'the switch' : `Switch ${letters.join(' and ')}`}, but only ${available} ${available === 1 ? 'is' : 'are'} free. Use a larger switch, fewer cables per server, or more switches; the peer link and uplinks need ports of their own.`,
    socketTitle: (n: number) =>
      `${n === 1 ? '1 cable does' : `${n} cables do`} not go into the sockets of the switch`,
    socket: (where: string, slots: boolean) =>
      `Ports are free, but they have the other socket: ${where}. If the switch has other sockets than drawn, say so under Networking, “What do you have?”. If not, take another switch${slots ? ', or modules for the slots of the servers that turn SFP+ into RJ45 (10GBASE-T; ask whether the network card takes them)' : ''}.`,
    socketAt: (title: string, has: string, cables: string) =>
      `${title} has ${has} left for ${cables}`,
    noPortTitle: (n: number) =>
      `${n === 1 ? '1 cable finds' : `${n} cables find`} no port that fits on the switches`,
    slowSlot: (what: string, card: string, port: string) =>
      `The switch has RJ45 left, and a card with ${card} goes into no RJ45 port: ${what}. No faster switch is needed: the card also goes into an SFP+ slot with ${port} and then runs at that speed. Take a switch with SFP+ slots; if this one has some, say so under Networking, “What do you have?”.`,
    noPort: (what: string) =>
      `No free port on the switch is fast enough and has the right connector for: ${what}. Enter more ports, or other ones, under Switches & cables, or leave out the second cable of a server.`,
  },
};
