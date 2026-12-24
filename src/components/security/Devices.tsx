import { Plug, RefreshCw } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { deviceList } from '../../engine/deviceList.ts';
import { useDateLocale, useLocale, useT } from '../../i18n/index.ts';
import { canEdit, isAdmin } from '../../lib/service.ts';
import {
  disconnectServer,
  reconnectServer,
  removeServer,
  ServiceFailure,
  serviceState,
  startRead,
} from '../../lib/serviceApi.ts';
import type { ServiceServer, ServiceState } from '../../lib/serviceTypes.ts';
import { projectLibrary } from '../../store/projectLibrary.ts';
import { projectStore, useProject } from '../../store/projectStore.ts';
import { PasswordForm } from '../service/PasswordForm.tsx';
import { Button } from '../ui/Button.tsx';
import { FormSection } from '../ui/FormSection.tsx';
import { Account, ConnectDevice } from './ConnectDevice.tsx';

const POLL_MS = 2000;
const muted = 'text-xs text-slate-600 dark:text-slate-400';
const box = 'rounded-md border border-slate-200 p-3 dark:border-slate-800';

/** Linux machines beside the cluster, or VMs from the inside: connecting, reading, removing. */
export function Devices({
  guests,
  onRead,
}: {
  guests: ReadonlyMap<string, number>;
  onRead: () => void;
}) {
  // prettier-ignore
  const T = useT();
  const t = T.security.devices;
  const locale = useLocale();
  const config = useProject((s) => s.config);
  const devices = useProject((s) => s.devices) ?? [];
  const [state, setState] = useState<ServiceState | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** null = closed; a key of the design, or '' for another machine. */
  const [adding, setAdding] = useState<string | null>(null);
  const reading = useRef(new Set<string>());
  const done = useRef(onRead);
  useEffect(() => {
    done.current = onRead;
  });

  const attempt = useCallback(
    async (run: () => Promise<void>) => {
      try {
        await run();
        setError(null);
      } catch (e) {
        setError(T.service.failures[e instanceof ServiceFailure ? e.code : 'offline']);
      }
    },
    [T],
  );
  const refresh = useCallback(
    () =>
      attempt(async () => {
        const next = await serviceState();
        setState(next);
        for (const s of next.servers)
          if (!s.reading && reading.current.delete(s.id) && !s.error) done.current();
      }),
    [attempt],
  );
  useEffect(() => {
    void Promise.resolve().then(refresh);
  }, [refresh]);
  const machines = state?.servers.filter((s) => s.machine) ?? [];
  const busy = machines.some((s) => s.reading);
  useEffect(() => {
    if (!busy) return;
    const timer = window.setInterval(() => void refresh(), POLL_MS);
    return () => window.clearInterval(timer);
  }, [busy, refresh]);

  const set = (next: typeof devices) => projectStore.getState().setDevices(next);
  const read = (id: string) =>
    attempt(async () => {
      await startRead(id, []);
      reading.current.add(id);
      await refresh();
    });
  const add = (id: string, of: string) => {
    setAdding(null);
    set([...devices.filter((d) => d.connection !== id), { connection: id, ...(of ? { of } : {}) }]);
    void read(id);
  };
  const forget = (id: string) => {
    set(devices.filter((d) => d.connection !== id));
    void refresh();
    done.current();
  };

  const remove = (s: ServiceServer, then: () => void) => {
    if (!window.confirm(t.removeConfirm(s.last?.name || s.address))) return;
    void attempt(async () => {
      await removeServer(s.id);
      then();
    });
  };

  const labels = new Map(deviceList(config, locale).map((d) => [d.key, d.label]));
  // The one device of a design that always is a small Linux machine.
  const waiting = ['qdevice', 'witness'].filter(
    (k) => labels.has(k) && !devices.some((d) => d.of === k),
  );
  const mine = devices.map((d) => ({ ...d, server: machines.find((s) => s.id === d.connection) }));
  const others = machines.filter((s) => !devices.some((d) => d.connection === s.id));
  return (
    <FormSection
      id="security-devices"
      title={t.title}
      description={t.intro}
      aside={
        isAdmin && (
          <Button
            icon={<Plug className="h-4 w-4" aria-hidden />}
            onClick={() => setAdding(adding === null ? '' : null)}
          >
            {adding === null ? t.connect : t.cancel}
          </Button>
        )
      }
    >
      {adding !== null && state && (
        <ConnectDevice
          key={adding}
          publicKey={state.key}
          of={adding}
          address={adding === 'qdevice' ? config.cluster.qdeviceAddress : ''}
          onDone={add}
        />
      )}
      {error && (
        <p role="alert" className="text-sm text-red-700 dark:text-red-400">
          {error}
        </p>
      )}
      {state && mine.length + waiting.length === 0 && adding === null && (
        <p className="text-sm">{t.none}</p>
      )}
      <ul className="flex flex-col gap-3">
        {state &&
          mine.map(({ connection, of, server }) => (
            <li key={connection}>
              {server ? (
                <Device
                  server={server}
                  label={(of && labels.get(of)) ?? ''}
                  guest={guests.get(connection)}
                  onRead={() => void read(connection)}
                  onRemoved={() => forget(connection)}
                  onRemove={() => remove(server, () => forget(connection))}
                />
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                  <span>{t.gone}</span>
                  {canEdit && <Button onClick={() => forget(connection)}>{t.forget}</Button>}
                </div>
              )}
            </li>
          ))}
        {adding === null &&
          waiting.map((key) => (
            <li
              key={key}
              className="flex flex-wrap items-center justify-between gap-2 text-sm text-slate-600 dark:text-slate-400"
            >
              <span>{t.planned(labels.get(key)!)}</span>
              {isAdmin && <Button onClick={() => setAdding(key)}>{t.connectIt}</Button>}
            </li>
          ))}
      </ul>
      {isAdmin && others.length > 0 && (
        <Others
          servers={others}
          onTake={(id) => {
            set([...devices, { connection: id }]);
            done.current();
          }}
          onRemove={(s) => remove(s, () => void refresh())}
        />
      )}
    </FormSection>
  );
}

function Device({
  server: s,
  label,
  guest,
  onRead,
  onRemoved,
  onRemove,
}: {
  server: ServiceServer;
  /** What it is in the design. */
  label: string;
  /** The VM of the cluster it is. */
  guest: number | undefined;
  onRead: () => void;
  onRemoved: () => void;
  /** Only here: the key stays there. */
  onRemove: () => void;
}) {
  const T = useT();
  const t = T.security.devices;
  const r = T.service.reading;
  const dates = useDateLocale();
  const [removing, setRemoving] = useState(false);
  const [user, setUser] = useState(s.signIn ?? 'root');
  const time = (at: string) => new Date(at).toLocaleString(dates);
  const name = s.last?.name || s.address;
  const why = s.error && { ...r.kinds, failed: t.failed, data: t.data }[s.error.kind];
  const broken = s.outdated || s.error?.kind === 'denied' || s.error?.kind === 'failed';
  const form = { label: t.password, wrong: t.wrong };
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="min-w-0">
          <p className="text-sm font-medium break-words">
            {name}
            {label && <span className="font-normal"> ({label})</span>}
          </p>
          <p className={muted}>
            <span className="font-mono">{s.address}</span>
            {', '}
            {s.last ? t.last(time(s.last.at)) : t.never}
          </p>
          {guest !== undefined && <p className={muted}>{t.guest(guest)}</p>}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {canEdit && (
            <Button
              disabled={s.reading}
              icon={<RefreshCw className={`h-4 w-4 ${s.reading ? 'animate-spin motion-reduce:animate-none' : ''}`} aria-hidden />} // prettier-ignore
              onClick={onRead}
            >
              <span aria-live="polite">{s.reading ? r.running : s.last ? r.again : r.now}</span>
            </Button>
          )}
          {isAdmin && !removing && (
            <Button variant="danger" onClick={() => setRemoving(true)}>
              {r.remove}
            </Button>
          )}
        </div>
      </div>
      {s.error && !s.reading && (
        <p role="alert" className="text-sm break-words text-red-700 dark:text-red-400">
          {r.failedAt(time(s.error.at))} {why}
          {s.error.detail && <span className="block font-mono text-xs">{s.error.detail}</span>}
        </p>
      )}
      {s.outdated && <p className="text-sm text-amber-800 dark:text-amber-300">{t.outdated}</p>}
      {isAdmin && broken && !s.reading && !removing && (
        <div className={box}>
          <PasswordForm
            {...form}
            action={r.repair}
            onSubmit={async (password) => {
              const made = await reconnectServer(s.id, password, user);
              if ('output' in made) return made.output;
              onRead();
              return null;
            }}
          >
            <Account user={user} onChange={setUser} />
          </PasswordForm>
        </div>
      )}
      {removing && (
        <div className={box}>
          <PasswordForm
            {...form}
            action={t.removeBoth}
            onSubmit={async (password) => {
              const gone = await disconnectServer(s.id, password, user);
              if ('output' in gone) return gone.output;
              onRemoved();
              return null;
            }}
            more={
              <>
                <Button onClick={onRemove}>{r.removeOnly}</Button>
                <Button variant="ghost" onClick={() => setRemoving(false)}>
                  {t.cancel}
                </Button>
              </>
            }
          >
            <p className="text-sm">{t.removeText(name)}</p>
            <Account user={user} onChange={setUser} />
          </PasswordForm>
        </div>
      )}
    </div>
  );
}

/** Of other projects, or of none any more: folded, but never out of sight for good. */
function Others({
  servers,
  onTake,
  onRemove,
}: {
  servers: ServiceServer[];
  onTake: (id: string) => void;
  onRemove: (s: ServiceServer) => void;
}) {
  const T = useT();
  const t = T.security.devices;
  const r = T.service.reading;
  const [open, setOpen] = useState(false);
  const library = projectLibrary();
  const users = !open
    ? []
    : library.getIndex().projects.map((p) => ({ name: p.name, devices: library.read(p.id)?.devices ?? [] })); // prettier-ignore
  return (
    <details className="text-sm" onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary className="cursor-pointer font-medium">{t.others(servers.length)}</summary>
      <p className="mt-2 text-slate-600 dark:text-slate-400">{t.othersText}</p>
      <ul className="mt-2 flex flex-col gap-2">
        {servers.map((s) => {
          const by = users
            .filter((u) => u.devices.some((d) => d.connection === s.id))
            .map((u) => u.name);
          return (
            <li key={s.id} className="flex flex-wrap items-center justify-between gap-2">
              <span className="min-w-0 break-words">
                {s.last?.name || s.address} <span className={muted}>{s.address}</span>
                <span className={`block ${muted}`}>
                  {by.length > 0 ? r.usedBy(by.join(', ')) : r.unused}
                </span>
              </span>
              <span className="flex flex-wrap gap-2">
                <Button onClick={() => onTake(s.id)}>{r.take}</Button>
                {/* One that is in use is removed in its own project. */}
                {by.length === 0 && (
                  <Button variant="danger" onClick={() => onRemove(s)}>
                    {r.remove}
                  </Button>
                )}
              </span>
            </li>
          );
        })}
      </ul>
    </details>
  );
}
