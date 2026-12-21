import { useCallback, useEffect, useId, useState } from 'react';
import { useDateLocale, useT } from '../../i18n/index.ts';
import {
  assignMachine,
  autoInstall,
  releaseMachine,
  ServiceFailure,
  setInstallPassword,
} from '../../lib/serviceApi.ts';
import {
  ANSWER_MINUTES,
  type Deployment,
  type InstallMachine,
  type InstallState,
} from '../../lib/serviceTypes.ts';
import { serializeProject } from '../../model/projectFile.ts';
import { pickProjectData, projectStore } from '../../store/projectStore.ts';
import { serviceProjects } from '../../store/serviceProjects.ts';
import { Banner } from '../ui/Banner.tsx';
import { Button } from '../ui/Button.tsx';
import { Field, inputClass } from '../ui/Field.tsx';
import { FormSection } from '../ui/FormSection.tsx';
import { SubPanel } from '../ui/SubPanel.tsx';
import { IsoPanel } from './IsoPanel.tsx';

const POLL_MS = 5000;
const muted = 'text-xs text-slate-600 dark:text-slate-400';

/**
 * Installing by itself (PLAN.md v2.0 item 6): the root password, the one ISO built here,
 * and the machines that asked, to assign to planned servers.
 */
export function AutoInstallSection({ deployment }: { deployment: Deployment }) {
  const t = useT().service.deploy.auto;
  const failures = useT().service.failures;
  const [state, setState] = useState<InstallState | null>(null);
  /** When the state was fetched, to tell an assignment that ran out. */
  const [checked, setChecked] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const fail = useCallback(
    (e: unknown) => setError(failures[e instanceof ServiceFailure ? e.code : 'offline']),
    [failures],
  );
  const refresh = useCallback(
    () =>
      autoInstall().then((s) => {
        setState(s);
        setChecked(Date.now());
        setError(null);
      }, fail),
    [fail],
  );
  useEffect(() => {
    void refresh();
    const timer = window.setInterval(() => void refresh(), POLL_MS);
    return () => window.clearInterval(timer);
  }, [refresh]);
  const act = async (work: () => Promise<unknown>) => {
    try {
      await work();
      await refresh();
    } catch (e) {
      fail(e);
    }
  };

  // Servers another machine is becoming.
  const taken = new Set(
    (state?.machines ?? []).filter((m) => m.assigned && !m.reported).map((m) => m.assigned!.server),
  );

  return (
    <FormSection id="deploy-auto" title={t.title} description={t.text}>
      <p className="text-sm">{t.needs}</p>
      {error && <Banner tone="error" title={error} onDismiss={() => setError(null)} />}
      {state && (
        <>
          <Password set={state.password} act={act} />
          <IsoPanel />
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
                now={checked}
                act={act}
              />
            ))}
          </SubPanel>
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
      : until && until.getTime() < now
        ? t.expired
        : until
          ? t.waiting(until.toLocaleTimeString(dates, { timeStyle: 'short' }))
          : null;
  return (
    <div className="flex flex-col gap-3 px-4 py-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-sm font-medium">
            {a ? `${hostname(a.server)} · ` : ''}
            {[m.vendor, m.model].filter(Boolean).join(' ') || '–'}
          </p>
          <p className={`${muted} font-mono break-all`}>{m.serial || t.unknownSerial}</p>
          <p className={`${muted} font-mono`}>
            {m.nics.map((n) => `${n.mac} (${n.link ? t.link : t.noLink})`).join(' · ')}
          </p>
        </div>
        {!m.reported && (
          <Button variant="ghost" onClick={() => void act(() => releaseMachine(m.id))}>
            {a ? t.release : t.forget}
          </Button>
        )}
      </div>
      {status && (
        <p className="text-sm" role="status">
          {status}
        </p>
      )}
      {!a && <AssignForm machine={m} servers={servers} act={act} />}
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
  const linked = m.nics.filter((n) => n.link);
  const [server, setServer] = useState('');
  const [mac, setMac] = useState(linked.length === 1 ? linked[0]!.mac : '');
  const [property, setProperty] = useState<'ID_SERIAL' | 'ID_MODEL'>('ID_SERIAL');
  const [pattern, setPattern] = useState('');
  const ready = server !== '' && mac !== '' && /[^*]/.test(pattern);
  return (
    <form
      className="flex flex-wrap items-end gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        void act(async () => {
          // The answer is made from the copy the service keeps: send what changed here first.
          await serviceProjects()?.pass();
          await assignMachine(
            m.id,
            Number(server),
            mac,
            { property, pattern },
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
      <Field label={t.port}>
        {(id) => (
          <select
            id={id}
            className={`${inputClass} w-64! font-mono`}
            value={mac}
            onChange={(e) => setMac(e.target.value)}
          >
            <option value="">{t.choose}</option>
            {m.nics.map((n) => (
              <option key={n.mac} value={n.mac}>
                {n.mac} ({n.link ? t.link : t.noLink})
              </option>
            ))}
          </select>
        )}
      </Field>
      <Field label={t.disks} hint={t.disksHint} className="min-w-72 flex-1">
        {(id, hint) => (
          <div className="flex gap-2">
            <select
              aria-label={`${t.disks}: ${t.bySerial} / ${t.byModel}`}
              className={`${inputClass} w-36! shrink-0`}
              value={property}
              onChange={(e) => setProperty(e.target.value as 'ID_SERIAL' | 'ID_MODEL')}
            >
              <option value="ID_SERIAL">{t.bySerial}</option>
              <option value="ID_MODEL">{t.byModel}</option>
            </select>
            <input
              id={id}
              aria-describedby={hint}
              placeholder={t.pattern}
              pattern="[A-Za-z0-9_.:*\-]{1,128}"
              className={`${inputClass} min-w-0 flex-1 font-mono`}
              value={pattern}
              onChange={(e) => setPattern(e.target.value)}
            />
          </div>
        )}
      </Field>
      <Button type="submit" variant="primary" disabled={!ready}>
        {t.assign}
      </Button>
    </form>
  );
}
