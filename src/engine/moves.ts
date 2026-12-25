import { csvFile } from '../lib/csv.ts';
import type { Locale } from '../i18n/types.ts';
import { MESSAGES } from '../i18n/messages.ts';
import { derive } from '../model/derive.ts';
import type { Guest } from '../model/guests.ts';
import { MOVE_STEPS, MoveSchema, MAX_MOVES, type Move, type MoveStep, type ProjectConfig } from '../model/schema.ts'; // prettier-ignore
import type { ServerFacts } from '../model/serverFacts.ts';
import { cpuAdvice, guestNetworks, guestStorages, networkCalled } from './guestGuide.ts';
import { ESXI_STORAGE, HYPERV_STORAGE, MIGRATION_LINK_GBPS } from './migration.ts';
import type { NetworkPlan } from './networkGenerator.ts';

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
  memoryGb: ['memorygb', 'ram', 'ram (gb)', 'ram gb', 'memory (gb)', 'speicher (gb)'],
  memoryMb: ['memory', 'memorymb', 'memory (mb)', 'memory mib'],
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
const yes = (t: string) => /^(true|yes|ja|1|x|wahr)$/i.test(t);
const isDc = (name: string) => /(^|[^a-z])(ad)?dc-?\d*($|[^a-z])/i.test(name);

export type MovesRead = { ok: true; moves: Move[]; skipped: number } | { ok: false };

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
    const network = networks.find((n) => n.tag === vlan && vlan > 0)?.id ?? '';
    const mib = number(cell('diskMib'));
    const disks = cell('disks').split(/[\s,;+/]+/).map(number).filter((n) => n > 0); // prettier-ignore
    const parsed = MoveSchema.safeParse({
      ...{ id: `m${moves.length + 1}`, name, os: cell('os').slice(0, 160) },
      firmware: /uefi|efi|^2$/.test(firmware) ? 'uefi' : /bios|^1$/.test(firmware) ? 'bios' : '',
      cores: Math.round(number(cell('cores'))),
      memoryGb: number(cell('memoryGb')) || Math.round(number(cell('memoryMb')) / 102.4) / 10,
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
    });
    if (parsed.success) moves.push(parsed.data);
    else skipped++;
  }
  return moves.length > 0 ? { ok: true, moves, skipped } : { ok: false };
}

/** Another list read later: what was decided for a VM stays, by its name. */
export function mergeMoves(had: readonly Move[], read: readonly Move[]): Move[] {
  const fold = (s: string) => s.trim().toLowerCase();
  const known = new Map(had.map((m) => [fold(m.name), m]));
  let next = Math.max(0, ...had.map((m) => Number(m.id.slice(1))));
  const seen = new Set<string>();
  const out = read.map((m): Move => {
    const old = known.get(fold(m.name));
    seen.add(fold(m.name));
    // A new VM in a network that was chosen before belongs there, too.
    const same = had.find((x) => x.oldNetwork && x.oldNetwork === m.oldNetwork)?.network ?? '';
    if (!old) return { ...m, id: `m${++next}`, network: m.network || same };
    const { id, evening, state, day, who, note, vmid, usb, dc, done } = old;
    return {
      ...{ ...m, id, state, who, note, usb: usb || m.usb, dc: dc || m.dc },
      ...{ evening: evening || m.evening, network: m.network || old.network },
      ...{
        dependsOn: m.dependsOn || old.dependsOn,
        ...(day && { day }),
        ...(vmid && { vmid }),
        ...(done && { done }),
      },
    };
  });
  return [...had.filter((m) => !seen.has(fold(m.name))), ...out].slice(0, MAX_MOVES);
}

/** The list with what became of it, for a spreadsheet; `parseMoves` reads it again. */
export function movesCsv(moves: readonly Move[], locale: Locale): string {
  const t = MESSAGES[locale].moves;
  return csvFile(
    ['Name', 'OS', 'Firmware', 'CPUs', 'RAM (GB)', 'Disks (GB)', 'Network', 'IP', 'MAC', 'Depends on', 'Evening', 'ID', t.state, t.day, t.who, t.note], // prettier-ignore
    moves.map((m) => [
      ...[m.name, m.os, m.firmware, m.cores || '', m.memoryGb || '', m.disks.join(' ')],
      ...[m.oldNetwork, m.address, m.mac, m.dependsOn, m.evening || '', m.vmid ?? ''],
      ...[t.states[m.state], m.day ?? '', m.who, m.note],
    ]),
  );
}

// ------------------------------------------------------------------- what is special

export const isWindows = (m: Pick<Move, 'os'>): boolean => /windows|microsoft/i.test(m.os);
/** Of Windows before Server 2016: the installer of the drivers may not run there. */
const isOldWindows = (m: Pick<Move, 'os'>) =>
  /windows\s*(server\s*)?(®\s*)?(2000|2003|2008|2012|xp|vista|7|8)/i.test(m.os);

export type HintId = 'system' | 'dc' | 'tpm' | 'usb' | 'oldWindows' | 'mac' | 'snapshots' | 'large' | 'exchange' | 'sql' | 'network' | 'size'; // prettier-ignore
/** From this size on the first evening shows whether the time is enough. */
const LARGE_GB = 1000;
export const sizeGb = (m: Pick<Move, 'disks'>): number => m.disks.reduce((a, b) => a + b, 0);

/** What to think of with this VM, the most important first. */
export function moveHints(m: Move): HintId[] {
  const text = `${m.name} ${m.os}`;
  return [
    ...(m.dc ? (['dc'] as const) : []),
    ...(m.tpm ? (['tpm'] as const) : []),
    ...(m.usb ? (['usb'] as const) : []),
    ...(isOldWindows(m) ? (['oldWindows'] as const) : []),
    ...(m.keepMac ? (['mac'] as const) : []),
    ...(m.snapshots ? (['snapshots'] as const) : []),
    ...(/exchange|(^|[^a-z])ex\d/i.test(text) ? (['exchange'] as const) : []),
    ...(/sql|oracle|postgres|datenbank|database|(^|[^a-z])db/i.test(text)
      ? (['sql'] as const)
      : []),
    ...(sizeGb(m) >= LARGE_GB ? (['large'] as const) : []),
    ...(!m.network && m.oldNetwork ? (['network'] as const) : []),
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
  const test =
    sorted.find((u) => u.length === 1 && !isWindows(u[0]!) && moveHints(u[0]!).length === 0) ??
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
): Move[] {
  // prettier-ignore
  const taken = new Set([...guests.map((g) => g.id), ...onServers, ...moves.flatMap((m) => m.vmid ?? [])]); // prettier-ignore
  let next = 100;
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
  const model = m.keepMac && m.mac ? `virtio=${m.mac}` : 'virtio';
  const nic = `--net0 ${model},bridge=${net.bridge}${net.tag === null ? '' : `,tag=${net.tag}`}`;
  const windows = isWindows(m);
  // Generation 1 started from IDE, so the system has the driver for it; it takes three disks.
  const hyperv = config.migration.source === 'hyperv';
  const bus = hyperv && m.firmware !== 'uefi' && m.disks.length < 4 ? 'ide' : 'sata';
  const ha = derive(config).isCluster && config.cluster.haRequired && !m.usb;
  const finish = [
    `qm set ${id} --agent enabled=1 --onboot 1`,
    ...(ha ? [`ha-manager add vm:${id} --state started`] : []),
  ].join('\n');
  const back = [...(ha ? [`ha-manager remove vm:${id}`] : []), `qm set ${id} --onboot 0`, `qm shutdown ${id}`].join('\n'); // prettier-ignore
  // In two parts: whoever copies has to look whether Windows found the small disk in between.
  const virtio: MoveCommands['virtio'] = !windows
    ? null
    : [
        `qm set ${id} --scsihw virtio-scsi-single --scsi1 ${store}:1`,
        [
          `qm shutdown ${id} && qm set ${id} --delete scsi1`,
          `V=$(qm config ${id} | sed -n 's/^${bus}0: \\([^,]*\\).*/\\1/p')`,
          `[ -n "$V" ] && qm set ${id} --delete ${bus}0 && qm set ${id} --scsi0 "$V",discard=on,iothread=1,ssd=1 --boot order=scsi0 && qm start ${id}`,
        ].join('\n'),
      ];
  const common = { finish, back, virtio, storage: store, network: net.label, bridge: net.bridge, vlan: net.tag }; // prettier-ignore
  if (hyperv) {
    const uefi = m.firmware === 'uefi';
    const disks = Math.max(1, m.disks.length);
    const folder = `/mnt/pve/${HYPERV_STORAGE}/${m.name}/Virtual Hard Disks`;
    const file = (k: number) => found[k] || `<DISK${disks > 1 ? k + 1 : ''}>.vhdx`;
    return {
      ...common,
      old: [
        { id: 'stop', text: `Stop-VM -Name ${quotedPs(m.name)}` },
        { id: 'export', text: `Export-VM -Name ${quotedPs(m.name)} -Path D:\\export` },
        {
          id: 'files',
          text: `Get-ChildItem ${quotedPs(`D:\\export\\${m.name}\\Virtual Hard Disks`)}`,
        },
      ],
      make: [
        { id: 'see', text: `ls -1N ${quoted(folder)}` },
        {
          id: 'create',
          text: [
            `qm create ${id} --name ${pveName(m.name)} --ostype ${osType(m)}`,
            `--cores ${m.cores || "'<CORES>'"} --memory ${m.memoryGb ? Math.round(m.memoryGb * 1024) : "'<MB>'"} --cpu ${cpuAdvice(config, servers).type}`,
            `--scsihw virtio-scsi-single ${nic}`,
            ...(uefi ? [`--machine q35 --bios ovmf --efidisk0 ${store}:1,efitype=4m,pre-enrolled-keys=1`] : []), // prettier-ignore
          ].join(' \\\n  '),
        },
        {
          id: 'disks',
          text: Array.from({ length: disks }, (_, i) => `qm disk import ${id} ${quoted(`${folder}/${file(i)}`)} ${store} --target-disk ${bus}${i}`).join('\n'), // prettier-ignore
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
      { id: 'start', text: `qm start ${id}` },
    ],
  };
}

// ------------------------------------------------------------------- how far

export interface MoveProgress {
  all: number;
  /** Runs here, whether or not somebody has said that it works. */
  over: number;
  confirmed: number;
  /** Back on the old platform. */
  back: number;
}
export const moveProgress = (moves: readonly Move[]): MoveProgress => ({
  all: moves.length,
  over: moves.filter((m) => m.state === 'moved' || m.state === 'confirmed').length,
  confirmed: moves.filter((m) => m.state === 'confirmed').length,
  back: moves.filter((m) => m.state === 'back').length,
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
  const first = Math.min(...moves.filter((m) => m.evening > 0).map((m) => m.evening));
  const test = moves.filter((m) => m.evening === first);
  const confirmed = (list: readonly Move[]) =>
    list.length > 0 && list.every((m) => m.state === 'confirmed');
  const done: [Stage, boolean][] = [
    ['list', any],
    ['connect', connected || moves.some((m) => m.state !== 'planned')],
    ...(moves.some((m) => m.oldNetwork)
      ? [['networks', moves.every((m) => !m.oldNetwork || m.network !== '')] as [Stage, boolean]]
      : []),
    ['evenings', planned],
    ['test', confirmed(test)],
    ...(moves.length > test.length || !planned ? [['rest', confirmed(moves)] as [Stage, boolean]] : []), // prettier-ignore
    ['last', over],
  ];
  const now = done.findIndex(([, d]) => !d);
  return done.map(([id, d], i) => ({ id, state: d ? 'done' : i === now ? 'now' : 'later' }));
}
