import {
  bootDisksInWords,
  dataDisksInWords,
  managementInWords,
} from '../../engine/installSheet.ts';
import { useNetworkPlan } from '../../engine/useNetworkPlan.ts';
import { IsoDownload } from './IsoDownload.tsx';
import { LoaderCircle } from 'lucide-react';
import { useId, useState } from 'react';
import { useDateLocale, useT, useLocale } from '../../i18n/index.ts';
import { assignMachine, releaseMachine, setInstallPassword } from '../../lib/serviceApi.ts';
import { ANSWER_MINUTES, type Deployment, type InstallMachine } from '../../lib/serviceTypes.ts';
import { serializeProject } from '../../model/projectFile.ts';
import { bootDisksOk, type BootDisks } from '../../engine/answerFile.ts';
import { regionProblems } from '../../engine/installRegions.ts';
import type { Guide, InstallPart, InstallPath } from '../../lib/deployGuide.ts';
import { ranOut, silent } from '../../lib/deployGuide.ts';
import { diskExamples, isQemu } from '../../lib/diskExamples.ts';
import { pickProjectData, projectStore, useProject } from '../../store/projectStore.ts';
import { serviceProjects } from '../../store/serviceProjects.ts';
import { Banner } from '../ui/Banner.tsx';
import { Button } from '../ui/Button.tsx';
import { Fold } from '../ui/Fold.tsx';
import { StepText } from '../ui/StepText.tsx';
import { Field, inputClass } from '../ui/Field.tsx';
import { FormSection } from '../ui/FormSection.tsx';
import { Segmented } from '../ui/Segmented.tsx';
import { SubPanel } from '../ui/SubPanel.tsx';
import { GuidePart, Track } from '../ui/GuidePart.tsx';
import { InlineCode } from '../ui/InlineCode.tsx';
import type { Install } from './useInstallState.ts';
import { DhcpPanel } from './DhcpPanel.tsx';
import { IsoPanel } from './IsoPanel.tsx';

const muted = 'text-xs text-slate-600 dark:text-slate-400';

/**
 * Getting Proxmox VE onto the servers: from the one ISO built here (PLAN.md v2.0 item 6), part
 * by part, or it is there already.
 */
export function AutoInstallSection({
  deployment,
  guide,
  title,
  path,
  onPath,
  install,
  ownDhcp,
  onOwnDhcp,
  onDhcp,
  onIso,
}: {
  deployment: Deployment;
  guide: Guide;
  title: string;
  path: InstallPath | null;
  onPath: (path: InstallPath) => void;
  install: Install;
  /** The install network has a DHCP server of its own. */
  ownDhcp: boolean;
  onOwnDhcp: (own: boolean) => void;
  onDhcp: (running: boolean) => void;
  onIso: (built: boolean) => void;
}) {
  const t = useT().service.deploy.auto;
  const g = useT().service.deploy.guide;
  const stick = useT().engine.checklist['install.service'];
  /** StrataProx's address on the DHCP card: the one the installer reaches. */
  const [installAddress, setInstallAddress] = useState<string | null>(null);
  const { state, error, act } = install;
  const { parts } = guide;
  const done = guide.steps.find((s) => s.id === 'install')?.state === 'done';
  // Machines that asked can always be looked after, whatever else is open.
  const locked = (part: InstallPart) =>
    part !== 'password' && parts[part] === 'later' && !state?.machines.length
      ? g.partLocked[part]
      : undefined;
  const part = (id: InstallPart, n: number) => ({
    id,
    label: String.fromCharCode(96 + n),
    title: g.parts[id],
    state: parts[id],
    locked: locked(id),
  });

  // Servers another machine is becoming.
  const taken = new Set(
    (state?.machines ?? []).filter((m) => m.assigned && !m.reported).map((m) => m.assigned!.server),
  );

  return (
    <FormSection id="deploy-auto" title={title} startsFolded={done}>
      <Segmented<InstallPath | ''>
        label={g.path.label}
        variant="cards"
        value={path ?? ''}
        options={[
          { value: 'iso', label: g.path.iso, description: g.path.isoText },
          { value: 'have', label: g.path.have, description: g.path.haveText },
        ]}
        onChange={(v) => v && onPath(v)}
      />
      {error && <Banner tone="error" title={error} onDismiss={install.dismiss} />}
      {path === 'iso' && state && (
        <>
          <details className="text-sm">
            <summary className="cursor-pointer font-medium">{g.how}</summary>
            <p className="mt-2">{t.text}</p>
            <p className="mt-2">{t.needs}</p>
          </details>
          <GuidePart {...part('password', 1)}>
            <Password set={state.password} act={act} />
          </GuidePart>
          <GuidePart {...part('network', 2)}>
            <label className="flex cursor-pointer items-start gap-2 text-sm">
              <input
                type="checkbox"
                className="mt-1"
                checked={ownDhcp}
                onChange={(e) => onOwnDhcp(e.target.checked)}
              />
              {g.ownDhcp}
            </label>
            {/* Mounted also then: one that runs must be seen, and could be stopped. */}
            <div hidden={ownDhcp}>
              <DhcpPanel onAddress={setInstallAddress} onRunning={onDhcp} />
            </div>
          </GuidePart>
          <GuidePart {...part('iso', 3)}>
            <IsoPanel installAddress={installAddress} onBuilt={onIso} />
          </GuidePart>
          <GuidePart {...part('machines', 4)}>
            <IsoDownload key={parts.iso} />
            <ol className="flex list-decimal flex-col gap-1 pl-5 text-sm">
              {g.machineSteps.map((x) => (
                <li key={x}>{x}</li>
              ))}
            </ol>
            <details className="text-sm">
              <summary className="cursor-pointer font-medium">{stick.mediaTitle}</summary>
              <p className="mt-2">
                <InlineCode text={stick.media} />
              </p>
            </details>
            <SubPanel title={t.machines}>
              {state.machines.length === 0 && <p className="px-4 py-3 text-sm">{t.none}</p>}
              {state.machines.map((m) => (
                <Machine
                  key={m.id}
                  machine={m}
                  servers={deployment.servers.filter(
                    (s) => !taken.has(s.index) || m.assigned?.server === s.index,
                  )}
                  hostname={(i) => deployment.servers.find((s) => s.index === i)?.hostname ?? ''}
                  now={install.checked}
                  act={act}
                />
              ))}
            </SubPanel>
          </GuidePart>
        </>
      )}
    </FormSection>
  );
}

function Password({
  set,
  act,
}: {
  set: boolean;
  act: (work: () => Promise<unknown>) => Promise<void>;
}) {
  const t = useT().service.deploy.auto;
  const [open, setOpen] = useState(!set);
  const [one, setOne] = useState('');
  const [two, setTwo] = useState('');
  const base = useId();
  if (set && !open)
    return (
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <span>{t.passwordSet}</span>
        <Button variant="ghost" onClick={() => setOpen(true)}>
          {t.changePassword}
        </Button>
      </div>
    );
  const mismatch = two !== '' && one !== two;
  const field = (
    id: string,
    label: string,
    value: string,
    set: (v: string) => void,
    invalid = false,
  ) => (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      <input
        id={id}
        type="password"
        autoComplete="new-password"
        aria-describedby={`${base}-hint`}
        aria-invalid={invalid}
        value={value}
        onChange={(e) => set(e.target.value)}
        className={`${inputClass} w-64!`}
      />
    </div>
  );
  return (
    <form
      className="flex flex-col gap-1"
      onSubmit={(e) => {
        e.preventDefault();
        if (one !== two) return;
        void act(async () => {
          await setInstallPassword(one);
          setOne('');
          setTwo('');
          setOpen(false);
        });
      }}
    >
      <div className="flex flex-wrap items-end gap-3">
        {field(`${base}-one`, t.password, one, setOne)}
        {field(`${base}-two`, t.repeat, two, setTwo, mismatch)}
        <Button type="submit" variant="primary" disabled={one.length < 8 || one !== two}>
          {t.setPassword}
        </Button>
      </div>
      <p
        id={`${base}-hint`}
        className={mismatch ? 'text-xs text-red-700 dark:text-red-400' : muted}
      >
        {mismatch ? t.mismatch : t.passwordHint}
      </p>
    </form>
  );
}

function Machine({
  machine: m,
  servers,
  hostname,
  now,
  act,
}: {
  machine: InstallMachine;
  servers: Deployment['servers'];
  hostname: (index: number) => string;
  now: number;
  act: (work: () => Promise<unknown>) => Promise<void>;
}) {
  const t = useT().service.deploy.auto;
  const dates = useDateLocale();
  const time = (at: string) => new Date(at).toLocaleString(dates);
  const minutesSince = (at: string) => Math.max(0, Math.floor((now - Date.parse(at)) / 60_000));
  const a = m.assigned;
  const until = a && new Date(Date.parse(a.at) + ANSWER_MINUTES * 60_000);
  const status = m.reported
    ? [
        t.reported(time(m.reported.at), m.reported.bootDisks.join(', ')),
        m.firstBootAt ? t.firstBoot(time(m.firstBootAt)) : '',
      ]
        .filter(Boolean)
        .join(' ')
    : m.answeredAt
      ? t.answered(time(m.answeredAt))
      : ranOut(m, now)
        ? t.expired
        : until
          ? t.waiting(until.toLocaleTimeString(dates, { timeStyle: 'short' }))
          : null;
  const at = [true, !!a, !!m.answeredAt, !!m.reported, !!m.firstBootAt];
  const turn = at.indexOf(false);
  const track = t.track.map((label, i) => ({
    label,
    state: at[i] ? ('done' as const) : i === turn ? ('now' as const) : ('later' as const),
  }));
  return (
    <div className="flex flex-col gap-3 px-4 py-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-sm font-medium">
            {a ? `${hostname(a.server)} · ` : ''}
            {[m.vendor, m.model].filter(Boolean).join(' ') || '–'}
          </p>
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
        <Button
          variant="ghost"
          onClick={() => {
            if (m.reported && !window.confirm(t.againConfirm(hostname(a?.server ?? 0)))) return;
            void act(() => releaseMachine(m.id));
          }}
        >
          {m.reported ? t.installAgain : a ? t.release : t.forget}
        </Button>
      </div>
      <Track steps={track} />
      {status && (
        <p className="text-sm" role="status">
          {status}
        </p>
      )}
      {m.answeredAt && !m.reported && (
        <Running
          label={t.installing(minutesSince(m.answeredAt))}
          text={minutesSince(m.answeredAt) < 20 ? t.installingText : t.installingLong}
        />
      )}
      {m.reported && !m.firstBootAt && (
        <>
          <Running label={t.starting(hostname(a?.server ?? 0))} />
          <Banner tone="info" title={t.startTitle}>
            <InlineCode text={t.startText} />
          </Banner>
        </>
      )}
      {until && !m.answeredAt && until.getTime() > now && (
        <div className="flex flex-col gap-1">
          <Countdown left={until.getTime() - now} total={ANSWER_MINUTES * 60_000} />
          <p className={muted}>{t.timer}</p>
          {Date.parse(m.lastSeen) > Date.parse(a!.at) ? (
            <p className="mt-1 text-sm">{t.askedInVain(time(m.lastSeen))}</p>
          ) : (
            silent(m, now) && <p className="mt-1 text-sm">{t.silent(time(m.lastSeen))}</p>
          )}
        </div>
      )}
      {!a && <p className="text-sm">{silent(m, now) ? t.silent(time(m.lastSeen)) : t.asksAgain}</p>}
      {!a && <AssignForm machine={m} servers={servers} act={act} />}
    </div>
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

/** How much of the assignment's time is left: the machine must ask before it runs out. */
function Countdown({ left, total }: { left: number; total: number }) {
  const t = useT().service.deploy.auto;
  const minutes = Math.ceil(left / 60_000);
  const share = Math.max(0, Math.min(1, left / total));
  return (
    <div className="flex max-w-md items-center gap-3">
      <div
        role="progressbar"
        aria-label={t.left(minutes)}
        aria-valuemin={0}
        aria-valuemax={Math.round(total / 60_000)}
        aria-valuenow={minutes}
        className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700"
      >
        <div
          className={`h-full rounded-full ${share < 0.15 ? 'bg-amber-500' : 'bg-orange-600 dark:bg-orange-500'}`}
          style={{ width: `${share * 100}%` }}
        />
      </div>
      <span className="shrink-0 text-xs text-slate-600 tabular-nums dark:text-slate-400">
        {t.left(minutes)}
      </span>
    </div>
  );
}

function AssignForm({
  machine: m,
  servers,
  act,
}: {
  machine: InstallMachine;
  servers: Deployment['servers'];
  act: (work: () => Promise<unknown>) => Promise<void>;
}) {
  const t = useT().service.deploy.auto;
  const config = useProject((s) => s.config);
  const mirror = config.storage.bootDisk === 'zfs-mirror';
  const plan = useNetworkPlan();
  const locale = useLocale();
  const [server, setServer] = useState('');
  // The installer does not say which card has a cable: only one card is a sure choice.
  const [mac, setMac] = useState(m.nics.length === 1 ? m.nics[0]!.mac : '');
  const [property, setProperty] = useState<BootDisks['property']>('list');
  const [pattern, setPattern] = useState('');
  const disks = { property, pattern: pattern.trim() };
  const regionOk = regionProblems(config.install).length === 0;
  const ready = regionOk && server !== '' && mac !== '' && bootDisksOk(disks, mirror);
  const qemu = isQemu(m);
  const examples = diskExamples(property, qemu, mirror);
  const hintOf = qemu ? t.disksHintVm : t.disksHint;
  /** Which hole at the back it is; the plan and the installer call it differently. */
  const planned = server ? managementInWords(config, plan, Number(server), locale) : null;
  return (
    <form
      className="flex flex-wrap items-start gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        const host = servers.find((s) => String(s.index) === server)?.hostname ?? '';
        if (!window.confirm(t.assignConfirm(host, disks.pattern))) return;
        void act(async () => {
          // The answer is made from the copy the service keeps: send what changed here first.
          await serviceProjects()?.pass();
          await assignMachine(
            m.id,
            Number(server),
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
            value={server}
            onChange={(e) => setServer(e.target.value)}
          >
            <option value="">{t.choose}</option>
            {servers.map((s) => (
              <option key={s.index} value={s.index}>
                {s.hostname} ({s.address})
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
                {n.name ? `${n.name} · ${n.mac}` : n.mac}
              </option>
            ))}
          </select>
        )}
      </Field>
      <Field
        label={t.disks}
        hint={`${t.disksPlanned(bootDisksInWords(config, locale), server ? dataDisksInWords(config, Number(server), locale) : '')} ${hintOf[property]}${mirror ? ` ${t.disksMirror}` : ''} ${t.disksErased}`}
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
                  setProperty(e.target.value as BootDisks['property']);
                  setPattern('');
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
                onChange={(e) => setPattern(e.target.value)}
              />
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="text-slate-600 dark:text-slate-400">{t.examples}</span>
              {examples.map((x) => (
                <button
                  key={x}
                  type="button"
                  className="rounded border border-slate-300 px-1.5 py-0.5 font-mono hover:bg-slate-100 dark:border-slate-600 dark:hover:bg-slate-800"
                  onClick={() => setPattern(x)}
                >
                  {x}
                </button>
              ))}
            </div>
          </div>
        )}
      </Field>
      {!regionOk && <p className="basis-full text-sm text-red-700 dark:text-red-400">{t.region}</p>}
      <div className="basis-full">
        <Fold title={t.disksHow.title}>
          <StepText text={t.disksHow.text} className="text-sm" />
        </Fold>
      </div>
      <Button type="submit" variant="primary" disabled={!ready}>
        {t.assign}
      </Button>
    </form>
  );
}
