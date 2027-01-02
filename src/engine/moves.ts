// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { csvFile } from '../lib/csv.ts';
import type { Locale } from '../i18n/types.ts';
import { MESSAGES } from '../i18n/messages.ts';
import { derive, isTwoSites, serversAt } from '../model/derive.ts';
import type { Guest } from '../model/guests.ts';
import { MOVE_STEPS, MoveSchema, MAX_MOVES, type Move, type MoveStep, type ProjectConfig } from '../model/schema.ts'; // prettier-ignore
import type { ServerFacts } from '../model/serverFacts.ts';
import { cpuAdvice, guestNetworks, guestStorages, local, networkCalled, type GuestNetwork } from './guestGuide.ts'; // prettier-ignore
import { containsIp } from '../lib/ipv4.ts';
import { ESXI_STORAGE, HYPERV_STORAGE, MIGRATION_LINK_GBPS } from './migration.ts';
import type { NetworkPlan } from './networkGenerator.ts';
import { nodeInfo } from './networkRenderer.ts';

/**
 * The VMs that move here from VMware or Hyper-V, one by one: read from a list, spread over evenings,
 * each with its own commands, what is special about it, and whether it is over. The facts are those of
 * the Proxmox wiki, “Migrate to Proxmox VE”, “Advanced Migration Techniques” and “Paravirtualized
 * Block Drivers for Windows”, and for domain controllers of Microsoft, “Virtualized Domain
 * Controllers” (all read 2026-12-25). Pure.
 */

// ------------------------------------------------------------------- the list

/** What prints the list on the old platform, ready for `parseMoves`. */
export const LIST_COMMAND = {
  vmware:
    "Get-VM | Select-Object Name, @{n='OS';e={$_.Guest.OSFullName}}, @{n='Firmware';e={$_.ExtensionData.Config.Firmware}}, NumCpu, MemoryGB, @{n='Disks';e={($_ | Get-HardDisk | ForEach-Object {[math]::Ceiling($_.CapacityGB)}) -join ' '}}, @{n='Network';e={($_ | Get-NetworkAdapter | Select-Object -First 1).NetworkName}}, @{n='IP';e={$_.Guest.IPAddress -join ' '}}, @{n='MAC';e={($_ | Get-NetworkAdapter | Select-Object -First 1).MacAddress}}, @{n='TPM';e={$_.ExtensionData.Summary.Config.TpmPresent}}, @{n='Snapshots';e={@($_ | Get-Snapshot).Count}} | Export-Csv vms.csv -NoTypeInformation -Encoding UTF8",
  hyperv: `$nodes = try { (Get-ClusterNode -ErrorAction Stop).Name } catch { $env:COMPUTERNAME }; Get-VM -ComputerName $nodes | ForEach-Object { $v = $_; $n = $v | Get-VMNetworkAdapter | Select-Object -First 1; $os = ''; $k = Get-CimInstance -ComputerName $v.ComputerName -Namespace root/virtualization/v2 -ClassName Msvm_ComputerSystem -Filter "Name='$($v.Id)'" | Get-CimAssociatedInstance -ResultClassName Msvm_KvpExchangeComponent; foreach ($i in $k.GuestIntrinsicExchangeItems) { $x = [xml]$i; if ($x.SelectSingleNode("//PROPERTY[@NAME='Name']/VALUE").InnerText -eq 'OSName') { $os = $x.SelectSingleNode("//PROPERTY[@NAME='Data']/VALUE").InnerText } }; [pscustomobject]@{ Name=$v.Name; OS=$os; Generation=$v.Generation; NumCpu=$v.ProcessorCount; MemoryGB=[math]::Ceiling($(if ($v.DynamicMemoryEnabled) { [math]::Min($v.MemoryMaximum, 4*$v.MemoryStartup) } else { $v.MemoryStartup })/1GB); Disks=($v | Get-VMHardDiskDrive | ForEach-Object { [math]::Ceiling((Get-VHD -ComputerName $v.ComputerName -Path $_.Path).Size/1GB) }) -join ' '; Network=$n.SwitchName; VLAN=($n | Get-VMNetworkAdapterVlan).AccessVlanId; IP=$n.IPAddresses -join ' '; MAC=$n.MacAddress; FixedMAC=-not $n.DynamicMacAddressEnabled; TPM=$(if ($v.Generation -eq 2) { ($v | Get-VMSecurity).TpmEnabled }); Snapshots=@($v | Get-VMSnapshot).Count } } | Export-Csv vms.csv -NoTypeInformation -Encoding UTF8`,
} as const;

/** Headings as they come: of the commands above, RVTools, StrataProx’s own list, and by hand. */
const HEADINGS = {
  name: ['name', 'vm', 'vm name', 'vmname', 'maschine', 'server'],
  os: ['os', 'system', 'betriebssystem', 'guest os', 'os according to the configuration file', 'os according to the vmware tools'], // prettier-ignore
  firmware: ['firmware', 'generation', 'firmware (bios/uefi) or generation (1/2)', 'firmware (bios/uefi) oder generation (1/2)'], // prettier-ignore
  cores: ['numcpu', 'cpus', 'cpu', 'vcpu', 'vcpus', 'cores', 'kerne', 'processorcount'],
  memoryGb: ['memorygb', 'ram', 'ram (gb)', 'ram gb', 'ram in gb', 'memory (gb)', 'memory gb', 'memory in gb', 'speicher (gb)', 'speicher in gb', 'arbeitsspeicher', 'arbeitsspeicher (gb)', 'arbeitsspeicher in gb', 'hauptspeicher', 'hauptspeicher (gb)'], // prettier-ignore
  memoryMb: ['memory', 'memorymb', 'memory (mb)', 'memory mb', 'memory mib', 'ram (mb)', 'ram mb', 'arbeitsspeicher (mb)'], // prettier-ignore
  template: ['template', 'vorlage'],
  power: ['powerstate', 'power state', 'state', 'status', 'zustand'],
  disks: ['disks', 'disks (gb)', 'disk', 'disk (gb)', 'diskgb', 'platten (gb)'],
  diskMib: [
    'total disk capacity mib',
    'provisioned mib',
    'provisioned mb',
    'total disk capacity mb',
  ],
  network: ['network', 'network #1', 'netz', 'netzwerk', 'portgroup'],
  vlan: ['vlan', 'vlan id', 'vlanid'],
  address: ['ip', 'ip address', 'primary ip address', 'ip-adresse', 'address', 'ip, vlan'],
  mac: ['mac', 'mac address', 'mac-adresse'],
  keepMac: ['fixedmac', 'keep mac'],
  tpm: ['tpm', 'vtpm'],
  snapshots: ['snapshots', 'checkpoints', 'prüfpunkte'],
  dependsOn: ['depends on', 'hängt ab von', 'dependson'],
  vmid: ['id', 'vmid'],
  note: ['notiz', 'note', 'notes', 'annotation', 'bemerkung'],
  evening: ['group', 'gruppe', 'evening', 'abend', 'wave', 'welle'],
  usb: ['usb', 'dongle'],
} as const;
type Column = keyof typeof HEADINGS;

/** The cells of a CSV file, whatever separates them; quoted ones may hold anything. */
export function csvCells(text: string): string[][] {
  const clean = text.replace(/^\uFEFF/, '');
  const head = clean.split(/\r?\n/, 1)[0] ?? '';
  const count = (c: string) => head.split(c).length;
  const sep = [';', '\t', ','].sort((a, b) => count(b) - count(a))[0]!;
  const rows: string[][] = [[]];
  let cell = '';
  let quoted = false;
  const end = () => {
    rows.at(-1)!.push(cell.trim());
    cell = '';
  };
  for (let i = 0; i < clean.length; i++) {
    const c = clean[i]!;
    if (quoted) {
      if (c !== '"') cell += c;
      else if (clean[i + 1] === '"') cell += clean[++i]!;
      else quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === sep) end();
    else if (c === '\n') {
      end();
      rows.push([]);
    } else if (c !== '\r') cell += c;
  }
  end();
  return rows.filter((r) => r.some(Boolean));
}

const number = (t: string) => {
  const n = Number(t.replace(/[^\d.,]/g, '').replace(',', '.'));
  return Number.isFinite(n) ? n : 0;
};
/** In GB; a unit in the cell counts for more than the one in the heading. */
const inGb = (t: string, usual: 'GB' | 'MB'): number => {
  const unit = /(t|g|m)i?b\s*$/i.exec(t)?.[1]?.toUpperCase() ?? usual[0];
  const n = number(t);
  return unit === 'T' ? n * 1024 : unit === 'M' ? Math.round(n / 102.4) / 10 : n;
};
const yes = (t: string) => /^(true|yes|ja|1|x|wahr)$/i.test(t);
const isDc = (name: string) => /(^|[^a-z])(ad)?dc-?\d*($|[^a-z])/i.test(name);

/** What somebody should know about a list that was read: how many VMs, or which. */
export interface MovesNotes {
  /** The list says nothing about these. */
  memory: number;
  disks: number;
  cores: number;
  /** Left out: nothing runs in them. */
  templates: string[];
  /** Switched off on the old platform. */
  off: string[];
  /** Names that several have. */
  twice: string[];
}
export type MovesRead =
  { ok: true; moves: Move[]; skipped: number; notes: MovesNotes } | { ok: false };

/** A list of VMs, from the old platform or filled in by hand. */
export function parseMoves(text: string, config: ProjectConfig, plan: NetworkPlan): MovesRead {
  const [head, ...rows] = csvCells(text);
  if (!head) return { ok: false };
  const at = new Map<Column, number>();
  head.forEach((h, i) => {
    const name = h.toLowerCase().replace(/\s+/g, ' ').trim();
    for (const [column, names] of Object.entries(HEADINGS) as [Column, readonly string[]][])
      if (names.includes(name) && !at.has(column)) at.set(column, i);
  });
  if (!at.has('name')) return { ok: false };
  const notes: MovesNotes = { memory: 0, disks: 0, cores: 0, templates: [], off: [], twice: [] };
  // In a list of RVTools “Disks” says how many there are, not how large.
  const counted = at.has('diskMib') || at.has('template');
  /** The table this app makes, or one filled in from it. */
  const own = at.has('vmid') && at.has('evening') && at.has('dependsOn');
  const networks = guestNetworks(config, plan);
  const moves: Move[] = [];
  let skipped = 0;
  for (const row of rows) {
    const cell = (c: Column) =>
      at.has(c) ? (row[at.get(c)!] ?? '').replace(/\s+/g, ' ').slice(0, 200) : '';
    const name = cell('name');
    if (!name || moves.length >= MAX_MOVES) {
      skipped++;
      continue;
    }
    const firmware = cell('firmware').toLowerCase();
    // Our own list has both in one cell: `10.10.40.21, VLAN 40`.
    const vlan = number(cell('vlan')) || number(/vlan\s*(\d+)/i.exec(`${cell('address')} ${cell('network')}`)?.[1] ?? ''); // prettier-ignore
    if (yes(cell('template'))) {
      notes.templates.push(name);
      continue;
    }
    if (/off|aus|stopped|suspended/i.test(cell('power'))) notes.off.push(name);
    // Without a VLAN, a network that is called the same here is the one.
    const old = cell('network').toLowerCase();
    const network =
      networks.find((n) => n.tag === vlan && vlan > 0)?.id ??
      (vlan === 0 && old
        ? networks.find((n) => [n.id, ...n.label.split(' · ')].some((x) => x.toLowerCase() === old))
            ?.id
        : undefined) ??
      '';
    const mib = number(cell('diskMib'));
    const id = /^\d+$/.test(cell('vmid')) ? Number(cell('vmid')) : 0;
    const note = at.has('note') ? (row[at.get('note')!] ?? '') : '';
    const disks = counted ? [] : cell('disks').replace(/\s+(?=[tgm]i?b)/gi, '').split(/[\s,;+/|]+/).map((x) => inGb(x, 'GB')).filter((n) => n > 0); // prettier-ignore
    const parsed = MoveSchema.safeParse({
      ...{ id: `m${moves.length + 1}`, name, os: cell('os').slice(0, 160) },
      firmware: /uefi|efi|^2$/.test(firmware) ? 'uefi' : /bios|^1$/.test(firmware) ? 'bios' : '',
      cores: Math.round(number(cell('cores'))),
      ...(at.has('vlan') || vlan > 0 ? { oldVlan: Math.min(4094, Math.round(vlan)) } : {}),
      memoryGb: inGb(cell('memoryGb'), 'GB') || inGb(cell('memoryMb'), 'MB'),
      disks: disks.length > 0 ? disks : mib > 0 ? [Math.ceil(mib / 1024)] : [],
      ...{
        network,
        oldNetwork: cell('network'),
        address: cell('address').replace(/,?\s*vlan\s*\d+/i, ''),
      },
      mac: (cell('mac').match(/[0-9a-f]{2}/gi) ?? []).slice(0, 6).join(':').toUpperCase(),
      ...{ keepMac: yes(cell('keepMac')), tpm: yes(cell('tpm')), usb: yes(cell('usb')) },
      ...{ dc: isDc(name), snapshots: number(cell('snapshots')) > 0 || yes(cell('snapshots')) },
      ...{ dependsOn: cell('dependsOn'), evening: Math.round(number(cell('evening'))) },
      note: note.slice(0, 1000),
      // Only as the heading of our own list has it: elsewhere an ID is that of the old platform.
      ...(own && id >= 100 && id <= 999_999_999 && { vmid: id }),
    });
    if (parsed.success) moves.push(parsed.data);
    else skipped++;
  }
  notes.memory = moves.filter((m) => m.memoryGb === 0).length;
  notes.disks = moves.filter((m) => m.disks.length === 0).length;
  notes.cores = moves.filter((m) => m.cores === 0).length;
  const names = moves.map((m) => m.name.toLowerCase());
  notes.twice = [...new Set(moves.map((m) => m.name).filter((n) => names.indexOf(n.toLowerCase()) !== names.lastIndexOf(n.toLowerCase())))]; // prettier-ignore
  return moves.length > 0 ? { ok: true, moves, skipped, notes } : { ok: false };
}

/**
 * Another list read later: what was decided for a VM stays, by its name. Of several with one name,
 * each is the one with the same MAC address, then the same address, then the next in the list.
 */
export function mergeMoves(had: readonly Move[], read: readonly Move[]): Move[] {
  const fold = (s: string) => s.trim().toLowerCase();
  const left = [...had];
  const takeOut = (m: Move): Move | undefined => {
    const same = left.filter((x) => fold(x.name) === fold(m.name));
    const one =
      same.find((x) => m.mac && x.mac === m.mac) ??
      same.find((x) => m.address && x.address === m.address) ??
      same[0];
    if (one) left.splice(left.indexOf(one), 1);
    return one;
  };
  let next = Math.max(0, ...had.map((m) => Number(m.id.slice(1))));
  const out = read.map((m): Move => {
    const old = takeOut(m);
    // A new VM in a network that was chosen before belongs there, too.
    const same = had.find((x) => x.oldNetwork && x.oldNetwork === m.oldNetwork)?.network ?? '';
    if (!old) return { ...m, id: `m${++next}`, network: m.network || same };
    const { id, evening, state, day, who, vmid, usb, dc, done } = old;
    return {
      ...{ ...m, id, state, who, note: m.note || old.note, usb: usb || m.usb, dc: dc || m.dc },
      ...{ evening: evening || m.evening, network: m.network || old.network },
      ...{
        dependsOn: m.dependsOn || old.dependsOn,
        ...(day && { day }),
        ...(vmid && { vmid }),
        ...(done && { done }),
      },
    };
  });
  return [...left, ...out].slice(0, MAX_MOVES);
}

/** The list with what became of it, for a spreadsheet; `parseMoves` reads it again. */
export function movesCsv(moves: readonly Move[], locale: Locale): string {
  const t = MESSAGES[locale].moves;
  // What became of a VM nobody fills in by hand, and it is not read from a table: no empty column.
  const stood = moves.length > 0;
  return csvFile(
    // In one language, each of them known to `HEADINGS`.
    [...(locale === 'de' ? ['Name', 'System', 'Firmware', 'CPUs', 'RAM (GB)', 'Disks (GB)', 'Netz', 'VLAN', 'IP', 'MAC', 'Hängt ab von', 'Abend', 'ID'] : ['Name', 'OS', 'Firmware', 'CPUs', 'RAM (GB)', 'Disks (GB)', 'Network', 'VLAN', 'IP', 'MAC', 'Depends on', 'Evening', 'ID']), ...(stood ? [t.state, t.day, t.who] : []), t.note], // prettier-ignore
    moves.map((m) => [
      ...[m.name, m.os, m.firmware, m.cores || '', m.memoryGb || '', m.disks.join(' ')],
      ...[
        m.oldNetwork,
        m.oldVlan ?? '',
        m.address,
        m.mac,
        m.dependsOn,
        m.evening || '',
        m.vmid ?? '',
      ],
      ...[t.states[standOf(m)], m.day ?? '', m.who, m.note],
    ]),
  );
}

// ------------------------------------------------------------------- what is special

export const isWindows = (m: Pick<Move, 'os'>): boolean => /windows|microsoft/i.test(m.os);
/** Of Windows before Server 2016: the installer of the drivers may not run there. */
export const isOldWindows = (m: Pick<Move, 'os'>) =>
  /windows\s*(server\s*)?(®\s*)?(2000|2003|2008|2012|xp|vista|7|8)/i.test(m.os);

export type HintId = 'system' | 'dc' | 'tpm' | 'usb' | 'appliance' | 'oldWindows' | 'mac' | 'snapshots' | 'large' | 'largeDb' | 'exchange' | 'sql' | 'network' | 'address' | 'size'; // prettier-ignore
/** A closed system of a vendor: nothing can be installed in it. */
const isAppliance = (m: Pick<Move, 'name' | 'os'>) =>
  /appliance|(^|[^a-z])ova($|[^a-z])|^other /i.test(`${m.name}\n${m.os}`) || /^other /i.test(m.os);
/** From this size on the first evening shows whether the time is enough. */
const LARGE_GB = 1000;
export const sizeGb = (m: Pick<Move, 'disks'>): number => m.disks.reduce((a, b) => a + b, 0);

/**
 * Its address is not of the network chosen for it: given back as it was, nobody reaches it there
 * (round 31). Null = it fits, or nobody can tell.
 */
export function addressApart(
  m: Pick<Move, 'address' | 'network' | 'dc'>,
  networks: readonly GuestNetwork[],
): { address: string; subnet: string } | null {
  const address = /\b\d{1,3}(?:\.\d{1,3}){3}\b/.exec(m.address)?.[0];
  const subnet = m.network ? networkCalled(networks, m.network)?.subnet : undefined;
  return !m.dc && address && subnet && !containsIp(subnet, address) ? { address, subnet } : null;
}

/** What to think of with this VM, the most important first. */
export function moveHints(
  m: Move,
  config?: ProjectConfig,
  networks: readonly GuestNetwork[] = [],
): HintId[] {
  // A large disk over a fast line is over in an evening: then nobody needs a weekend for it.
  const time = config && downtime(m, config);
  const long = time ? time[1] > (config.migration.hours ?? HOURS_DEFAULT) * 60 : sizeGb(m) >= LARGE_GB; // prettier-ignore
  const text = `${m.name} ${m.os}`;
  const exchange = /exch|(^|[^a-z])ex\d/i.test(text);
  const sql = /sql|oracle|postgres|datenbank|database|(^|[^a-z])db/i.test(text);
  return [
    ...(m.dc ? (['dc'] as const) : []),
    ...(m.tpm ? (['tpm'] as const) : []),
    ...(m.usb ? (['usb'] as const) : []),
    ...(isAppliance(m) ? (['appliance'] as const) : []),
    ...(isOldWindows(m) ? (['oldWindows'] as const) : []),
    ...(m.keepMac ? (['mac'] as const) : []),
    ...(m.snapshots ? (['snapshots'] as const) : []),
    ...(exchange ? (['exchange'] as const) : []),
    ...(sql ? (['sql'] as const) : []),
    // The files of a running database cannot be copied beforehand. A domain controller is built anew.
    ...(long && !m.dc ? ([exchange || sql ? 'largeDb' : 'large'] as const) : []),
    ...(!m.network && m.oldNetwork ? (['network'] as const) : []),
    ...(addressApart(m, networks) ? (['address'] as const) : []),
    ...(!m.os ? (['system'] as const) : []),
    ...(sizeGb(m) === 0 ? (['size'] as const) : []),
  ];
}

// ------------------------------------------------------------------- how long

/** Shutting down, setting it up and trying it, whatever its size. */
const HANDS_MIN = 30;

/** Minutes this VM stands still, from and to; null = its size is not known. */
export function downtime(m: Pick<Move, 'disks'>, config: ProjectConfig): [number, number] | null {
  const gb = sizeGb(m);
  if (gb === 0) return null;
  const { source, link } = config.migration;
  // Half to a quarter of the line, as for all of them; from Hyper-V it is copied twice.
  const line = (gb * 8) / MIGRATION_LINK_GBPS[link] / 60;
  const times = source === 'hyperv' ? 2 : 1;
  const round = (min: number) => (min < 60 ? Math.ceil(min / 5) * 5 : Math.ceil(min / 30) * 30);
  return [round(HANDS_MIN + line * 2 * times), round(HANDS_MIN + line * 4 * times)];
}

export const HOURS_DEFAULT = 6;

/**
 * Evenings: first one small VM that nobody misses, as a test. Then from small to large, those that
 * depend on each other together, as many as fit. Domain controllers at the end, each on its own day.
 */
export function suggestEvenings(moves: readonly Move[], config: ProjectConfig): Move[] {
  const open = moves.filter((m) => m.state === 'planned');
  const minutes = (m: Move) => (downtime(m, config) ?? [HANDS_MIN, 90])[1];
  const limit = (config.migration.hours ?? HOURS_DEFAULT) * 60;
  const byName = new Map(open.map((m) => [m.name.trim().toLowerCase(), m]));
  const group = new Map(open.map((m) => [m.id, m.id]));
  const root = (id: string): string => (group.get(id) === id ? id : root(group.get(id)!));
  for (const m of open)
    for (const name of m.dependsOn.split(/[,;]+/)) {
      const other = byName.get(name.trim().toLowerCase());
      if (other && !other.dc && !m.dc) group.set(root(m.id), root(other.id));
    }
  const units = new Map<string, Move[]>();
  for (const m of open.filter((x) => !x.dc))
    units.set(root(m.id), [...(units.get(root(m.id)) ?? []), m]);
  const cost = (u: Move[]) => u.reduce((n, m) => n + minutes(m), 0);
  const sorted = [...units.values()].sort((a, b) => cost(a) - cost(b));
  // That its network is not chosen yet holds for all of them at first.
  const plain = (m: Move) => moveHints(m).every((h) => h === 'network');
  const isTest = (u: Move[]) => /(^|[^a-z])(test|lab|demo|temp|tmp)/i.test(u[0]!.name);
  const test =
    // One called so is missed by nobody.
    sorted.find((u) => u.length === 1 && isTest(u) && plain(u[0]!)) ??
    sorted.find((u) => u.length === 1 && !isWindows(u[0]!) && plain(u[0]!)) ??
    sorted.find((u) => u.length === 1) ??
    sorted[0];
  const done = Math.max(0, ...moves.filter((m) => m.state !== 'planned').map((m) => m.evening));
  const plan = new Map<string, number>();
  let evening = done;
  if (test) {
    evening++;
    for (const m of test) plan.set(m.id, evening);
  }
  let used = Infinity;
  for (const u of sorted.filter((x) => x !== test)) {
    if (used + cost(u) > limit) {
      evening++;
      used = 0;
    }
    used += cost(u);
    for (const m of u) plan.set(m.id, evening);
  }
  for (const m of open.filter((x) => x.dc)) plan.set(m.id, ++evening);
  return moves.map((m) => ({ ...m, evening: plan.get(m.id) ?? m.evening }));
}

// ------------------------------------------------------------------- the commands

/** Numbers in Proxmox VE that are free: neither planned here nor on the servers. */
export function withVmids(
  moves: readonly Move[],
  guests: readonly Guest[],
  onServers: readonly number[] = [],
  /** The first number of the cluster. */
  from = 100,
): Move[] {
  // prettier-ignore
  const taken = new Set([...guests.map((g) => g.id), ...onServers, ...moves.flatMap((m) => m.vmid ?? [])]); // prettier-ignore
  let next = from;
  return moves.map((m) => {
    if (m.vmid) return m;
    while (taken.has(next)) next++;
    taken.add(next);
    return { ...m, vmid: next };
  });
}

/** A name as Proxmox VE takes it. */
export const pveName = (name: string): string =>
  name.replace(/[^A-Za-z0-9.-]+/g, '-').replace(/^[-.]+|[-.]+$/g, '').slice(0, 63) || 'vm'; // prettier-ignore
/** The same for PowerShell, which doubles the quote; it takes the curly ones for quotes as well. */
const quotedPs = (s: string) => `'${s.replace(/['‘’‚‛]/g, '$&$&')}'`;
/** In single quotes, for a shell. */
const quoted = (s: string) => `'${s.replace(/'/g, `'\\''`)}'`;

/** The kind of system as Proxmox VE names it. */
function osType(m: Move): string {
  if (!isWindows(m)) return 'l26';
  if (/2012|\b8(\.1)?\b/.test(m.os)) return 'win8';
  if (/2008|\b7\b/.test(m.os)) return 'win7';
  return /2016|2019|\b10\b/.test(m.os) ? 'win10' : 'win11';
}

/** One command at a time, each with what it does and what it shows (texts by its ID). */
export interface CommandPart {
  id: 'stop' | 'export' | 'files' | 'find' | 'import' | 'see' | 'create' | 'disks' | 'start';
  text: string;
}

export interface MoveCommands {
  /** In PowerShell on the Hyper-V host; none for VMware, where it is only shut down. */
  old: CommandPart[];
  /** On a Proxmox VE server, as root: makes the VM here. */
  make: CommandPart[];
  /** Once it runs and somebody has looked at it. */
  finish: string;
  /** `finish` also copies it to another server all the time: high availability starts it from there. */
  replicated: boolean;
  /** Moves the system disk of Windows to VirtIO: a small disk first, then the change; null = no Windows. */
  virtio: [first: string, then: string] | null;
  /** Back to the old platform: switches it off here, for good. */
  back: string;
  storage: string;
  network: string;
  bridge: string;
  vlan: number | null;
}

/**
 * What somebody copied out of the answer of a command: the path of a VM in the ESXi storage, or
 * the name of a disk that was exported. '' = it is not in there.
 */
export function foundIn(source: 'vmware' | 'hyperv', pasted: string): string {
  if (source === 'vmware')
    return /[A-Za-z][\w.-]*:\S[^\t\n]*?\.vmx(?=\s|$)/.exec(pasted)?.[0] ?? '';
  const name = pasted.trim().replace(/^['"]+|['"]+$/g, '').split(/[\\/]/).at(-1) ?? ''; // prettier-ignore
  return /^[^\n]+\.vhdx?$/i.test(name) ? name : '';
}

/** Where the exports of Hyper-V go, without a backslash at the end. */
export const exportFolder = (config: ProjectConfig): string =>
  (config.migration.folder || 'D:\\export').replace(/\\+$/, '');
export const pathPs = (path: string): string => (/^[\w:\\.-]+$/.test(path) ? path : quotedPs(path));

/**
 * What keeps a VM going when its server fails: high availability, and before it, where every
 * server has disks of its own, the copy on another one. Without the copy it could not start there.
 */
function safetyOf(
  id: number | string,
  m: Move,
  config: ProjectConfig,
): {
  ha: boolean;
  replicate: string[];
  /** It may only start where its copy is: said with a rule, or before Proxmox VE 9 with a group. */
  only?: 'rule' | 'group';
} {
  const d = derive(config);
  const storage = guestStorages(config, false)[0];
  const wanted = d.isCluster && config.cluster.haRequired && !m.usb;
  if (storage?.kind !== 'zfs-replication') return { ha: wanted && !local(storage), replicate: [] };
  if (!wanted) return { ha: false, replicate: [] };
  const names = Array.from({ length: config.cluster.nodeCount }, (_, i) => nodeInfo(config, i + 1).hostname); // prettier-ignore
  const other = (n: number): string => {
    // With two rooms the copy belongs in the other one.
    const near = isTwoSites(config) ? serversAt(config, 0).includes(n) : null;
    const far = near === null ? [] : serversAt(config, near ? 1 : 0);
    return names[(far[(n - 1) % far.length] ?? (n % names.length) + 1) - 1]!;
  };
  return {
    ha: true,
    ...(names.length > 2 ? { only: config.meta.pveVersion === 9 ? 'rule' : 'group' } : {}), // prettier-ignore
    replicate: [
      `case $(hostname) in ${names.map((h, i) => `${h}) TO=${other(i + 1)};;`).join(' ')} esac`,
      `pvesr create-local-job ${id}-0 "$TO" --schedule "*/15" && pvesr schedule-now ${id}-0`,
    ],
  };
}

/** Everything for one VM, with its own values in it; what is not known stands in <…>. */
export function moveCommands(
  m: Move,
  config: ProjectConfig,
  plan: NetworkPlan,
  servers: Record<string, ServerFacts> = {},
  /** What was found on the way (`foundIn`), in the order of the disks. */
  found: readonly string[] = [],
): MoveCommands {
  const id = m.vmid ?? "'<VMID>'";
  const store = guestStorages(config, false)[0]?.id ?? 'local-zfs';
  const networks = guestNetworks(config, plan);
  const net = networkCalled(networks, m.network) ?? networks[0]!;
  // The drivers may be missing in an old Windows; it has one for this card.
  const card = isOldWindows(m) ? 'e1000' : 'virtio';
  const model = m.keepMac && m.mac ? `${card}=${m.mac}` : card;
  const nic = `--net0 ${model},bridge=${net.bridge}${net.tag === null ? '' : `,tag=${net.tag}`}`;
  const windows = isWindows(m);
  // Generation 1 started from IDE, so the system has the driver for it; it takes three disks.
  const hyperv = config.migration.source === 'hyperv';
  const bus = hyperv && m.firmware !== 'uefi' && m.disks.length < 4 ? 'ide' : 'sata';
  const { ha, replicate, only } = safetyOf(id, m, config);
  const finish = [
    `qm set ${id} --agent enabled=1 --onboot 1`,
    ...replicate,
    ...(ha && only !== 'group' ? [`ha-manager add vm:${id} --state started`] : []),
    ...(ha && only === 'rule' ? [`ha-manager rules add node-affinity vm${id} --resources vm:${id} --nodes "$(hostname),$TO" --strict 1`] : []), // prettier-ignore
    ...(ha && only === 'group' ? [`ha-manager groupadd vm${id} --nodes "$(hostname),$TO" --restricted 1 && ha-manager add vm:${id} --state started --group vm${id}`] : []), // prettier-ignore
    ...(replicate.length > 0 ? ['pvesr status'] : []),
  ].join('\n');
  const back = [...(ha ? [`ha-manager remove vm:${id}`] : []), ...(replicate.length > 0 ? [`pvesr delete ${id}-0`] : []), `qm set ${id} --onboot 0`, `qm shutdown ${id} --timeout 120 || qm stop ${id}`].join('\n'); // prettier-ignore
  // In two parts: whoever copies has to look whether Windows found the small disk in between.
  const virtio: MoveCommands['virtio'] = !windows
    ? null
    : [
        `qm set ${id} --scsihw virtio-scsi-single --scsi1 ${store}:1`,
        [
          `qm shutdown ${id} && qm set ${id} --delete scsi1`,
          // Every disk of it: a data disk left on the old bus stays as slow as before (round 32).
          ...m.disks
            .slice(1)
            .flatMap((_, i) => [
              `V=$(qm config ${id} | sed -n 's/^${bus}${i + 1}: \\([^,]*\\).*/\\1/p')`,
              `[ -n "$V" ] && qm set ${id} --delete ${bus}${i + 1} && qm set ${id} --scsi${i + 1} "$V",discard=on,iothread=1,ssd=1`,
            ]),
          `V=$(qm config ${id} | sed -n 's/^${bus}0: \\([^,]*\\).*/\\1/p')`,
          `[ -n "$V" ] && qm set ${id} --delete ${bus}0 && qm set ${id} --scsi0 "$V",discard=on,iothread=1,ssd=1 --boot order=scsi0 && qm start ${id}`,
        ].join('\n'),
      ];
  // What was in the old one does not come along, and without one Windows cannot seal its key again.
  const tpm = m.tpm && !m.dc ? `--tpmstate0 ${store}:1,version=v2.0` : '';
  const folder = exportFolder(config);
  const common = { finish, replicated: replicate.length > 0, back, virtio, storage: store, network: net.label, bridge: net.bridge, vlan: net.tag }; // prettier-ignore
  if (hyperv) {
    const uefi = m.firmware === 'uefi';
    const disks = Math.max(1, m.disks.length);
    const share = `/mnt/pve/${HYPERV_STORAGE}/${m.name}/Virtual Hard Disks`;
    const file = (k: number) => found[k] || `<DISK${disks > 1 ? k + 1 : ''}>.vhdx`;
    return {
      ...common,
      old: [
        { id: 'stop', text: `Stop-VM -Name ${quotedPs(m.name)}` },
        { id: 'export', text: `Export-VM -Name ${quotedPs(m.name)} -Path ${pathPs(folder)}` },
        {
          id: 'files',
          text: `Get-ChildItem ${quotedPs(`${folder}\\${m.name}\\Virtual Hard Disks`)}`,
        },
      ],
      make: [
        { id: 'see', text: `ls -1N ${quoted(share)}` },
        {
          id: 'create',
          text: [
            `qm create ${id} --name ${pveName(m.name)} --ostype ${osType(m)}`,
            `--cores ${m.cores || "'<CORES>'"} --memory ${m.memoryGb ? Math.round(m.memoryGb * 1024) : "'<MB>'"} --cpu ${cpuAdvice(config, servers).type}`,
            `--scsihw virtio-scsi-single ${nic}`,
            ...(uefi ? [`--machine q35 --bios ovmf --efidisk0 ${store}:1,efitype=4m,pre-enrolled-keys=1`] : []), // prettier-ignore
            ...(tpm ? [tpm] : []),
          ].join(' \\\n  '),
        },
        {
          id: 'disks',
          text: Array.from({ length: disks }, (_, i) => `qm disk import ${id} ${quoted(`${share}/${file(i)}`)} ${store} --target-disk ${bus}${i}`).join('\n'), // prettier-ignore
        },
        { id: 'start', text: `qm set ${id} --boot order=${bus}0 && qm start ${id}` },
      ],
    };
  }
  return {
    ...common,
    old: [],
    make: [
      { id: 'find', text: `pvesm list ${ESXI_STORAGE} | grep -i ${quoted(m.name)}` },
      {
        id: 'import',
        text: `qm import ${id} ${quoted(found[0] || `${ESXI_STORAGE}:<PATH>.vmx`)} --storage ${store} ${nic}`,
      },
      { id: 'start', text: `${tpm ? `qm set ${id} ${tpm} && ` : ''}qm start ${id}` },
    ],
  };
}

// ------------------------------------------------------------------- what they need here

/**
 * The VMs on the list that nobody else counts yet: neither planned in the project nor on the
 * servers. A domain controller is built anew, and needs its place as well.
 */
export const stillToCome = (moves: readonly Move[], taken: ReadonlySet<number>): Move[] =>
  moves.filter((m) => !m.vmid || !taken.has(m.vmid));

/** It runs here already, as the list says. */
export const isOver = (m: Pick<Move, 'state'>) => m.state === 'moved' || m.state === 'confirmed';
/** Of those: the ones that really are still to come, for whoever says how many (round 31). */
export const notHereYet = (moves: readonly Move[], taken: ReadonlySet<number>): Move[] =>
  stillToCome(moves, taken).filter((m) => !isOver(m));

/** Planned for an evening that is over, and nobody has touched them: what is left the next morning (round 32). */
export const leftBehind = (
  moves: readonly Move[],
  days: readonly string[] | undefined,
  today: string,
): { day: string; names: string[] }[] => {
  const by = new Map<string, string[]>();
  for (const m of moves) {
    const day = days?.[m.evening - 1];
    if (m.evening > 0 && day && day < today && m.state === 'planned' && !isHalfway(m)) by.set(day, [...(by.get(day) ?? []), m.name]); // prettier-ignore
  }
  return [...by].map(([day, names]) => ({ day, names })).sort((a, b) => a.day.localeCompare(b.day));
};

/**
 * Those that run here already, and that no read has seen yet: whatever speaks of the guests as read
 * lacks them, and has to say so (round 30).
 */
export const movedUnread = (moves: readonly Move[], seen: ReadonlySet<number>): string[] =>
  moves.filter((m) => !m.dc && (m.state === 'moved' || m.state === 'confirmed') && !(m.vmid && seen.has(m.vmid))).map((m) => m.name); // prettier-ignore

/** Names of VMs that are to come from the old platform and are planned as guests as well. */
export function plannedTwice(
  moves: readonly Move[],
  guests: readonly { id: number; name: string }[],
): string[] {
  const names = new Set(guests.map((g) => g.name.trim().toLowerCase()).filter(Boolean));
  return stillToCome(moves, new Set(guests.map((g) => g.id)))
    .filter((m) => m.state !== 'moved' && m.state !== 'confirmed')
    .map((m) => m.name)
    .filter((n) => names.has(n.trim().toLowerCase()));
}

/**
 * How many VMs and how much data the design counts with. A list that was read is all of them;
 * one that is filled in by hand is not, as long as the design knows of more.
 */
export function countMoves(
  migrationBefore: ProjectConfig['migration'],
  had: number,
  moves: readonly Move[],
  whole: boolean,
): ProjectConfig['migration'] {
  const migration = { ...migrationBefore };
  delete migration.gb;
  if (!whole && migration.vms > Math.max(had, moves.length)) return migration;
  // To be copied still: a domain controller is built anew, and those that are here are through (round 32).
  const gb = Math.round(
    moves.filter((m) => !m.dc && !isOver(m)).reduce((n, m) => n + sizeGb(m), 0),
  );
  return { ...migration, vms: moves.length, ...(gb > 0 ? { gb } : {}) };
}

/** Those that have to go along when one goes back: they need it, or it needs them. */
export function goesAlong(m: Move, moves: readonly Move[]): Move[] {
  const needs = (a: Move, b: Move) =>
    a.dependsOn.split(/[,;]+/).some((x) => x.trim().toLowerCase() === b.name.trim().toLowerCase());
  return moves.filter(
    (x) =>
      x.id !== m.id &&
      (x.state === 'moved' || x.state === 'confirmed') &&
      (needs(x, m) || needs(m, x)),
  );
}

// ------------------------------------------------------------------- how far

/**
 * The ticks of the plan that the list of the VMs answers itself: two lists of one move told two
 * stories (round 29). `connect` and `finish` only a person knows. Null without a list.
 */
export function moveTicks(moves: readonly Move[]): Record<string, boolean> | null {
  if (moves.length === 0) return null;
  const own = moves.filter((m) => !m.dc);
  const every = (step: MoveStep) => own.length > 0 && own.every((m) => stepsDone(m).has(step));
  const over = moveProgress(moves).over === moves.length;
  return {
    'migrate.inventory': moves.every((m) => m.evening > 0),
    'migrate.prepare': every('prepare'),
    'migrate.hyperv-prepare': every('prepare'),
    'migrate.pilot': moves.some((m) => m.state === 'confirmed'),
    'migrate.waves': over,
    'migrate.hyperv-waves': over,
    'migrate.after': over && every('finish'),
    'migrate.hyperv-after': over && every('finish'),
  };
}

/**
 * Switched off on the old platform, and not running here: an evening that stopped halfway. Whoever
 * comes in the next morning has to learn it from every page (round 29).
 */
export const isHalfway = (m: Pick<Move, 'state' | 'done'>): boolean =>
  (m.state === 'planned' || m.state === 'back') &&
  (m.done ?? []).includes('off') &&
  !(m.done ?? []).includes('make');
/** How a move stands, in the word everybody shows. */
export const standOf = (m: Pick<Move, 'state' | 'done'>): Move['state'] | 'halfway' =>
  isHalfway(m) ? 'halfway' : m.state;

export interface MoveProgress {
  all: number;
  /** Runs here, whether or not somebody has said that it works. */
  over: number;
  confirmed: number;
  /** Back on the old platform. */
  back: number;
  /** Off there and not here yet, by name. */
  halfway: string[];
}
export const moveProgress = (moves: readonly Move[]): MoveProgress => ({
  all: moves.length,
  over: moves.filter((m) => m.state === 'moved' || m.state === 'confirmed').length,
  confirmed: moves.filter((m) => m.state === 'confirmed').length,
  back: moves.filter((m) => m.state === 'back').length,
  halfway: moves.filter(isHalfway).map((m) => m.name),
});

/** The steps one VM has. A domain controller has none: it is built anew. */
export const stepsOf = (m: Move): MoveStep[] =>
  m.dc ? [] : MOVE_STEPS.filter((x) => x !== 'virtio' || isWindows(m));

/** What is over: ticked, or said by the state. */
export function stepsDone(m: Move): ReadonlySet<MoveStep> {
  const said: MoveStep[] =
    m.state === 'confirmed'
      ? ['prepare', 'off', 'make', 'look']
      : m.state === 'moved'
        ? ['prepare', 'off', 'make']
        : [];
  return new Set([...said, ...(m.done ?? [])]);
}
/** The one whose turn it is; null = all are over. */
export const stepNow = (m: Move): MoveStep | null =>
  stepsOf(m).find((x) => !stepsDone(m).has(x)) ?? null;

export type Stage = 'list' | 'connect' | 'networks' | 'evenings' | 'test' | 'rest' | 'last';

/** The whole move, from the list to the end of the old platform: which part is over, which is next. */
export function moveStages(
  moves: readonly Move[],
  /** The source is entered in Proxmox VE, and the old platform is switched off: ticked in the plan. */
  { connected, over }: { connected: boolean; over: boolean },
): { id: Stage; state: 'done' | 'now' | 'later' }[] {
  const any = moves.length > 0;
  const planned = any && moves.every((m) => m.evening > 0);
  const confirmed = (list: readonly Move[]) =>
    list.length > 0 && list.every((m) => m.state === 'confirmed');
  const done: [Stage, boolean][] = [
    ['list', any],
    ...(moves.some((m) => m.oldNetwork)
      ? [['networks', moves.every((m) => !m.oldNetwork || m.network !== '')] as [Stage, boolean]]
      : []),
    ['evenings', planned],
    // Planning needs no servers, this does.
    ['connect', connected || moves.some((m) => m.state !== 'planned')],
    // Whichever somebody took for the test.
    ['test', moves.some((m) => m.state === 'confirmed')],
    ...(moves.length > 1 || !planned ? [['rest', confirmed(moves)] as [Stage, boolean]] : []), // prettier-ignore
    ['last', over],
  ];
  const now = done.findIndex(([, d]) => !d);
  return done.map(([id, d], i) => ({ id, state: d ? 'done' : i === now ? 'now' : 'later' }));
}
