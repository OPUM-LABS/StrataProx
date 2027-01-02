// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { planStorages } from '../model/extraStorage.ts';
import { plannedJobs } from '../model/backupTargets.ts';
import { UPS_TROUBLES } from './upsGuide.ts';
import { guestGuide } from './guestGuide.ts';
import type { DeploymentPlan, PlanStep } from './deploymentPlan.ts';
import { networksUsed } from './networkUse.ts';
import { SEARCH_FIELDS } from './searchFields.ts';
import { type AppHas, SEARCH_PAGES } from './searchPages.ts';
import { MESSAGES } from '../i18n/messages.ts';
import type { Locale } from '../i18n/types.ts';
import {
  OUTPUT_TABS,
  toHash,
  type OutputTab,
  type WizardStep,
  WIZARD_STEPS,
} from '../lib/routes.ts';
import { readsServers } from '../lib/serverState.ts';
import type { Guest } from '../model/guests.ts';
import type { ProjectConfig, Service } from '../model/schema.ts';

/**
 * The search over the whole app (PLAN.md v1.37): what can be found, and how well it matches.
 * Titles are in the language shown, but the other language and related words match too. Pure.
 */

export type SearchGroup =
  'action' | 'snippet' | 'server' | 'guest' | 'setting' | 'page' | 'step' | 'guide';

export type SearchTarget =
  | { kind: 'field'; step: WizardStep; field: string; via: string[] }
  /** A page, and the first of these elements it has. */
  | { kind: 'page'; hash: string; selectors: string[] }
  | { kind: 'run'; run: () => void };

export interface SearchEntry {
  id: string;
  group: SearchGroup;
  title: string;
  /** Where it is, e.g. the wizard step. */
  place: string;
  /** Further text to match: the other language, related words. */
  words: string;
  target: SearchTarget;
  /** The plan does not use it now. */
  off?: boolean;
  /** A page about the cluster that is there. */
  first?: boolean;
  /** Has nothing to show before there is a cluster. */
  later?: boolean;
}

/** A server as somebody looks for it: by name, address, model or serial number. */
export interface SearchHost {
  node: number;
  host: string;
  words: string;
}

/** Words that say nothing about what is looked for: “how do I replace a disk”. */
const FILLERS = new Set(
  'how do does did i to a an the my is are of for fur in on it not can wie kann ich ein eine einen der die das den dem mein meine zu im am ist sind auf nicht man'.split(
    ' ',
  ),
);

/** Words that mean the same; a query with one finds entries with another. */
const SAME: readonly string[][] = [
  ['vm', 'virtual machine', 'virtuelle maschine', 'qemu'],
  ['lxc', 'container', 'ct'],
  ['guest', 'gast', 'gaste', 'vm', 'container'],
  ['server', 'node', 'host', 'knoten', 'esxi', 'hypervisor'],
  // What people know from VMware.
  ['vmotion', 'migrate', 'migration', 'migrieren', 'verschieben'],
  ['portgroup', 'vswitch', 'bridge', 'vnet', 'vlan'],
  ['vsan', 'ceph'],
  ['vcenter', 'vsphere', 'web interface', 'weboberflache'],
  ['vmfs', 'datastore', 'storage', 'speicher'],
  ['drs', 'balance', 'migrate', 'ha'],
  ['nic', 'port', 'netzwerkkarte', 'network card', 'interface', 'schnittstelle'],
  ['ram', 'memory', 'arbeitsspeicher'],
  ['storage', 'speicher', 'datastore'],
  ['disk', 'drive', 'festplatte', 'platte', 'ssd', 'laufwerk'],
  ['licence', 'license', 'lizenz', 'subscription'],
  ['cost', 'price', 'kosten', 'preis', 'licence'],
  ['backup', 'sicherung', 'datensicherung'],
  ['restore', 'wiederherstellung', 'wiederherstellen'],
  ['password', 'passwort', 'kennwort'],
  ['user', 'benutzer', 'admin'],
  ['mail', 'email', 'e-mail'],
  ['ups', 'usv'],
  ['ha', 'high availability', 'hochverfugbarkeit', 'failover'],
  ['ip', 'address', 'adresse', 'ipam'],
  ['subnet', 'subnetz', 'netz', 'network'],
  ['room', 'raum', 'site', 'standort'],
  ['update', 'upgrade', 'patch', 'aktualisierung'],
  ['encryption', 'verschlusselung', 'encrypt', 'verschlusseln'],
  ['monitoring', 'uberwachung'],
  ['print', 'pdf', 'word', 'document', 'dokument', 'drucken'],
  ['dark', 'dunkel', 'light', 'hell', 'theme'],
  ['permission', 'permissions', 'berechtigung', 'berechtigungen', 'rechte'],
  ['notification', 'notifications', 'benachrichtigung', 'benachrichtigungen', 'alert', 'alarm'],
  ['delete', 'loschen', 'remove', 'entfernen', 'reset', 'zurucksetzen'],
];

/** Lower case, without accents: `Grösse` and `grosse` are the same. */
export const fold = (text: string): string =>
  text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replaceAll('ß', 'ss')
    .replaceAll('’', "'");

const WORD = /[^\p{L}\p{N}.]+/u;

/** 3 = a word starts with it, 1 = inside a word (German compounds), 0 = not there. */
function rank(text: string, token: string): number {
  const words = text.split(WORD);
  if (words.includes(token)) return 4;
  if (words.some((w) => w.startsWith(token)) || text.startsWith(token)) return 3;
  // Two letters are inside of almost everything.
  return token.length > 2 && text.includes(token) ? 1 : 0;
}

/** Whether two words differ by one letter: changed, missing, added or swapped. */
function nearly(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1) return false;
  // Of a short word another first letter makes another word: wlan is not plan.
  if (b.length < 6 && a[0] !== b[0]) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  const [x, y] = [a.slice(i), b.slice(i)];
  return (
    x.slice(1) === y.slice(1) ||
    x.slice(1) === y ||
    x === y.slice(1) ||
    (x[0] === y[1] && x[1] === y[0] && x.slice(2) === y.slice(2))
  );
}

function scoreOf(title: string, words: string, token: string, loose: boolean): number {
  const direct = Math.max(rank(title, token) * 10, rank(words, token) * 4);
  if (direct > 0) return direct;
  const same = SAME.filter((g) => g.includes(token)).flat();
  const related = Math.max(0, ...same.map((s) => (rank(`${title} ${words}`, s) >= 3 ? 3 : 0)));
  if (related > 0 || !loose || token.length < 4) return related;
  return `${title} ${words}`
    .split(WORD)
    .some((w) => nearly(w, token) || nearly(w.slice(0, token.length), token))
    ? 1
    : 0;
}

/** The entries that match every word of the query, best first; `[]` without a query. */
export function search(entries: readonly SearchEntry[], query: string, limit = 40): SearchEntry[] {
  const folded = fold(query).trim();
  // An “&” as in a title says nothing by itself.
  const all = folded.split(/\s+/).filter((w) => w !== '' && w !== '&');
  const telling = all.filter((w) => !FILLERS.has(w));
  const tokens = telling.length > 0 ? telling : all;
  if (tokens.length === 0) return [];
  const find = (loose: boolean) =>
    entries
      // Something is done only when somebody has asked for it, not by a guess.
      .filter((e) => !loose || e.group !== 'action')
      .map((entry, i) => {
        const title = fold(entry.title);
        const words = fold(`${entry.words} ${entry.place}`);
        let score = 0;
        for (const token of tokens) {
          const s = scoreOf(title, words, token, loose);
          if (s === 0) return { entry, i, score: 0 };
          score += s;
        }
        if (title === folded) score += 40;
        else if (title.startsWith(folded)) score += 15;
        // Somebody thought of exactly this phrase.
        else if (tokens.length > 1 && ` ${words}`.includes(` ${folded}`)) score += 4;
        // The page itself before a setting that goes by the same name.
        if (entry.first && score > 0) score += 5;
        // What the plan uses comes before what it does not.
        return { entry, i, score: score * (entry.later ? 0.05 : entry.off ? 0.25 : 1) };
      })
      .filter((r) => r.score > 0)
      .sort((a, b) => b.score - a.score || a.i - b.i)
      .slice(0, limit)
      .map((r) => r.entry);
  // Typing errors only count when nothing matches as typed.
  const exact = find(false);
  return exact.length > 0 ? exact : find(true);
}

/** The results under their headings; the group of the best result comes first. */
export function grouped(results: readonly SearchEntry[]): [SearchGroup, SearchEntry[]][] {
  const groups = new Map<SearchGroup, SearchEntry[]>();
  for (const r of results) groups.set(r.group, [...(groups.get(r.group) ?? []), r]);
  return [...groups];
}

/** A section, or something in one that has an ID of its own, such as a fold. */
const section = (id: string) => `[data-section="${id}"], [id="${id}"]`;
const other = (locale: Locale): Locale => (locale === 'en' ? 'de' : 'en');

/** What is on a stage of the deployment plan, with the scripts' file names. */
const TAB_WORDS: Partial<Record<OutputTab, string>> = {
  order:
    'excel word sales supplier delivery address lieferadresse lieferant angebot offerte bill of materials bom parts stückliste einkauf bestellen bestellung bestellliste order list order parts list purchase cable kabel model modell',
  node: 'setup script skript strataprox-<server>.sh download',
  cluster:
    'cluster script skript strataprox-cluster.sh strataprox-storage.sh strataprox-pbs.sh download',
  verify: 'check prüfen collector script skript strataprox-collect.sh',
  export:
    'export zip json word pdf download files dateien share link teilen handover übergabe record protokoll customer kunde',
};

type Titles = (locale: Locale) => string;

/** Step, ID and title, and other words for it, such as what it was called before. */
type Section = [WizardStep, string, Titles, string?];

/** Sections of the wizard that have a title of their own. */
function wizardSections(config: ProjectConfig): Section[] {
  const g =
    (key: keyof (typeof MESSAGES)['en']['wizard']['guide']['titles']): Titles =>
    (l) =>
      MESSAGES[l].wizard.guide.titles[key];
  return [
    [
      'servers',
      'purpose',
      g('purpose'),
      'production homelab state of the servers bought installed version zweck stand der server',
    ],
    [
      'servers',
      'servers',
      g('servers'),
      'servers number of servers add remove server name cluster name anzahl server hinzufügen entfernen name',
    ],
    [
      'servers',
      'names',
      (l) => MESSAGES[l].wizard.names.title,
      'hostname naming names & addresses namen & adressen dns domain',
    ],
    ...(config.cluster.deployment === 'cluster'
      ? ([
          [
            'servers',
            'quorum',
            g('quorum'),
            'quorum votes majority qdevice witness tie breaker stimmen mehrheit zeuge',
          ],
        ] as Section[])
      : []),
    [
      'cluster',
      'compute',
      g('compute'),
      'cpu ram memory model graphics card gpu passthrough prozessor arbeitsspeicher modell grafikkarte',
    ],
    [
      'cluster',
      'load',
      g('load'),
      'load ha high availability failover hochverfügbarkeit last auslastung nested moving existing vms',
    ],
    [
      'cluster',
      'licensing',
      g('licensing'),
      'cost price subscription windows server licences kosten preis abo lizenzen',
    ],
    [
      'storage',
      'storage',
      g('storage'),
      'vm storage additional storage datastore capacity vm-speicher weiterer speicher kapazität platz boot disks system osd zfs pool disk size boot-disks grösse festplatte ssd nvme',
    ],
    [
      'storage',
      'disks',
      g('disks'),
      'disks of the servers what is in each server nas san other disks server front bays inventory disk list disks der server andere disks liste',
    ],
    [
      'network',
      'networks',
      g('networks'),
      'ip plan ip-plan subnet subnetz layout vlan list vlan plan vlan-liste vlanliste vlan-plan vlanplan network stack netzwerk-stack sdn vnet zone new add vlan port group portgroup neues vlan',
    ],
    ['network', 'addresses', g('addresses'), 'ip plan ip-plan ip address adresse'],
    [
      'network',
      'switch-ports',
      g('switchPorts'),
      'switch port patch cable plugged front kabel stecker belegung patchplan',
    ],
    ['network', 'ports', g('ports')],
    [
      'backup',
      'backup',
      g('backup'),
      'backup solution target pbs veeam nas datastore size backup-lösung ziel grösse',
    ],
    ...(plannedJobs(config).length > 0
      ? ([
          [
            'backup',
            'retention',
            g('retention'),
            'backup job schedule prune night keep zeitplan aufbewahrung nacht',
          ],
        ] as Section[])
      : []),
    [
      'rooms',
      'rooms',
      (l) => MESSAGES[l].rooms.title,
      'rack cabinet serverschrank schrank höheneinheit units pdu room raum',
    ],
    ['rooms', 'power', (l) => MESSAGES[l].rooms.power.title, 'ups usv watt outage stromausfall'],
    [
      'operations',
      'admins',
      g('admins'),
      'admin access users accounts rights roles admin-zugriff benutzer konten rechte rollen vpn',
    ],
    [
      'operations',
      'alerts',
      g('alerts'),
      'notifications alerts mail smtp gotify webhook benachrichtigungen alarme',
    ],
    [
      'operations',
      'security',
      g('security'),
      'security hardening sicherheit härtung ssh certificate zertifikat lets encrypt log',
    ],
    ['operations', 'monitoring', g('monitoring')],
    ['operations', 'manager', g('manager'), 'pdm proxmox datacenter manager multi cluster mehrere'],
    ['operations', 'operate', g('operate')],
  ];
}

const DOC_SECTIONS: [string, 'level' | 'contents' | 'titlePage' | 'exportTitle' | 'preview'][] = [
  ['docs-level', 'level'],
  ['docs-set-contents', 'contents'],
  ['docs-set-title', 'titlePage'],
  ['docs-export', 'exportTitle'],
  ['docs-preview', 'preview'],
];

/** Everything that can be found in the project, without the actions of the app. */
export function searchEntries(
  config: ProjectConfig,
  guests: readonly Guest[],
  plan: DeploymentPlan,
  locale: Locale,
  has: AppHas = { service: false, deploy: false, admin: false, built: true },
  hosts: readonly SearchHost[] = [],
  services: readonly Service[] = [],
): SearchEntry[] {
  const t = MESSAGES[locale];
  const alt = MESSAGES[other(locale)];
  const entries: SearchEntry[] = [];
  const page = (
    id: string,
    group: SearchGroup,
    titles: [string, string],
    place: string,
    hash: string,
    selectors: string[] = [],
    words = '',
  ) =>
    entries.push({
      id,
      group,
      title: titles[0],
      words: `${titles[1]} ${words}`,
      place,
      target: { kind: 'page', hash, selectors },
    });

  // What somebody has plugged in beside the plan, by the name it has.
  for (const o of config.switchFaces?.own ?? [])
    if (o.name)
      page(
        `own-${o.id}`,
        'server',
        [o.name, o.note ?? ''],
        `${t.common.steps.network.title} · ${t.wizard.guide.titles.switchPorts}`,
        '#/design/network',
        [`[data-cables~="${o.id}"]`, section('switch-ports')],
        'device cable switch port gerät kabel',
      );

  const serverPage = t.servers.title;
  for (const h of hosts) {
    page(
      `server-${h.node}`,
      'server',
      [h.host, `${h.words} ip address adresse version serial number seriennummer cpu ram`],
      `${t.output.operation.title} · ${serverPage}`,
      toHash({ view: 'servers', node: h.node }),
      [],
      'server node host knoten',
    );
    entries.at(-1)!.first = true;
  }

  for (const s of services) {
    page(
      `service-${s.id}`,
      'guest',
      [s.name, `${s.contact} ${s.note}`],
      t.services.title,
      toHash({ view: 'services' }),
      [section(`service-${s.id}`)],
      `${t.services.title} ${alt.services.title} service dienst`,
    );
    entries.at(-1)!.first = true;
  }

  for (const g of guests)
    page(
      `guest-${g.id}`,
      'guest',
      [`${g.id} (${g.name})`, `${g.purpose} ${g.address}`],
      t.guests.title,
      toHash({ view: 'guests', guest: g.id }),
      [],
      `${g.kind} ${g.kind === 'container' ? 'lxc container' : 'vm'}`,
    );

  const label = (step: WizardStep) => t.common.steps[step].title;
  for (const f of SEARCH_FIELDS) {
    if (f.gone?.(config)) continue;
    const off = f.on !== undefined && !f.on(config);
    const via = viaOf(f.field);
    // The choice it depends on can be in another step: then go straight there.
    const choice = off ? SEARCH_FIELDS.find((x) => x.field === via[0]) : undefined;
    const target =
      choice && choice.step !== f.step
        ? { step: choice.step, field: choice.field, via: via.slice(1) }
        : { step: f.step, field: f.field, via };
    entries.push({
      id: `field-${f.field}`,
      group: 'setting',
      title: f.label(t),
      words: `${f.label(alt)} ${f.words ?? ''}`,
      place: f.place?.(t) ?? label(f.step),
      target: { kind: 'field', ...target },
      ...(off ? { off: true } : {}),
    });
  }

  for (const p of planStorages(config))
    page(
      `storage-${p.id}`,
      'setting',
      [p.id, 'storage pool datastore speicher disks'],
      label('storage'),
      toHash({ view: 'wizard', step: 'storage' }),
      [`[id="storage-settings-${p.id}"]`, section('storage')],
    );

  // The networks by the names somebody gave them.
  const named = networksUsed(config, locale).filter((n) => /^(?:vnet|vlan|net):/.test(n.key));
  const bridges = (config.network.bridges ?? []).map((b, i) => ({ key: `bridge:${i}`, name: [b.name, b.note].filter(Boolean).join(' · '), vlan: null, subnet: b.subnet })); // prettier-ignore
  for (const n of [...named, ...bridges])
    page(
      `network-${n.key}`,
      'setting',
      [n.name, [n.vlan && `vlan ${n.vlan}`, n.subnet].filter(Boolean).join(' ')],
      label('network'),
      toHash({ view: 'wizard', step: 'network' }),
      [`[data-network="${n.key}"]`],
    );

  // Pages, then their sections.
  const bar = t.app.topBar;
  for (const step of WIZARD_STEPS)
    page(
      `step-${step}`,
      'page',
      [label(step), alt.common.steps[step].title],
      bar.wizard,
      toHash({ view: 'wizard', step }),
    );
  // The collector script and where its file is loaded: a section of its own once they are installed.
  const existing = readsServers(config, 0);
  const readStep: WizardStep = existing ? 'servers' : 'network';
  const readTitle = existing ? 'stepTitle' : 'open';
  page(
    'read-servers',
    'page',
    [t.wizard.inventory[readTitle], alt.wizard.inventory[readTitle]],
    `${bar.wizard} · ${label(readStep)}`,
    toHash({ view: 'wizard', step: readStep }),
    [existing ? '[data-field="inventory"]' : section('read-servers')],
    'collector collect script skript strataprox-collect.sh import disks nic einlesen auslesen inventory',
  );
  for (const [step, id, title, words] of wizardSections(config))
    page(
      `section-${id}`,
      'page',
      [title(locale), title(other(locale))],
      `${bar.wizard} · ${label(step)}`,
      toHash({ view: 'wizard', step }),
      [section(id)],
      words,
    );
  page(
    'guests',
    'page',
    [t.guests.title, alt.guests.title],
    '',
    toHash({ view: 'guests' }),
    [],
    'list liste vms machines maschinen',
  );
  page(
    'guests-usage',
    'page',
    [t.guests.usage.title, alt.guests.usage.title],
    t.guests.title,
    toHash({ view: 'guests' }),
    [section('guests-usage')],
    'free space left full storage capacity room for more guests vms memory cpu freier platz speicher voll frei kapazität auslastung load',
  );
  // A cluster that runs is not set up from here again.
  const tabs = OUTPUT_TABS.filter((x) => !config.meta.running || x === 'overview' || x === 'order' || x === 'export'); // prettier-ignore
  for (const tab of tabs)
    page(
      `tab-${tab}`,
      'page',
      [t.output.view.stages[tab].title, alt.output.view.stages[tab].title],
      bar.deploymentPlan,
      toHash({ view: 'output', tab }),
      [],
      TAB_WORDS[tab] ?? '',
    );
  if (!config.meta.running)
    page(
      'plan-topology',
      'page',
      [t.output.summary.topology, alt.output.summary.topology],
      bar.deploymentPlan,
      toHash({ view: 'output', tab: 'overview' }),
      [section('plan-topology')],
      'diagram diagramm drawing zeichnung',
    );
  page(
    'docs',
    'page',
    [bar.documentation, alt.app.topBar.documentation],
    '',
    '#/docs',
    [],
    'report',
  );
  for (const [id, key] of DOC_SECTIONS)
    page(
      id,
      'page',
      [t.output.docs[key], alt.output.docs[key]],
      bar.documentation,
      '#/docs',
      [section(id)],
      id === 'docs-preview'
        ? 'export word pdf print drucken'
        : id === 'docs-export'
          ? 'export copy onenote outlook teams markdown kopieren'
          : '',
    );

  const step = (tab: OutputTab, s: PlanStep) =>
    page(
      `plan-${s.key}`,
      'step',
      [s.title, s.id.replace(/[.-]/g, ' ')],
      `${bar.deploymentPlan} · ${t.output.view.stages[tab].title}`,
      toHash({ view: 'output', tab }),
      [section(`plan-${s.key}`), `[data-plan-step="${s.key}"]`],
      // Whoever looks for the list of the cables finds it there.
      `${firstWords(s.commands)} ${s.id === 'prep.switches' ? 'cable list cables connections kabel kabelliste verkabelung verbindungen' : ''}`,
    );
  // Nobody may run them on a cluster that is in use, so they are no answer there.
  if (!config.meta.running) {
    plan.prepare.forEach((s) => step('prepare', s));
    // The same for every server; the page shows the first one.
    plan.perNode[0]?.forEach((s) => step('node', s));
    plan.cluster.forEach((s) => step('cluster', s));
    plan.verify.forEach((s) => step('verify', s));
  }
  plan.operate.forEach((s) => {
    // The move is planned long before there is a cluster to run it on.
    const early = !has.built && s.id.startsWith('migrate.');
    page(
      `plan-${s.key}`,
      'step',
      [s.title, s.id.replace(/[.-]/g, ' ')],
      early ? t.moves.title : t.output.operation.title,
      early ? toHash({ view: 'moves' }) : '#/tasks',
      early
        ? [section('migration-steps')]
        : [section(`plan-${s.key}`), `[data-plan-step="${s.key}"]`],
      firstWords(s.commands),
    );
  });
  for (const p of SEARCH_PAGES) {
    if (p.needs && !has[p.needs]) continue;
    entries.push({
      id: p.id,
      group: 'page',
      title: p.title(t),
      words: `${p.title(alt)} ${p.words ?? ''}`,
      place: p.place?.(t) ?? '',
      target: {
        kind: 'page',
        hash: toHash(p.route),
        selectors: [...(p.pick ?? []), ...(p.at ?? []).map(section)],
      },
      ...(p.cluster && (has.built ? { first: true } : { later: true })),
    });
  }

  const guide = guestGuide(config, {}, locale);
  const altGuide = guestGuide(config, {}, other(locale));
  guide.forEach((s, i) =>
    s.items.forEach((item, k) =>
      page(
        `guide-${s.id}-${item.id}`,
        'guide',
        [item.title, altGuide[i]?.items[k]?.title ?? ''],
        `${t.guests.title} · ${s.title}`,
        '#/guests/guide',
        [section(`guests-${s.id}`)],
      ),
    ),
  );
  page(
    'guide-devices',
    'guide',
    [t.guests.devices.title, alt.guests.devices.title],
    t.guests.title,
    '#/guests/guide',
    [section('guests-devices')],
    'gpu usb pci passthrough durchreichen',
  );
  page(
    'guide-decide',
    'guide',
    [t.guests.decide.title, alt.guests.decide.title],
    t.guests.title,
    '#/guests/guide',
    [section('guests-decide')],
  );
  page(
    'guide-ups',
    'guide',
    [t.ups.title, alt.ups.title],
    '',
    '#/ups',
    [],
    'ups usv nut apcupsd snmp usb ecoflow nas synology qnap raspberry powerstation power outage stromausfall einrichten setup',
  );
  for (const k of UPS_TROUBLES)
    page(
      `guide-ups-${k}`,
      'guide',
      [t.ups.trouble.items[k].title, alt.ups.trouble.items[k].title],
      t.ups.title,
      '#/ups',
      [`[data-trouble="${k}"]`, section('ups-trouble')],
      `ups usv nut ${t.ups.trouble.items[k].sign.replaceAll('`', '')}`,
    );
  return entries;
}

/** The choices a field depends on, nearest first. */
function viaOf(field: string): string[] {
  const chain: string[] = [];
  let at = SEARCH_FIELDS.find((f) => f.field === field)?.via;
  while (at && !chain.includes(at)) {
    chain.push(at);
    at = SEARCH_FIELDS.find((f) => f.field === at)?.via;
  }
  return chain;
}

/** The programs a step runs, e.g. `pvecm`, `pvesm`. */
const firstWords = (commands = ''): string =>
  [
    ...new Set(
      commands
        .split('\n')
        .map((line) => /^[a-z][\w-]*/.exec(line)?.[0] ?? '')
        .filter(Boolean),
    ),
  ].join(' ');
