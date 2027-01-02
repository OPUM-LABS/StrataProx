// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { CircleCheck, KeyRound, LoaderCircle, Play } from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';
import { serverAddress } from '../../engine/roundScript.ts';
import { useExpert } from '../../lib/expert.ts';
import { useDateLocale, useLocale, useT } from '../../i18n/index.ts';
import { runningState } from '../../lib/operation.ts';
import { canDeploy, hasService, isAdmin } from '../../lib/service.ts';
import {
  runRoundStep,
  scanGuestServer,
  ServiceFailure,
  stopRoundWaiting,
} from '../../lib/serviceApi.ts';
import type { GuestScan, RoundJob, RoundKind, RoundStep } from '../../lib/serviceTypes.ts';
import { serializeProject } from '../../model/projectFile.ts';
import { useLibraryIndex } from '../../store/projectLibrary.ts';
import { pickProjectData, projectStore, useProject } from '../../store/projectStore.ts';
import { passwordFor, useRootPassword } from '../../store/rootPassword.ts';
import { Banner } from '../ui/Banner.tsx';
import { Button } from '../ui/Button.tsx';
import { Commands } from '../ui/Commands.tsx';
import { Field, inputClass } from '../ui/Field.tsx';
import { useRunning } from './roundJob.ts';

/**
 * One step on a server: StrataProx runs it at the press of a button, and the commands are there
 * for whoever wants to run them. Where it may not change servers, there are only the commands.
 */
export function RunStep({
  kind,
  step,
  node,
  host,
  guest,
  guests,
  primary = false,
  confirm,
  label,
  byHand,
  opens = false,
  onStart,
  children,
}: {
  kind: RoundKind;
  step: RoundStep;
  node: number;
  host: string;
  guest?: number;
  /** The VMs it is about, when somebody chose them. */
  guests?: readonly number[];
  /** It is the one thing to do now. */
  primary?: boolean;
  /** Asked before it begins, when something can be lost. */
  confirm?: string | undefined;
  /** Instead of what the step is called. */
  label?: string | undefined;
  /** What leads to the commands. */
  byHand?: string;
  /** They are what to look at now. */
  opens?: boolean;
  /** It has begun. */
  onStart?: () => void;
  /** The commands of this step. */
  children: ReactNode;
}) {
  const expert = useExpert();
  const T = useT();
  const t = T.guided.run;
  const c = T.guests.create;
  const locale = useLocale();
  const dates = useDateLocale();
  const names = useProject((s) => s.guests);
  const guestName = (id: number) => {
    const name = names.find((g) => g.id === id)?.name;
    return name ? `${name} (${id})` : String(id);
  };
  const jobs = useRunning();
  const { activeId } = useLibraryIndex();
  const { kept, keep, forget } = useRootPassword();
  const config = useProject((s) => s.config);
  const servers = useProject((s) => s.servers);
  const change = useProject((s) => s.change);
  const asRuns = useProject((s) => s.asRuns);
  const known = useMemo(
    () => serverAddress(runningState({ config, servers, change, asRuns }).config, servers, node),
    [config, servers, change, asRuns, node],
  );
  const [asks, setAsks] = useState(false);
  const [typed, setTyped] = useState('');
  const [forAll, setForAll] = useState(true);
  const [other, setOther] = useState<string | null>(null);
  /** A fingerprint somebody has to compare first, and the password for it. */
  const [scan, setScan] = useState<{ found: GuestScan; password: string } | null>(null);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!jobs) return children;

  const { job, refresh } = jobs;
  const mine = job?.kind === kind && job.step === step && job.server === node && (guest === undefined || !['list', 'save'].includes(step) && kind !== 'guest' || job.guest === guest) ? job : null; // prettier-ignore
  const running = job !== null && job.result === null;
  const address = (other ?? known).trim();
  const start = async (hostKey: string, password: string) => {
    await runRoundStep({
      project: serializeProject(pickProjectData(projectStore.getState())),
      ...{ kind, step, server: node, address, hostKey, password, locale },
      ...(guest === undefined ? {} : { guest }),
      ...(guests ? { guests } : {}),
    });
    onStart?.();
    setScan(null);
    setAsks(false);
    setTyped('');
    await refresh();
  };
  const go = async (password: string) => {
    setWorking(true);
    setError(null);
    try {
      const found = await scanGuestServer(address);
      // Compared once is enough, as long as it stays the same.
      if (found.known) await start(found.hostKey, password);
      else setScan({ found, password });
    } catch (e) {
      setError(T.service.failures[e instanceof ServiceFailure ? e.code : 'offline']);
    } finally {
      setWorking(false);
    }
  };
  const trust = async () => {
    if (!scan) return;
    setWorking(true);
    setError(null);
    try {
      await start(scan.found.hostKey, scan.password);
    } catch (e) {
      setError(T.service.failures[e instanceof ServiceFailure ? e.code : 'offline']);
    } finally {
      setWorking(false);
    }
  };
  const ready = passwordFor(kept, activeId, host);
  // A wrong one is not tried a second time.
  const denied = mine?.result === 'password';
  const press = () => {
    if (confirm && !window.confirm(confirm)) return;
    if (ready !== null && !denied && address !== '') void go(ready);
    else setAsks(true);
  };
  /** What is going on, of a whole server what it is at. */
  const saying = (j: RoundJob): string => {
    const at = j.at ?? step;
    if (j.phase === 'wait') return t.waits(host);
    if (j.phase === 'settle') return t.settles(j.restart === false ? '' : host);
    if (j.phase === 'read') {
      if (step === 'lists') return t.readsLists;
      if (at === 'back' || at === 'noout-off') return t.readsEnd;
      if (['save', 'cover', 'empty'].includes(at)) return t.readsDone;
      return j.restart === false ? t.readsNow : t.reads;
    }
    return at === 'check' ? t.checks(host) : t.doing[at](host);
  };
  const failed = mine && mine.result !== null && mine.result !== 'ok' ? mine.result : null;
  const open = asks || (denied && !running);

  return (
    <div className="flex flex-col gap-3" data-run={step}>
      {!open && !scan && !(mine && running) && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <Button
            variant={primary && mine?.result !== 'ok' ? 'primary' : 'secondary'}
            icon={<Play className="h-4 w-4" aria-hidden />}
            busy={working}
            disabled={working || running}
            onClick={press}
          >
            {label ?? t.do[step](host)}
          </Button>
          {ready !== null && primary && mine?.result !== 'ok' && (
            <Button
              variant="ghost"
              className="text-xs!"
              icon={<KeyRound className="h-3.5 w-3.5" aria-hidden />}
              onClick={forget}
            >
              {t.forget}
            </Button>
          )}
          {running && !mine && (
            <p className="text-xs text-slate-600 dark:text-slate-400">
              {t.busy(
                job.host,
                [
                  t.doing[job.at && job.at !== 'check' ? job.at : job.step](job.host),
                  job.guest && guestName(job.guest),
                ]
                  .filter(Boolean)
                  .join(' '),
                new Date(job.startedAt).toLocaleTimeString(dates, { timeStyle: 'short' }),
              )}
            </p>
          )}
        </div>
      )}
      {open && !scan && (
        <form
          className="flex flex-col gap-3 bg-white dark:bg-slate-900 rounded-md border border-slate-200 p-3 dark:border-slate-800"
          onSubmit={(e) => {
            e.preventDefault();
            keep({ project: activeId, host: forAll ? null : host, password: typed });
            void go(typed);
          }}
        >
          {servers[String(node)]?.setup?.sshPasswords === false && (
            <Banner tone="warning" title={c.keysOnly} />
          )}
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={t.password(host)} hint={t.passwordHint}>
              {(id, describedBy) => (
                <input
                  id={id}
                  type="password"
                  autoComplete="off"
                  autoFocus
                  aria-describedby={describedBy}
                  value={typed}
                  onChange={(e) => setTyped(e.target.value)}
                  className={inputClass}
                />
              )}
            </Field>
            <Field label={t.address}>
              {(id) => (
                <input
                  id={id}
                  value={other ?? known}
                  spellCheck={false}
                  autoComplete="off"
                  onChange={(e) => setOther(e.target.value)}
                  className={`${inputClass} font-mono`}
                />
              )}
            </Field>
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={forAll}
              onChange={(e) => setForAll(e.target.checked)}
              className="h-4 w-4 accent-accent-500"
            />
            {t.all}
          </label>
          <span className="flex flex-wrap gap-2">
            <Button
              type="submit"
              variant="primary"
              busy={working}
              disabled={working || running || typed === '' || address === ''}
            >
              {t.signIn}
            </Button>
            {asks && (
              <Button
                onClick={() => {
                  setAsks(false);
                  setTyped('');
                }}
              >
                {c.cancel}
              </Button>
            )}
          </span>
        </form>
      )}
      {scan && (
        <div className="flex flex-col gap-2 bg-white dark:bg-slate-900 rounded-md border border-slate-200 p-3 dark:border-slate-800">
          {scan.found.changed ? (
            <Banner tone="error" title={c.changedKey}>
              {c.changedText}
            </Banner>
          ) : (
            <p className="text-sm font-medium">{t.newKey}</p>
          )}
          <p className="text-sm">{T.service.deploy.servers.fingerprint.text}</p>
          <p className="font-mono text-sm break-all">{scan.found.fingerprint}</p>
          <p className="text-sm">{c.compare}</p>
          <Commands text="ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub" />
          <span className="flex flex-wrap gap-2">
            <Button
              variant="primary"
              busy={working}
              disabled={working}
              onClick={() => void trust()}
            >
              {c.trust}
            </Button>
            <Button onClick={() => setScan(null)}>{c.cancel}</Button>
          </span>
        </div>
      )}
      {error && (
        <p role="alert" className="text-sm text-red-700 dark:text-red-400">
          {error}
        </p>
      )}
      {mine && (
        <div className="flex flex-col gap-2">
          <div role="status" className="text-sm font-medium">
            {running ? (
              <span className="flex items-start gap-2">
                <LoaderCircle
                  className="mt-0.5 h-4 w-4 shrink-0 animate-spin motion-reduce:animate-none"
                  aria-hidden
                />
                <span>
                  {mine.step === 'save' && mine.guest ? `${guestName(mine.guest)}: ` : ''}
                  {saying(mine)} <span className="font-normal">{t.goOn}</span>
                </span>
              </span>
            ) : failed ? (
              <span className="text-red-700 dark:text-red-400">
                {failed === 'unwell' && (mine.waits?.length ?? 0) > 0
                  ? t.stillWrong
                  : t.result[failed]}
              </span>
            ) : (
              <span className="flex items-center gap-2">
                <CircleCheck
                  className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400"
                  aria-hidden
                />
                {step === 'update' && mine.nothing ? t.nothingNew : t.ok[step]}
              </span>
            )}
          </div>
          {/* What it waits for, and at the end what was in its way. */}
          {(mine.waits?.length ?? 0) > 0 && (mine.phase === 'settle' || failed === 'unwell') && (
            <ul className="list-disc pl-11 text-sm">
              {mine.waits!.map((w) => (
                <li key={w}>{w}</li>
              ))}
            </ul>
          )}
          {running && mine.phase === 'settle' && (
            <Button
              className="ml-6 w-fit"
              onClick={() => void stopRoundWaiting().then(refresh, () => undefined)}
            >
              {t.stopWaiting}
            </Button>
          )}
          {mine.output && (
            <details open={(failed !== null && !denied) || step === 'ask' || undefined}>
              <summary className="cursor-pointer text-xs text-slate-600 dark:text-slate-400">
                {t.output}
              </summary>
              <pre
                tabIndex={0}
                className="mt-1 max-h-80 overflow-auto rounded-md bg-slate-100 px-3 py-2 font-mono text-xs whitespace-pre-wrap dark:bg-slate-800/60"
              >
                {mine.output.trimEnd()}
              </pre>
            </details>
          )}
        </div>
      )}
      <details className="text-sm" open={expert || opens || undefined}>
        <summary className="cursor-pointer text-slate-600 dark:text-slate-400">
          {byHand ?? t.byHand}
        </summary>
        <div className="mt-2 flex flex-col gap-3">{children}</div>
      </details>
    </div>
  );
}

/** Where StrataProx could do it, but may not: said once on the page. */
export function MayRun() {
  const t = useT().guided.run;
  if (canDeploy || !hasService || !isAdmin) return null;
  return <p className="text-sm text-slate-600 dark:text-slate-400">{t.allow}</p>;
}
