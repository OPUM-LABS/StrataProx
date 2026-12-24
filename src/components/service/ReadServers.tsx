import { Download, Plug, RefreshCw } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { READER_FILENAME, readerScript } from '../../engine/readerScript.ts';
import { useDateLocale, useT } from '../../i18n/index.ts';
import {
  addServer,
  connectServer,
  disconnectServer,
  newestRead,
  reconnectServer,
  removeServer,
  ServiceFailure,
  serviceState,
  startRead,
} from '../../lib/serviceApi.ts';
import { startedRead, takeRead, takesReads } from '../../lib/pendingReads.ts';
import { followsNone } from '../../lib/connectedServers.ts';
import type { ServiceServer, ServiceState } from '../../lib/serviceTypes.ts';
import { isAdmin } from '../../lib/service.ts';
import { knownActivity } from '../../store/activity.ts';
import { projectLibrary } from '../../store/projectLibrary.ts';
import { projectStore, useProject } from '../../store/projectStore.ts';
import { Button } from '../ui/Button.tsx';
import { SubPanel } from '../ui/SubPanel.tsx';
import type { CollectorText } from '../wizard/CollectorInput.tsx';
import { ByHand } from './ByHand.tsx';
import { PasswordForm } from './PasswordForm.tsx';
import { ServerLogin } from './ServerLogin.tsx';
import { useConnectedServers } from './useConnectedServers.ts';

const POLL_MS = 2000;
const muted = 'text-xs text-slate-600 dark:text-slate-400';

/**
 * Servers the self-hosted service reads over SSH (PLAN.md v2.0 item 3): “Read now” takes the
 * place of running the collector, copying its file and loading it. Shown are those of the open
 * project; the connections of other projects are folded away, to take one over or to remove it.
 */
export function ReadServers({
  onLoad,
  peers = [],
}: {
  onLoad: (items: CollectorText[]) => void;
  peers?: string[];
}) {
  const { reading: t, failures: errors } = useT().service;
  const [state, setState] = useState<ServiceState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [connecting, setConnecting] = useState(false);
  const load = useRef(onLoad);
  useEffect(() => {
    load.current = onLoad;
  });

  const attempt = useCallback(
    async (run: () => Promise<void>) => {
      try {
        await run();
        setError(null);
      } catch (e) {
        setError(errors[e instanceof ServiceFailure ? e.code : 'offline']);
      }
    },
    [errors],
  );
  const use = useCallback(async (s: ServiceServer) => {
    load.current([{ source: s.address, text: await newestRead(s.id) }]);
    // From now on the service puts its nightly reads into this project.
    const project = projectStore.getState();
    if (s.last?.backup) {
      // Connected before anybody knew what it is.
      if (project.follows === s.id) project.setFollows(null);
      project.setFollowsBackup(s.id);
    } else project.setFollows(s.id);
  }, []);
  const refresh = useCallback(
    () =>
      attempt(async () => {
        const next = await serviceState();
        setState(next);
        for (const s of next.servers) {
          if (s.reading || !takeRead(s.id, projectLibrary().getIndex().activeId)) continue;
          if (!s.error) await use(s);
        }
      }),
    [attempt, use],
  );

  useEffect(() => {
    void Promise.resolve().then(refresh);
  }, [refresh]);
  // What was started here before the page was left is taken in here again.
  useEffect(() => takesReads(), []);
  const { own, others } = useConnectedServers(state?.servers);
  // One server of the cluster first; then the backup server, if nothing is read of it yet.
  const wantsBackup =
    useProject((s) => s.config.backup.solution.includes('pbs') && !s.followsBackup) &&
    own.some((s) => s.last && !s.last.backup);
  const busy = state?.servers.some((s) => s.reading) ?? false;
  useEffect(() => {
    if (!busy) return;
    const timer = window.setInterval(() => void refresh(), POLL_MS);
    return () => window.clearInterval(timer);
  }, [busy, refresh]);

  const readNow = (id: string) =>
    attempt(async () => {
      startedRead(id, projectLibrary().getIndex().activeId, knownActivity());
      await startRead(id, peers);
      await refresh();
    });

  const forget = (s: ServiceServer) =>
    attempt(async () => {
      await removeServer(s.id);
      await refresh();
    });
  const remove = (s: ServiceServer) => {
    if (window.confirm(t.removeConfirm(s.address))) void forget(s);
  };

  return (
    <SubPanel
      title={t.title}
      meta={
        isAdmin && (
          <Button
            variant={state && own.length === 0 && !connecting ? 'primary' : 'secondary'}
            icon={<Plug className="h-4 w-4" />}
            onClick={() => setConnecting(!connecting)}
          >
            {connecting ? t.cancel : t.connect}
          </Button>
        )
      }
    >
      {state && own.length === 0 && !connecting && <p className="px-4 py-3 text-sm">{t.none}</p>}
      {own.map((s) => (
        <ServerRow
          key={s.id}
          server={s}
          publicKey={state!.key}
          onRead={() => void readNow(s.id)}
          onUse={() => void attempt(() => use(s))}
          onRemove={() => void forget(s)}
          onRemoved={() => void refresh()}
        />
      ))}
      {state && wantsBackup && !connecting && (
        <p className={`px-4 py-3 ${muted}`}>{t.backupHint}</p>
      )}
      {connecting && state && (
        <Connect
          publicKey={state.key}
          onDone={(id) => {
            setConnecting(false);
            // Connected here, so it is one of this project, whatever its address says.
            const project = projectStore.getState();
            if (followsNone(project.follows, state.servers)) project.setFollows(id);
            void readNow(id);
          }}
        />
      )}
      {error && (
        <p role="alert" className="px-4 py-3 text-sm text-red-700 dark:text-red-400">
          {error}
        </p>
      )}
      {others.length > 0 && (
        <OtherServers
          servers={others}
          onTake={(s) => {
            if (!window.confirm(t.takeConfirm(s.address, s.last?.name ?? ''))) return;
            if (s.last) void attempt(() => use(s));
            else projectStore.getState().setFollows(s.id);
          }}
          onRemove={remove}
        />
      )}
    </SubPanel>
  );
}

/** Connected for other projects: folded, and without what is wrong with them. */
function OtherServers({
  servers,
  onTake,
  onRemove,
}: {
  servers: ServiceServer[];
  onTake: (s: ServiceServer) => void;
  onRemove: (s: ServiceServer) => void;
}) {
  const t = useT().service.reading;
  const dates = useDateLocale();
  // Which project each one belongs to; read only once somebody opens the list.
  const [open, setOpen] = useState(false);
  const users = useMemo(() => {
    if (!open) return [];
    const library = projectLibrary();
    return library.getIndex().projects.map((p) => ({
      name: p.name,
      follows: library.read(p.id)?.follows,
    }));
  }, [open]);
  return (
    <details className="px-4 py-3 text-sm" onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary className="cursor-pointer font-medium">{t.others(servers.length)}</summary>
      <p className="mt-2 text-slate-600 dark:text-slate-400">{t.othersText}</p>
      <ul className="mt-2 flex flex-col divide-y divide-slate-200 dark:divide-slate-800">
        {servers.map((s) => {
          const by = users.filter((u) => u.follows === s.id).map((u) => u.name);
          return (
            <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <div className="min-w-0">
                <p className="font-mono text-sm font-medium break-all">{s.address}</p>
                <p className={muted}>
                  {s.last
                    ? t.last(new Date(s.last.at).toLocaleString(dates), s.last.name, s.last.servers)
                    : t.never}
                </p>
                <p className={muted}>{by.length > 0 ? t.usedBy(by.join(', ')) : t.unused}</p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button onClick={() => onTake(s)}>{t.take}</Button>
                {/* One that is in use is removed in its own project. */}
                {by.length === 0 && (
                  <Button variant="danger" onClick={() => onRemove(s)}>
                    {t.remove}
                  </Button>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </details>
  );
}

function ServerRow({
  server: s,
  publicKey,
  onRead,
  onUse,
  onRemove,
  onRemoved,
}: {
  server: ServiceServer;
  publicKey: string;
  onRead: () => void;
  onUse: () => void;
  /** Only here: the key stays on the server. */
  onRemove: () => void;
  onRemoved: () => void;
}) {
  const t = useT().service.reading;
  const [removing, setRemoving] = useState(false);
  // What the block puts right: the key, or the collector it starts.
  const broken = s.outdated || s.error?.kind === 'denied' || s.error?.kind === 'failed';
  const dates = useDateLocale();
  const time = (at: string) => new Date(at).toLocaleString(dates);
  return (
    <div className="flex flex-col gap-2 px-4 py-3">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="min-w-0">
          <p className="font-mono text-sm font-medium break-all">{s.address}</p>
          <p className={muted}>
            {s.last
              ? s.last.backup
                ? t.lastBackup(time(s.last.at), s.last.name)
                : t.last(time(s.last.at), s.last.name, s.last.servers)
              : t.never}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="primary"
            disabled={s.reading || s.outdated}
            aria-describedby={s.outdated ? `${s.id}-outdated` : undefined}
            title={s.outdated ? (isAdmin ? t.outdatedNow : t.outdatedAsk) : undefined}
            icon={<RefreshCw className={`h-4 w-4 ${s.reading ? 'animate-spin' : ''}`} />}
            onClick={onRead}
          >
            <span aria-live="polite">{s.reading ? t.running : s.last ? t.again : t.now}</span>
          </Button>
          {s.last && !s.reading && (
            <Button icon={<Download className="h-4 w-4" />} onClick={onUse}>
              {t.use}
            </Button>
          )}
          {isAdmin && !removing && (
            <Button variant="danger" onClick={() => setRemoving(true)}>
              {t.remove}
            </Button>
          )}
        </div>
      </div>
      {s.error && !s.reading && (
        <p role="alert" className="text-sm break-words text-red-700 dark:text-red-400">
          {t.failedAt(time(s.error.at))} {t.kinds[s.error.kind]}
          {s.error.detail && <span className="block font-mono text-xs">{s.error.detail}</span>}
        </p>
      )}
      {s.last && s.last.failed > 0 && (
        <p className="text-sm text-amber-800 dark:text-amber-300">{t.someFailed(s.last.failed)}</p>
      )}
      {s.outdated && (
        <p id={`${s.id}-outdated`} className="text-sm text-amber-800 dark:text-amber-300">
          {t.outdated} {isAdmin ? t.outdatedNow : t.outdatedAsk}
        </p>
      )}
      {isAdmin && !s.reading && broken && (
        <div className="flex flex-col gap-3 rounded-md border border-slate-200 p-3 dark:border-slate-800">
          <PasswordForm
            action={t.repair}
            onSubmit={async (password) => {
              const made = await reconnectServer(s.id, password);
              if ('output' in made) return made.output;
              onRead();
              return null;
            }}
          >
            <p className="text-sm">{t.repairText}</p>
          </PasswordForm>
          <ReaderByHand publicKey={publicKey}>
            {/* Only a read tells which collector is there now. */}
            {s.outdated && (
              <div>
                <Button onClick={onRead}>{t.ranItAgain}</Button>
              </div>
            )}
          </ReaderByHand>
          {s.error?.kind === 'denied' && <p className={muted}>{t.deniedWhy}</p>}
        </div>
      )}
      {removing && (
        <div className="rounded-md border border-slate-200 p-3 dark:border-slate-800">
          <PasswordForm
            action={t.removeBoth}
            onSubmit={async (password) => {
              const r = await disconnectServer(s.id, password);
              if ('output' in r) return r.output;
              onRemoved();
              return null;
            }}
            more={
              <>
                <Button onClick={onRemove}>{t.removeOnly}</Button>
                <Button variant="ghost" onClick={() => setRemoving(false)}>
                  {t.cancel}
                </Button>
              </>
            }
          >
            <p className="text-sm">{t.removeText(s.address)}</p>
          </PasswordForm>
        </div>
      )}
    </div>
  );
}

/** Connects a server: with its root password, or with the block for whoever runs it there. */
function Connect({
  publicKey,
  onDone,
}: {
  publicKey: string;
  /** With the ID of the connection. */
  onDone: (id: string) => void;
}) {
  const { reading: t, failures: errors } = useT().service;
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="flex flex-col gap-3 px-4 py-3.5">
      <p className="text-sm text-slate-600 dark:text-slate-400">{t.connectText}</p>
      <ServerLogin
        label={t.address}
        hint={t.addressHint}
        action={t.connectGo}
        onSubmit={async ({ address, hostKey }, password) => {
          const made = await connectServer(address, hostKey, password);
          if ('output' in made) return made.output;
          onDone(made.id);
          return null;
        }}
        otherwise={({ address, hostKey }) => (
          <ReaderByHand publicKey={publicKey}>
            <div>
              <Button
                onClick={() => {
                  setError(null);
                  addServer(address, hostKey).then(onDone, (e: unknown) =>
                    setError(errors[e instanceof ServiceFailure ? e.code : 'offline']),
                  );
                }}
              >
                {t.ranIt}
              </Button>
            </div>
            {error && (
              <p role="alert" className="text-sm text-red-700 dark:text-red-400">
                {error}
              </p>
            )}
          </ReaderByHand>
        )}
      />
    </div>
  );
}

/** The block of the collector, where root may not sign in with a password. */
function ReaderByHand({ publicKey, children }: { publicKey: string; children?: ReactNode }) {
  const t = useT().service.reading;
  return (
    <ByHand
      title={t.byHand}
      text={t.byHandText}
      name={t.script}
      code={readerScript(publicKey)}
      filename={READER_FILENAME}
    >
      {children}
    </ByHand>
  );
}
