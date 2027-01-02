// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useAwayHost } from './useAway.ts';
import { usesPbs } from '../../model/backupTargets.ts';
import { ScriptLine } from './ScriptLine.tsx';
import { Download, Plug, RefreshCw } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { READER_FILENAME, readerScript } from '../../engine/readerScript.ts';
import { useDateLocale, useLocale, useT } from '../../i18n/index.ts';
import {
  addServer,
  connectServer,
  disconnectServer,
  newestRead,
  reconnectServer,
  removeServer,
  ServiceFailure,
} from '../../lib/serviceApi.ts';
import type { Into } from '../../lib/pendingReads.ts';
import { goToPart } from '../../lib/places.ts';
import { followsNone } from '../../lib/connectedServers.ts';
import type { ServiceServer } from '../../lib/serviceTypes.ts';
import { isAdmin } from '../../lib/service.ts';
import { useMayEdit } from '../../store/useMayEdit.ts';
import { refreshConnections, useConnections } from '../../store/connections.ts';
import { projectLibrary } from '../../store/projectLibrary.ts';
import { projectStore, useProject } from '../../store/projectStore.ts';
import { takeIn } from '../../store/takeReads.ts';
import { isUnused, otherUsers, usersText } from '../../lib/connectionUsers.ts';
import { Button } from '../ui/Button.tsx';
import { FormSection } from '../ui/FormSection.tsx';
import { FormWindow } from '../ui/FormWindow.tsx';
import { ByHand } from './ByHand.tsx';
import { PasswordForm } from './PasswordForm.tsx';
import { ServerLogin } from './ServerLogin.tsx';
import { useConnectedServers } from './useConnectedServers.ts';
import { StopRead } from './StopRead.tsx';
import { startReads } from './useReading.ts';

const muted = 'text-xs text-slate-600 dark:text-slate-400';

/**
 * The servers of the open project StrataProx reads over SSH (PLAN.md v2.0 item 3), and its backup
 * server: connecting, reading, putting right, removing. The connections of other projects are
 * folded away, to take one over or to remove it.
 */
export function ReadServers({ into }: { into: Into }) {
  const canEdit = useMayEdit();
  const T = useT();
  const { reading: t, failures: errors, reads: w, history: h } = T.service;
  const locale = useLocale();
  const { state, error: unknown } = useConnections();
  const [error, setError] = useState<string | null>(null);
  const [connecting, setConnecting] = useState(false);
  const attempt = async (run: () => Promise<void>) => {
    try {
      await run();
      setError(null);
    } catch (e) {
      setError(errors[e instanceof ServiceFailure ? e.code : 'offline']);
    }
  };
  const use = async (s: ServiceServer) => {
    const text = await newestRead(s.id);
    takeIn(projectLibrary().getIndex().activeId, [{ source: s.address, text }], into, locale);
    // From now on the service puts its nightly reads into this project.
    const project = projectStore.getState();
    if (s.last?.backup) {
      // Connected before anybody knew what it is.
      if (project.follows === s.id) project.setFollows(null);
      project.setFollowsBackup(s.id);
    } else project.setFollows(s.id);
  };
  const { own, others } = useConnectedServers(state?.servers);
  const follows = useProject((s) => s.follows);
  const followsBackup = useProject((s) => s.followsBackup);
  // One server of the cluster first; then the backup server, if nothing is read of it yet.
  const wantsBackup =
    useProject((s) => s.config.backup.solution.includes('pbs') && !s.followsBackup) &&
    own.some((s) => s.last && !s.last.backup);
  const readNow = (id: string) => attempt(() => startReads([id], into));
  const forget = (s: ServiceServer) =>
    attempt(async () => {
      const others = otherUsers(s);
      const names = others.map((p) => p.name).join(', ');
      if (others.length > 0 && !window.confirm(t.alsoUsed(names))) return;
      await removeServer(
        s.id,
        others.map((p) => p.id),
      );
      await refreshConnections();
    });
  const remove = (s: ServiceServer) => {
    if (window.confirm(t.removeConfirm(s.address))) void forget(s);
  };
  const said = error ?? (unknown && errors[unknown]);

  return (
    <FormSection
      id="connected-servers"
      title={w.serversTitle}
      description={w.serversText}
      aside={
        isAdmin && (
          <Button
            variant={state && own.length === 0 ? 'primary' : 'secondary'}
            icon={<Plug className="h-4 w-4" aria-hidden />}
            onClick={() => setConnecting(true)}
          >
            {t.connect}
          </Button>
        )
      }
    >
      {connecting && state && (
        <FormWindow title={t.connect} onClose={() => setConnecting(false)}>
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
        </FormWindow>
      )}
      {state && own.length === 0 && <p className="text-sm">{t.none}</p>}
      {own.length > 0 && (
        <ul className="flex flex-col gap-4">
          {own.map((s) => (
            <li key={s.id}>
              <ServerRow
                server={s}
                publicKey={state!.key}
                onRead={() => void readNow(s.id)}
                onUse={
                  into === 'state' && [follows, followsBackup].includes(s.id)
                    ? undefined
                    : () => void attempt(() => use(s))
                }
                onRemove={() => void forget(s)}
                onRemoved={() => void refreshConnections()}
              />
            </li>
          ))}
        </ul>
      )}
      {state && wantsBackup && <p className={muted}>{t.backupHint}</p>}
      {/* Before there is a cluster, the page it leads to has nothing to show. */}
      {state && into === 'state' && own.length > 0 && (
        <p className={muted}>
          {w.nightly(state.schedule.at)}{' '}
          <button
            type="button"
            onClick={() => goToPart('history')}
            className="cursor-pointer font-medium underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-accent-500"
          >
            {h.title}
          </button>
        </p>
      )}
      {said && (
        <p role="alert" className="text-sm text-red-700 dark:text-red-400">
          {said}
        </p>
      )}
      {canEdit && others.length > 0 && (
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
    </FormSection>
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
  return (
    <details className="text-sm">
      <summary className="cursor-pointer font-medium">{t.others(servers.length)}</summary>
      <p className="mt-2 text-slate-600 dark:text-slate-400">{t.othersText}</p>
      <ul className="mt-2 flex flex-col divide-y divide-slate-200 dark:divide-slate-800">
        {servers.map((s) => {
          return (
            <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <div className="min-w-0">
                <p className="font-mono text-sm font-medium break-all">{s.address}</p>
                <p className={muted}>
                  {s.last
                    ? t.last(
                        new Date(s.last.at).toLocaleString(dates, {
                          dateStyle: 'medium',
                          timeStyle: 'short',
                        }),
                        s.last.name,
                        s.last.servers,
                      )
                    : t.never}
                </p>
                <p className={muted}>{usersText(s, t)}</p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button onClick={() => onTake(s)}>{t.take}</Button>
                {/* One that is in use is removed in its own project. */}
                {isAdmin && isUnused(s) && (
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
  /** Undefined: the project has it already. */
  onUse: (() => void) | undefined;
  /** Only here: the key stays on the server. */
  onRemove: () => void;
  onRemoved: () => void;
}) {
  const canEdit = useMayEdit();
  const t = useT().service.reading;
  const reads = useT().service.reads;
  const { stoppedAt } = reads;
  const away = useAwayHost(s, s.error ? s : undefined);
  const [removing, setRemoving] = useState(false);
  const others = otherUsers(s);
  // What the block puts right: the key, or the collector it starts.
  const broken = s.outdated || s.error?.kind === 'denied' || s.error?.kind === 'failed';
  const dates = useDateLocale();
  const time = (at: string) =>
    new Date(at).toLocaleString(dates, { dateStyle: 'medium', timeStyle: 'short' });
  /** Puts the script of this version there. */
  const renew = (
    <div className="flex flex-col gap-3 bg-white dark:bg-slate-900 rounded-md border border-slate-200 p-3 dark:border-slate-800">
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
        {(s.outdated || s.script === 'update') && (
          <div>
            <Button onClick={onRead}>{t.ranItAgain}</Button>
          </div>
        )}
      </ReaderByHand>
      {s.error?.kind === 'denied' && <p className={muted}>{t.deniedWhy}</p>}
    </div>
  );
  return (
    <div className="flex flex-col gap-2">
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
          {canEdit && (
            <Button
              disabled={s.reading || s.outdated}
              aria-describedby={s.outdated ? `${s.id}-outdated` : undefined}
              title={s.outdated ? (isAdmin ? t.outdatedNow : t.outdatedAsk) : undefined}
              icon={<RefreshCw className={`h-4 w-4 ${s.reading ? 'animate-spin' : ''}`} />}
              onClick={onRead}
            >
              <span aria-live="polite">{s.reading ? t.running : s.last ? t.again : t.now}</span>
            </Button>
          )}
          {canEdit && s.reading && <StopRead name={s.last?.name || s.address} server={s.id} />}
          {canEdit && onUse && s.last && !s.reading && (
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
      <ScriptLine server={s} />
      {s.script === 'update' && (
        <p className={muted}>
          {t.scriptState.updateText} {!isAdmin && t.scriptState.updateAsk}
        </p>
      )}
      {s.stopped && !s.reading && <p className={muted}>{stoppedAt(time(s.stopped))}</p>}
      {away !== '' && <p className={muted}>{reads.away(away)}</p>}
      {s.error && !s.reading && away === '' && (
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
      {isAdmin && !s.reading && broken && renew}
      {isAdmin && !s.reading && !broken && s.script === 'update' && (
        <details>
          <summary className="cursor-pointer text-sm font-medium">{t.scriptState.updateGo}</summary>
          <div className="mt-2">{renew}</div>
        </details>
      )}
      {removing && (
        <div className="bg-white dark:bg-slate-900 rounded-md border border-slate-200 p-3 dark:border-slate-800">
          <PasswordForm
            action={t.removeBoth}
            onSubmit={async (password) => {
              const r = await disconnectServer(
                s.id,
                password,
                '',
                others.map((p) => p.id),
              );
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
            {others.length > 0 && (
              <p className="text-sm font-medium text-amber-800 dark:text-amber-300">
                {t.alsoUsed(others.map((p) => p.name).join(', '))}
              </p>
            )}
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
  // The servers of the cluster tell of each other: what is missing then is the backup server.
  const start = useProject((s) => s.follows && !s.followsBackup && usesPbs(s.config) ? s.config.backup.pbsAddress : ''); // prettier-ignore
  return (
    <div className="flex flex-col gap-3 bg-white dark:bg-slate-900 rounded-md border border-slate-200 p-4 dark:border-slate-800">
      <p className="text-sm text-slate-600 dark:text-slate-400">{t.connectText}</p>
      <ServerLogin
        start={start}
        label={t.address}
        hint={start ? t.startIsBackup : t.addressHint}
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
