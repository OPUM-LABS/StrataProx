// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { Download, RefreshCw, ShieldCheck } from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';
import {
  byPackage,
  sortMachines,
  summarizeSecurity,
  type SecuritySummary,
} from '../../engine/securitySummary.ts';
import { decisions, onceEach, openHoles } from '../../engine/onceEach.ts';
import { securityRows } from '../../engine/securityReport.ts';
import { useDateLocale, useLocale, useT } from '../../i18n/index.ts';
import { csvFile } from '../../lib/csv.ts';
import { downloadText } from '../../lib/download.ts';
import { handDevices } from '../../engine/handDevices.ts';
import { hasService, isAdmin } from '../../lib/service.ts';
import { useMayEdit } from '../../store/useMayEdit.ts';
import { useProject } from '../../store/projectStore.ts';
import { useAttacks } from './useAttacks.ts';
import { ServiceFailure, switchSecurity } from '../../lib/serviceApi.ts';
import type { ListId, SecurityState } from '../../lib/serviceTypes.ts';
import { toHash } from '../../lib/hashNav.ts';
import type { Hole, SecurityReport } from '../../model/securityFacts.ts';
import { GuideHeader } from '../guided/GuideHeader.tsx';
import { Banner } from '../ui/Banner.tsx';
import { Button } from '../ui/Button.tsx';
import { inputClass } from '../ui/Field.tsx';
import { FormSection } from '../ui/FormSection.tsx';
import { Segmented } from '../ui/Segmented.tsx';
import { isBuilt } from '../../engine/changePicture.ts';
import { AccessPanel } from '../operation/AccessPanel.tsx';
import { AllowVms } from './AllowVms.tsx';
import { Accepted } from './Accepted.tsx';
import { AcceptContext } from './acceptContext.ts';
import { DevicesDue } from './DevicesDue.tsx';
import { Holes } from './Holes.tsx';
import { MachineRow } from './MachineRow.tsx';
import { NotChecked } from './NotChecked.tsx';
import { Processors } from './Processors.tsx';
import { Related } from './Related.tsx';
import { StillRuns } from './StillRuns.tsx';
import { useSecurity } from './useSecurity.ts';

const muted = 'text-sm text-slate-600 dark:text-slate-400';
const link = 'font-medium text-accent-700 underline underline-offset-2 dark:text-accent-400';

/** Known holes in what is installed on the servers and in the guests of the open project. */
export function SecurityView() {
  const T = useT();
  const t = T.security;
  const security = useSecurity();
  const { any, states, error } = security;
  const isOn = states?.some((s) => s.on) ?? false;
  const devices = useProject((s) => s.devices);
  const byHand = useMemo(() => handDevices(devices), [devices]);
  const known = useAttacks(byHand);
  const built = useProject((s) => isBuilt(s.config, s.servers, s.checklistState, s.deployed));
  const switched = async () => {
    known.again();
    await security.refresh();
  };
  const body = (): ReactNode => {
    if (!hasService)
      return (
        <Banner tone="info" title={t.onlyHosted}>
          {t.onlyHostedText}
        </Banner>
      );
    // Nothing to compare, but something to be warned of.
    if (!any && byHand.length > 0)
      return known.on === false ? <SwitchOn onDone={switched} /> : null;
    if (!any)
      return (
        <Banner tone="info" title={t.notConnected}>
          <p>{t.notConnectedText}</p>
          <p className="mt-2">
            <a className={link} href={toHash({ view: 'connections' })}>
              {t.toOperation}
            </a>
          </p>
        </Banner>
      );
    if (!states) return error ? null : <p className={muted}>{t.loading}</p>;
    if (!states.some((s) => s.on)) return <SwitchOn onDone={switched} />;
    const reports = states.flatMap((s) => s.report ?? []);
    const working = states.some((s) => s.working);
    return (
      <>
        {working && (
          <p role="status" className="flex items-center gap-2 text-sm">
            <RefreshCw className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden />
            {reports.length > 0 ? t.again : t.first}
          </p>
        )}
        {!working && states.some((s) => s.broken) && (
          <Banner tone="warning" title={t.broken}>
            {t.brokenText}
          </Banner>
        )}
        {!working && states.some((s) => !s.report) && reports.length > 0 && (
          <Banner tone="warning" title={t.noReport}>
            {t.noReportText}
          </Banner>
        )}
        {reports.length > 0 && <Report states={states} security={security} />}
        {reports.length === 0 && !working && <p className="text-sm">{t.nothingYet}</p>}
      </>
    );
  };
  return (
    <div className="flex w-full flex-col gap-5">
      <GuideHeader title={t.title} intro={t.intro} />
      {error && <Banner tone="error" title={T.service.failures[error]} />}
      {body()}
      {hasService && <DevicesDue attacks={known.attacks} />}
      {states && isOn && (
        <Lists states={states} working={states.some((s) => s.working)} security={security} />
      )}
      {built && <AccessPanel />}
    </div>
  );
}

function SwitchOn({ onDone }: { onDone: () => Promise<void> }) {
  const T = useT();
  const t = T.security;
  const [failed, setFailed] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <section className="flex flex-col gap-3 rounded-md border-l-4 border-accent-500 bg-accent-50 dark:bg-accent-500/10 px-4 py-3 text-sm">
      <h2 className="font-semibold">{t.off.title}</h2>
      <ul className="list-disc space-y-1 pl-5">
        {t.off.points.map((p) => (
          <li key={p}>{p}</li>
        ))}
      </ul>
      {isAdmin ? (
        <div>
          <Button
            variant="primary"
            busy={busy}
            icon={<ShieldCheck className="h-4 w-4" aria-hidden />}
            onClick={() => {
              setBusy(true);
              switchSecurity(true)
                .then(onDone)
                .catch((e: unknown) =>
                  setFailed(T.service.failures[e instanceof ServiceFailure ? e.code : 'offline']),
                )
                .finally(() => setBusy(false));
            }}
          >
            {t.off.on}
          </Button>
        </div>
      ) : (
        <p>{t.off.ask}</p>
      )}
      {failed && (
        <p role="alert" className="text-red-700 dark:text-red-400">
          {failed}
        </p>
      )}
    </section>
  );
}

function Tile({
  tone,
  value,
  title,
  text,
  ago,
}: {
  tone: string;
  value: number | '?';
  title: string;
  text: string;
  ago?: string | undefined;
}) {
  return (
    <div
      className={`rounded-md border-t-4 bg-slate-100 px-4 py-3 dark:bg-slate-900 ${value !== 0 ? tone : 'border-slate-300 dark:border-slate-700'}`}
    >
      <p className="text-2xl font-semibold tabular-nums">{value}</p>
      <p className="text-sm font-medium">{title}</p>
      <p className="text-xs text-slate-600 dark:text-slate-400">{text}</p>
      {ago && <p className="text-xs text-slate-600 dark:text-slate-400">{ago}</p>}
    </div>
  );
}

function Tiles({
  sum,
  before,
  noAttacked,
}: {
  sum: SecuritySummary;
  before: SecurityReport['before'];
  /** The list of them was never fetched. */
  noAttacked: boolean;
}) {
  const T = useT().security;
  const t = T.tiles;
  const dates = useDateLocale();
  const ago = (n: number | undefined) =>
    before && n !== undefined
      ? T.ago(
          new Date(before.day).toLocaleDateString(dates, { dateStyle: 'medium', timeZone: 'UTC' }),
          n,
        )
      : undefined;
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <Tile
        tone="border-red-500"
        value={noAttacked ? '?' : sum.attacked.holes}
        title={t.attacked}
        text={
          noAttacked
            ? t.attackedUnknown
            : sum.attacked.holes > 0
              ? t.on(sum.attacked.machines)
              : t.attackedNone
        }
        ago={ago(before?.attacked)}
      />
      <Tile
        tone="border-amber-500"
        value={sum.repair.packages}
        title={t.repair}
        text={sum.repair.packages > 0 ? t.on(sum.repair.machines) : t.repairNone}
        ago={ago(before?.repair)}
      />
      <Tile
        tone="border-blue-500"
        value={sum.waiting.packages}
        title={t.waiting}
        text={sum.waiting.packages > 0 ? t.waitingText : t.waitingNone}
        ago={ago(before?.waiting)}
      />
      <Tile
        tone="border-slate-500"
        value={sum.unknown}
        title={t.unknown}
        text={t.checked(sum.checked)}
      />
    </div>
  );
}

/** A notice is also found by the CVEs it is about. */
const numbersOf = (h: Hole) => [h.id, ...(h.cves ?? [])];

function Report({
  states,
  security,
}: {
  states: SecurityState[];
  security: ReturnType<typeof useSecurity>;
}) {
  const canEdit = useMayEdit();
  const t = useT().security;
  const dates = useDateLocale();
  const locale = useLocale();
  const [now] = useState(() => new Date().toISOString());
  const { reports, taken } = useMemo(
    () =>
      openHoles(
        states.flatMap(({ report, accepted }) => (report ? [{ report, accepted }] : [])),
        now,
      ),
    [states, now],
  );
  const actions = useMemo(
    () => (canEdit ? { accept: security.accept, takeBack: security.takeBack } : {}),
    [canEdit, security.accept, security.takeBack],
  );
  const save = () => {
    const { header, rows } = securityRows(
      onceEach(states.flatMap((s) => s.report ?? [])),
      decisions(states.map((s) => s.accepted)),
      locale,
      now,
    );
    downloadText(`${t.file}.csv`, csvFile(header, rows), 'text/csv');
  };
  const [by, setBy] = useState<'machine' | 'package'>('machine');
  const [search, setSearch] = useState('');
  const all = useMemo(() => sortMachines(reports.flatMap((r) => r.machines)), [reports]);
  const words = search.toLowerCase().split(/\s+/).filter(Boolean);
  const fits = (text: string) => words.every((w) => text.toLowerCase().includes(w));
  const machines = all.filter((m) =>
    fits(
      [m.name, m.id, m.node, m.image, m.inside, m.system, ...m.findings.flatMap((f) => [f.package, ...f.holes.flatMap(numbersOf)])].join(' '), // prettier-ignore
    ),
  );
  const packages = useMemo(() => byPackage(all), [all]).filter((p) =>
    fits([p.package, ...p.machines.map((m) => m.name), ...p.holes.flatMap(numbersOf)].join(' ')),
  );
  const sumOf = summarizeSecurity(reports);
  const look = reports.flatMap((r) => r.look);
  const readAt = reports.map((r) => r.readAt).sort()[0]!;
  return (
    <AcceptContext value={actions}>
      <Tiles
        sum={sumOf}
        before={reports.length === 1 ? reports[0]!.before : undefined}
        noAttacked={reports.some((x) => x.missing?.includes('attacked'))}
      />
      <FormSection
        id="security-holes"
        title={t.holes}
        description={t.holesText(
          new Date(readAt).toLocaleString(dates, { dateStyle: 'medium', timeStyle: 'short' }),
        )}
      >
        <div className="flex flex-wrap items-center gap-2">
          <Segmented
            label={t.by.label}
            hideLabel
            size="sm"
            value={by}
            options={[
              { value: 'machine', label: t.by.machine },
              { value: 'package', label: t.by.package },
            ]}
            onChange={setBy}
          />
          <input
            type="search"
            aria-label={t.search}
            placeholder={t.search}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className={`${inputClass} min-w-48 flex-1`}
          />
          <Button icon={<Download className="h-4 w-4" aria-hidden />} onClick={save}>
            {t.save}
          </Button>
        </div>
        {by === 'machine' ? (
          <div className="divide-y divide-slate-200 bg-white dark:bg-slate-900 rounded-sm border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
            {machines.map((m) => (
              <MachineRow key={`${m.node} ${m.id ?? ''} ${m.image ?? ''} ${m.name}`} machine={m} />
            ))}
          </div>
        ) : (
          <ul className="divide-y divide-slate-200 bg-white dark:bg-slate-900 rounded-sm border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
            {packages.map((p) => (
              <li
                key={`${p.from} ${p.package} ${p.state}`}
                className="flex flex-col gap-1.5 px-4 py-3 text-sm"
              >
                <p className="flex flex-wrap items-baseline gap-x-3">
                  <span className="font-medium break-all">{p.package}</span>
                  <span
                    className={p.state === 'waiting' ? '' : 'text-amber-800 dark:text-amber-300'}
                  >
                    {t.state[p.state]}
                  </span>
                </p>
                <p className="text-xs break-words text-slate-600 dark:text-slate-400">
                  {t.onMachines(p.machines.length)}{' '}
                  {p.machines
                    .slice(0, 12)
                    .map((m) => m.name)
                    .join(', ')}
                  {p.machines.length > 12 && ' …'}
                </p>
                <Holes holes={p.holes} of={p} />
              </li>
            ))}
          </ul>
        )}
        {(by === 'machine' ? machines : packages).length === 0 && (
          <p className="text-sm">
            {search ? t.noMatch : sumOf.unknown > 0 ? t.goodSoFar : t.allGood}
          </p>
        )}
      </FormSection>
      {look.length > 0 && (
        <Banner tone="info" title={t.look}>
          <ul className="mt-1 list-disc space-y-1 pl-5">
            {look.map((a) => (
              <li key={a.id}>
                <a
                  className="underline underline-offset-2"
                  href={a.url}
                  target="_blank"
                  rel="noreferrer"
                >
                  {a.id}
                </a>
                : {a.title}
              </li>
            ))}
          </ul>
        </Banner>
      )}
      <StillRuns reports={reports} />
      <Processors reports={reports} />
      <AllowVms reports={reports} />
      <Accepted taken={taken} />
      <Related />
      <NotChecked reports={reports} />
    </AcceptContext>
  );
}

const LISTS: { id: ListId; url: string }[] = [
  { id: 'debian', url: 'https://security-tracker.debian.org/' },
  { id: 'proxmox', url: 'https://forum.proxmox.com/forums/security-advisories.26/' },
  { id: 'attacked', url: 'https://www.cisa.gov/known-exploited-vulnerabilities-catalog' },
  { id: 'likely', url: 'https://www.first.org/epss/' },
];

const MAKERS: Record<string, { name: string; url: string }> = {
  alpine: { name: 'Alpine', url: 'https://security.alpinelinux.org/' },
  ubuntu: { name: 'Ubuntu', url: 'https://ubuntu.com/security/notices' },
  almalinux: { name: 'AlmaLinux', url: 'https://errata.almalinux.org/' },
  rocky: { name: 'Rocky Linux', url: 'https://errata.rockylinux.org/' },
  rhel: { name: 'RHEL', url: 'https://access.redhat.com/security/data' },
  fedora: { name: 'Fedora', url: 'https://bodhi.fedoraproject.org/' },
  suse: { name: 'SLES', url: 'https://www.suse.com/support/security/oval/' },
  opensuse: { name: 'openSUSE', url: 'https://www.suse.com/support/security/oval/' },
  synology: { name: 'Synology', url: 'https://www.synology.com/en-global/security/advisory' },
  qnap: { name: 'QNAP', url: 'https://www.qnap.com/en/security-advisories' },
  freebsd: { name: 'FreeBSD', url: 'https://vuxml.freebsd.org/freebsd/' },
  opnsense: { name: 'OPNsense', url: 'https://github.com/opnsense/core/security/advisories' },
  ipfire: { name: 'IPFire', url: 'https://www.ipfire.org/downloads' },
  unifi: { name: 'UniFi', url: 'https://community.ui.com/releases/security-advisory' },
  pfsense: { name: 'pfSense', url: 'https://docs.netgate.com/advisories/index.html' },
  truenas: { name: 'TrueNAS', url: 'https://security.truenas.com/' },
};

/** Where the answers come from and how old the lists are. */
function Lists({
  states,
  working,
  security,
}: {
  states: SecurityState[];
  working: boolean;
  security: ReturnType<typeof useSecurity>;
}) {
  const canEdit = useMayEdit();
  const t = useT().security;
  const dates = useDateLocale();
  const { lists, makers } = states[0]!;
  const rows = [
    ...LISTS.map(({ id, url }) => ({ id, url, name: t.lists[id], state: lists[id] })),
    ...Object.entries(makers).map(([key, state]) => {
      const [maker = '', release = ''] = key.split('-');
      const { name, url } = MAKERS[maker] ?? { name: maker, url: '' };
      const which = maker !== 'opensuse' ? release : release === 'tumbleweed' ? 'Tumbleweed' : `Leap ${release}`; // prettier-ignore
      return { id: key, url, name: t.lists.maker(`${name} ${which}`.trim()), state };
    }),
  ];
  return (
    <FormSection id="security-lists" title={t.lists.title} description={t.lists.text}>
      <ul className="flex flex-col gap-1.5 text-sm">
        {rows.map(({ id, url, name, state: { at, error } }) => {
          return (
            <li key={id}>
              <a
                className="underline underline-offset-2"
                href={url}
                target="_blank"
                rel="noreferrer"
              >
                {name}
              </a>
              <span className="text-slate-600 dark:text-slate-400">
                {': '}
                {at
                  ? t.lists.from(
                      new Date(at).toLocaleString(dates, {
                        dateStyle: 'medium',
                        timeStyle: 'short',
                      }),
                    )
                  : t.lists.never}
              </span>
              {error && (
                <span className="block text-xs text-amber-800 dark:text-amber-300">
                  {t.lists.failed(error)}
                </span>
              )}
            </li>
          );
        })}
      </ul>
      <div className="flex flex-wrap gap-2">
        {canEdit && (
          <Button
            disabled={working}
            icon={<RefreshCw className="h-4 w-4" aria-hidden />}
            onClick={() => void security.check()}
          >
            {t.compare}
          </Button>
        )}
        {isAdmin && (
          <Button
            variant="ghost"
            onClick={() => {
              if (window.confirm(t.off.confirm))
                void switchSecurity(false).then(security.refresh, security.refresh);
            }}
          >
            {t.off.off}
          </Button>
        )}
      </div>
    </FormSection>
  );
}
