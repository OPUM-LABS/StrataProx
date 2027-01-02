// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { LoaderCircle } from 'lucide-react';
import { useId, useMemo, useState } from 'react';
import { bootDisksOk, type BootDisks } from '../../engine/answerFile.ts';
import { bootDisksOf } from '../../engine/bareDisks.ts';
import { placeOf } from '../../engine/bareServers.ts';
import { regionProblems } from '../../engine/installRegions.ts';
import {
  bootDisksInWords,
  dataDisksInWords,
  managementInWords,
  managementNic,
} from '../../engine/installSheet.ts';
import { diskOf } from '../../engine/realStorage.ts';
import { useNetworkPlan } from '../../engine/useNetworkPlan.ts';
import { useDateLocale, useLocale, useT } from '../../i18n/index.ts';
import { ranOut, silent, type InstallState } from '../../lib/deployGuide.ts';
import { diskExamples, isQemu } from '../../lib/diskExamples.ts';
import { likeBefore } from '../../lib/likeBefore.ts';
import { keptDisks } from '../../lib/keptDisks.ts';
import { assignMachine, releaseMachine } from '../../lib/serviceApi.ts';
import { ANSWER_MINUTES, type Deployment, type InstallMachine } from '../../lib/serviceTypes.ts';
import { serializeProject } from '../../model/projectFile.ts';
import { pickProjectData, projectStore, useProject } from '../../store/projectStore.ts';
import { serviceProjects } from '../../store/serviceProjects.ts';
import { StillOn } from '../reading/StillOn.tsx';
import { Button } from '../ui/Button.tsx';
import { Field, inputClass } from '../ui/Field.tsx';
import { Fold } from '../ui/Fold.tsx';
import { InlineCode } from '../ui/InlineCode.tsx';
import { StepText } from '../ui/StepText.tsx';
import { Countdown } from './Countdown.tsx';
import { IsoDownload } from './IsoDownload.tsx';
import { useDisksText } from '../wizard/useDisksText.ts';
import type { Install } from './useInstallState.ts';

const muted = 'text-xs text-slate-600 dark:text-slate-400';

type Act = Install['act'];

const nameOf = (m: InstallMachine) => [m.vendor, m.model].filter(Boolean).join(' ') || '–';

/** Above the servers: how a machine gets here, and those nobody has assigned yet. */
export function NewMachines({
  deployment,
  machines,
  missing,
  now,
  act,
}: {
  deployment: Deployment;
  machines: InstallMachine[];
  /** The servers without Proxmox VE and what they wait for. */
  missing: ReadonlyMap<number, InstallState>;
  now: number;
  act: Act;
}) {
  const t = useT().service.deploy.auto;
  const g = useT().service.deploy.guide;
  const stick = useT().engine.checklist['install.service'];
  const dates = useDateLocale();
  const readByIso = useProject((x) => Object.values(x.servers).some((f) => f.bare));
  const { servers } = deployment;
  const waiting = machines.filter((m) => !m.assigned);
  const next = servers.find((s) => missing.get(s.index) === 'next');
  if (waiting.length === 0 && !next) return null;
  const open = servers.filter((s) => !machines.some((m) => m.assigned?.server === s.index));
  // One that has Proxmox VE is only offered to be installed anew, after the others.
  const offered = [
    ...open.filter((s) => missing.has(s.index)),
    ...open.filter((s) => !missing.has(s.index)),
  ];
  return (
    <section
      data-guide="machines"
      aria-labelledby="deploy-machines"
      className={`flex scroll-mt-[calc(var(--header-h,4rem)+var(--guide-room,0px)+4rem)] flex-col gap-3 rounded-lg border bg-white p-4 dark:bg-slate-900 ${waiting.length > 0 ? 'border-accent-500' : 'border-slate-200 dark:border-slate-800'}`}
    >
      <h3 id="deploy-machines" className="text-sm font-semibold">
        {waiting.length > 0 ? t.machines : t.startNext}
      </h3>
      <StillOn />
      {waiting.map((m, i) => (
        <div
          key={m.id}
          className={`flex flex-col gap-3 ${i > 0 ? 'border-t border-slate-200 pt-3 dark:border-slate-800' : ''}`}
        >
          <div className="flex flex-wrap items-start justify-between gap-2">
            <Identity machine={m} />
            <Button variant="ghost" onClick={() => void act(() => releaseMachine(m.id))}>
              {t.forget}
            </Button>
          </div>
          <p className="text-sm">
            {m.goesOn !== undefined
              ? t.goesOn(servers.find((s) => s.index === m.goesOn)?.hostname ?? '')
              : m.installedAs !== undefined
                ? t.installedAs(servers.find((s) => s.index === m.installedAs)?.hostname ?? '')
                : silent(m, now)
                  ? t.silent(
                      new Date(m.lastSeen).toLocaleString(dates, {
                        dateStyle: 'medium',
                        timeStyle: 'short',
                      }),
                    )
                  : t.asksAgain}
          </p>
          <AssignForm
            machine={m}
            machines={machines}
            servers={offered}
            hostname={(i) => servers.find((s) => s.index === i)?.hostname ?? ''}
            missing={missing}
            act={act}
          />
        </div>
      ))}
      {waiting.length === 0 && next && (
        <p className="text-sm" role="status">
          {machines.length === 0
            ? t.none
            : t.more(servers.length - missing.size, servers.length, next.hostname)}
        </p>
      )}
      <details className="text-sm" open={machines.length === 0 || undefined}>
        <summary className="cursor-pointer font-medium">{t.howToStart}</summary>
        <div className="mt-2 flex flex-col gap-3">
          <IsoDownload seen={machines.map((m) => m.lastSeen)} />
          {readByIso && <p className="font-medium">{g.sameStick}</p>}
          <ol className="flex list-decimal flex-col gap-1 pl-5">
            {g.machineSteps.map((x) => (
              <li key={x}>{x}</li>
            ))}
          </ol>
          <details>
            <summary className="cursor-pointer font-medium">{stick.mediaTitle}</summary>
            <p className="mt-2">
              <InlineCode text={stick.media} />
            </p>
          </details>
        </div>
      </details>
    </section>
  );
}

/** What tells a machine apart: its make, serial number and cards. */
function Identity({ machine: m }: { machine: InstallMachine }) {
  const t = useT().service.deploy.auto;
  return (
    <div className="min-w-0">
      <p className="text-sm font-medium">{nameOf(m)}</p>
      <p className={`${muted} break-all`}>
        {m.serial ? (
          <>
            {t.serial}: <span className="font-mono">{m.serial}</span>. {t.serialWhere}
          </>
        ) : (
          t.unknownSerial
        )}
      </p>
      <p className={`${muted} font-mono`}>
        {m.nics.map((n) => (n.name ? `${n.name} ${n.mac}` : n.mac)).join(' · ')}
      </p>
    </div>
  );
}

/** In the card of a server: its machine, until Proxmox VE is on it. */
export function MachineOf({ machine: m, now }: { machine: InstallMachine; now: number }) {
  const t = useT().service.deploy.auto;
  const dates = useDateLocale();
  const time = (at: string) =>
    new Date(at).toLocaleString(dates, { dateStyle: 'medium', timeStyle: 'short' });
  if (m.reported) return null;
  if (m.answeredAt) {
    const minutes = Math.max(0, Math.floor((now - Date.parse(m.answeredAt)) / 60_000));
    return (
      <Running
        label={t.installing(minutes)}
        text={minutes < 20 ? t.installingText : t.installingLong}
      />
    );
  }
  if (!m.assigned) return null;
  if (m.disksGone) return <p className="text-sm">{t.disksGone}</p>;
  if (ranOut(m, now)) return <p className="text-sm">{t.expired}</p>;
  const until = Date.parse(m.assigned.at) + ANSWER_MINUTES * 60_000;
  return (
    <div className="flex flex-col gap-1">
      <Countdown left={until - now} total={ANSWER_MINUTES * 60_000} />
      <p className={muted}>{t.timer}</p>
      {m.goesOn !== undefined && <p className="mt-1 text-sm">{t.goesOnAssigned}</p>}
      {Date.parse(m.lastSeen) > Date.parse(m.assigned.at) ? (
        <p className="mt-1 text-sm">{t.askedInVain(time(m.lastSeen))}</p>
      ) : (
        m.goesOn === undefined &&
        silent(m, now) && <p className="mt-1 text-sm">{t.silent(time(m.lastSeen))}</p>
      )}
    </div>
  );
}

/** Which machine a server became and when, for looking it up; and the way back to the start. */
export function MachineFacts({
  machine: m,
  hostname,
  member,
  busy,
  act,
}: {
  machine: InstallMachine;
  hostname: string;
  member: boolean;
  busy: boolean;
  act: Act;
}) {
  const t = useT().service.deploy.auto;
  const dates = useDateLocale();
  const time = (at: string) =>
    new Date(at).toLocaleString(dates, { dateStyle: 'medium', timeStyle: 'short' });
  return (
    <div className="flex flex-col gap-2">
      <Identity machine={m} />
      {m.reported && (
        <p className={muted}>
          {t.reported(time(m.reported.at), m.reported.bootDisks.join(', '))}{' '}
          {m.firstBootAt && t.firstBoot(time(m.firstBootAt))}
        </p>
      )}
      <div>
        <ReleaseButton machine={m} hostname={hostname} member={member} busy={busy} act={act} />
      </div>
    </div>
  );
}

/** Takes the assignment back, or starts over with an installed one. */
export function ReleaseButton({
  machine: m,
  hostname,
  member = false,
  busy = false,
  act,
}: {
  machine: InstallMachine;
  hostname: string;
  /** In the cluster: installed again it cannot simply join once more. */
  member?: boolean;
  /** A script runs on it. */
  busy?: boolean;
  act: Act;
}) {
  const t = useT().service.deploy.auto;
  return (
    <Button
      disabled={busy}
      variant={m.reported ? 'secondary' : 'ghost'}
      onClick={() => {
        const ask = m.reported
          ? member
            ? t.againMember
            : t.againConfirm
          : m.answeredAt
            ? t.tooLateConfirm
            : null;
        if (ask && !window.confirm(ask(hostname, m.serial || nameOf(m)))) return;
        void act(() => releaseMachine(m.id));
      }}
    >
      {m.reported ? t.installAgain : t.release}
    </Button>
  );
}

/** Something goes on whose end is not known: it moves, so it is clear that nothing hangs. */
function Running({ label, text }: { label: string; text?: string }) {
  return (
    <div className="flex flex-col gap-1.5">
      <p className="flex items-center gap-2 text-sm font-medium">
        <LoaderCircle
          aria-hidden
          className="h-4 w-4 shrink-0 animate-spin text-accent-600 motion-reduce:animate-none dark:text-accent-400"
        />
        {label}
      </p>
      <div
        aria-hidden
        className="h-1.5 max-w-md overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700"
      >
        <div className="h-full w-1/3 animate-[running-bar_1.8s_ease-in-out_infinite] rounded-full bg-orange-600 motion-reduce:w-full motion-reduce:animate-none motion-reduce:opacity-50 dark:bg-orange-500" />
      </div>
      {text && <p className={muted}>{text}</p>}
    </div>
  );
}

function AssignForm({
  machine: m,
  machines,
  servers,
  hostname,
  missing,
  act,
}: {
  machine: InstallMachine;
  machines: InstallMachine[];
  hostname: (index: number) => string;
  /** Those no machine is assigned to, the ones without Proxmox VE first. */
  servers: Deployment['servers'];
  missing: ReadonlyMap<number, InstallState>;
  act: Act;
}) {
  const t = useT().service.deploy.auto;
  const config = useProject((s) => s.config);
  const mirror = config.storage.bootDisk === 'zfs-mirror';
  const plan = useNetworkPlan();
  const locale = useLocale();
  const disksText = useDisksText();
  // null = not touched: then it follows the machines that are assigned while this one waits.
  const [picked, setServer] = useState<string | null>(null);
  const [pickedMac, setMac] = useState<string | null>(null);
  const [pickedDisks, setDisks] = useState<BootDisks | null>(null);
  const [ticked, setTicked] = useState<string[] | null>(null);
  const reads = useProject((s) => s.servers);
  // The next one the guide names; which machine it is, only the person knows.
  const next = servers.find((s) => missing.get(s.index) === 'next');
  /** Read for the design before: it is known which one it is. */
  const known = placeOf(reads, m, config.cluster.nodeCount);
  const isKnown = known !== null && servers.some((s) => s.index === known);
  const server = picked ?? (isKnown ? String(known) : next ? String(next.index) : '');
  /** As the last machine of the same make was assigned; everything can be changed. */
  const before = likeBefore(m, machines);
  // Taken meanwhile by another machine: the choice must not stay on it.
  const chosen = servers.some((s) => String(s.index) === server) ? server : '';
  // The design has the names of its ports, when it was read for it.
  const wanted = isKnown && chosen === String(known) ? managementNic(config, plan, known) : null;
  /** The cards that had a link when the ISO read them. */
  const cabled = new Set(
    (known === null ? [] : (reads[String(known)]?.nics ?? []))
      .filter((n) => n.speedMbps !== null && n.speedMbps > 0)
      .map((n) => n.mac.toLowerCase()),
  );
  const planMac = m.nics.find((n) => n.name !== '' && n.name === wanted)?.mac;
  // The installer does not say which card has a cable: only one card is a sure choice.
  const mac = pickedMac ?? planMac ?? before?.mac ?? (m.nics.length === 1 ? m.nics[0]!.mac : '');
  const { property, pattern } = pickedDisks ??
    before?.disks ?? { property: 'list' as const, pattern: '' };
  /** Its real disks, when the ISO read it: then they are ticked, not described. */
  const own = m.disks ?? [];
  /** A server that is being replaced: what of its old disks must not be erased. */
  const project = useProject((s) => s);
  const host = servers.find((s) => String(s.index) === chosen)?.hostname;
  const keep = useMemo(
    () => (host ? keptDisks(pickProjectData(project), host, locale) : []),
    [project, host, locale],
  );
  const kept = (d: { serial?: string | undefined }) => keep.find((k) => k.serial !== '' && k.serial === d.serial); // prettier-ignore
  // By the serial number: the same disk can have another name after the next start.
  const wantedDisks = ticked ?? bootDisksOf(own.filter((d) => !kept(d)), config.storage.bootDisk).map(keyOf); // prettier-ignore
  const boot = own.filter((d) => !kept(d) && wantedDisks.includes(keyOf(d)));
  const disks = own.length > 0 ? withSerials(boot, own) : { property, pattern: pattern.trim() };
  /** As the question before it erases them says it. */
  const inWords = boot.map((d) => {
    const about = [disksText([diskOf(d)]), d.model, d.serial].filter(Boolean).join(', ');
    return `${d.name} (${about})`;
  });
  const regionOk = regionProblems(config.install).length === 0;
  const ready = regionOk && chosen !== '' && mac !== '' && bootDisksOk(disks, mirror) && (own.length === 0 || boot.length === (mirror ? 2 : 1)); // prettier-ignore
  const qemu = isQemu(m);
  const examples = diskExamples(property, qemu, mirror);
  const hintOf = qemu ? t.disksHintVm : t.disksHint;
  /** Which hole at the back it is; the plan and the installer call it differently. */
  const planned = chosen ? managementInWords(config, plan, Number(chosen), locale) : null;
  return (
    <form
      className="flex flex-wrap items-start gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        const host = servers.find((s) => String(s.index) === chosen)?.hostname ?? '';
        if (
          !window.confirm(
            t.assignConfirm(host, inWords.join(' + ') || disks.pattern, m.serial || nameOf(m)),
          )
        )
          return;
        void act(async () => {
          // The answer is made from the copy the service keeps: send what changed here first.
          await serviceProjects()?.pass();
          await assignMachine(
            m.id,
            Number(chosen),
            mac,
            disks,
            serializeProject(pickProjectData(projectStore.getState())),
          );
        });
      }}
    >
      <Field label={t.server}>
        {(id) => (
          <select
            id={id}
            className={`${inputClass} w-44!`}
            value={chosen}
            onChange={(e) => setServer(e.target.value)}
          >
            <option value="">{t.choose}</option>
            {servers.map((s) => (
              <option key={s.index} value={s.index}>
                {s.hostname} ({s.address}){missing.has(s.index) ? '' : ` · ${t.hasIt}`}
              </option>
            ))}
          </select>
        )}
      </Field>
      <Field
        label={t.port}
        {...(planned ? { hint: t.portPlanned(planned) } : {})}
        className="max-w-72"
      >
        {(id, hint) => (
          <select
            id={id}
            aria-describedby={hint}
            className={`${inputClass} w-64! font-mono`}
            value={mac}
            onChange={(e) => setMac(e.target.value)}
          >
            <option value="">{t.choosePort}</option>
            {m.nics.map((n) => (
              <option key={n.mac} value={n.mac}>
                {[n.name, n.mac, cabled.has(n.mac.toLowerCase()) && t.cabled]
                  .filter(Boolean)
                  .join(' · ')}
              </option>
            ))}
          </select>
        )}
      </Field>
      {mac !== '' && cabled.size > 0 && !cabled.has(mac.toLowerCase()) && (
        <p className="basis-full text-sm font-medium text-amber-800 dark:text-amber-300">
          {t.notCabled}
        </p>
      )}
      {keep.length > 0 && (own.length === 0 || own.some(kept)) && (
        <p role="alert" className="basis-full text-sm font-medium text-red-700 dark:text-red-400">
          {t.disksKept(keep.map((d) => `${d.label} (${d.why ?? ''})`).join('; '))}
        </p>
      )}
      {own.length > 0 ? (
        <DiskList
          disks={own}
          bundled={m.bundled ?? []}
          boot={boot}
          mirror={mirror}
          why={(d) => kept(d)?.why ?? null}
          onBoot={setTicked}
        />
      ) : (
        <Field
          label={t.disks}
          hint={`${t.disksPlanned(bootDisksInWords(config, locale), chosen ? dataDisksInWords(config, Number(chosen), locale) : '')} ${hintOf[property]}${mirror ? ` ${t.disksMirror}` : ''} ${t.disksErased}`}
          className="min-w-72 flex-1"
        >
          {(id, hint) => (
            <div className="flex flex-col gap-2">
              <div className="flex gap-2">
                <select
                  aria-label={`${t.disks}: ${t.byName} / ${t.byModel} / ${t.bySerial}`}
                  className={`${inputClass} w-40! shrink-0`}
                  value={property}
                  onChange={(e) => {
                    setDisks({ property: e.target.value as BootDisks['property'], pattern: '' });
                  }}
                >
                  <option value="list">{t.byName}</option>
                  <option value="ID_MODEL">{t.byModel}</option>
                  <option value="ID_SERIAL">{t.bySerial}</option>
                </select>
                <input
                  id={id}
                  aria-describedby={hint}
                  placeholder={examples[0]}
                  className={`${inputClass} min-w-0 flex-1 font-mono`}
                  value={pattern}
                  onChange={(e) => setDisks({ property, pattern: e.target.value })}
                />
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="text-slate-600 dark:text-slate-400">{t.examples}</span>
                {examples.map((x) => (
                  <button
                    key={x}
                    type="button"
                    className="rounded border border-slate-300 px-1.5 py-0.5 font-mono hover:bg-slate-100 dark:border-slate-600 dark:hover:bg-slate-800"
                    onClick={() => setDisks({ property, pattern: x })}
                  >
                    {x}
                  </button>
                ))}
              </div>
            </div>
          )}
        </Field>
      )}
      {!regionOk && <p className="basis-full text-sm text-red-700 dark:text-red-400">{t.region}</p>}
      {own.length === 0 && (
        <div className="basis-full">
          <Fold title={t.disksHow.title}>
            <StepText text={t.disksHow.text} className="text-sm" />
          </Fold>
        </div>
      )}
      <div className="flex basis-full flex-col items-start gap-3">
        {isKnown && chosen === String(known) ? (
          <p className="text-sm">{t.asRead(hostname(known))}</p>
        ) : (
          before &&
          own.length === 0 && <p className="text-sm">{t.asBefore(hostname(before.server))}</p>
        )}
        <Button type="submit" variant="primary" disabled={!ready}>
          {t.assign}
        </Button>
      </div>
    </form>
  );
}

type Disks = NonNullable<InstallMachine['disks']>;
const keyOf = (d: Disks[number]) => d.serial || d.name;

/** By their names, and by their serial numbers where each has its own: names can change. */
function withSerials(chosen: Disks, all: Disks): BootDisks & { serials?: string[] } {
  const sure = chosen.every((d) => d.serial && all.filter((x) => x.serial === d.serial).length === 1); // prettier-ignore
  return {
    ...{ property: 'list', pattern: chosen.map((d) => d.name).join(' ') },
    ...(sure && chosen.length > 0 && { serials: chosen.map((d) => d.serial) }),
  };
}

/** The disks that are in the machine; those for the system are ticked. */
function DiskList({
  disks,
  bundled,
  boot,
  mirror,
  why,
  onBoot,
}: {
  disks: Disks;
  bundled: string[];
  boot: Disks;
  /** Two of them; else one. */
  mirror: boolean;
  /** What is on one that must not be erased; null = it may be. */
  why: (disk: Disks[number]) => string | null;
  onBoot: (keys: string[]) => void;
}) {
  const t = useT().service.deploy.auto;
  const disksText = useDisksText();
  const group = useId();
  const change = (disk: Disks[number], on: boolean) => {
    const others = mirror ? boot.filter((d) => d !== disk) : [];
    onBoot([...others, ...(on ? [disk] : [])].map(keyOf));
  };
  return (
    <fieldset className="min-w-72 flex-1 basis-96">
      <legend className="mb-1 text-sm font-medium">{t.disks}</legend>
      <ul className="divide-y divide-slate-200 rounded-sm border border-slate-300 bg-white dark:divide-slate-800 dark:border-slate-700 dark:bg-slate-950">
        {disks.map((d) => (
          <li key={d.name}>
            <label className="flex cursor-pointer items-baseline gap-2.5 px-3 py-1.5 text-sm">
              <input
                type={mirror ? 'checkbox' : 'radio'}
                name={group}
                checked={boot.includes(d)}
                disabled={why(d) !== null}
                onChange={(e) => change(d, e.target.checked)}
              />
              <span className="w-20 shrink-0 font-mono text-[13px]">{d.name}</span>
              <span className="w-28 shrink-0">{disksText([diskOf(d)])}</span>
              <span className={`${muted} min-w-0 wrap-anywhere`}>
                {[d.model, d.serial].filter(Boolean).join(' · ')}
                {why(d) !== null && (
                  <span className="font-medium text-red-700 dark:text-red-400">
                    {' '}
                    {t.diskKept(why(d)!)}
                  </span>
                )}
                {bundled.includes(d.name) && (
                  <span className="font-medium text-amber-800 dark:text-amber-300">
                    {' '}
                    {t.disksBundled}
                  </span>
                )}
              </span>
            </label>
          </li>
        ))}
      </ul>
      <p className={`mt-1 ${muted}`}>
        {boot.length === (mirror ? 2 : 1) ? '' : `${mirror ? t.disksTwo : t.disksOne} `}
        {t.disksErased}
      </p>
    </fieldset>
  );
}
