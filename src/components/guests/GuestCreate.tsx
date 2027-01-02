// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { usePlannedNetworks } from './usePlannedNetworks.ts';
import { toHash } from '../../lib/hashNav.ts';
import { LoaderCircle } from 'lucide-react';
import { useMemo, useState } from 'react';
import { createMissing, createServers } from '../../engine/guestCreate.ts';
import { guestCommands } from '../../engine/guestGuide.ts';
import { useNetworkPlan } from '../../engine/useNetworkPlan.ts';
import { useLocale, useT } from '../../i18n/index.ts';
import { runGuest, scanGuestServer, ServiceFailure } from '../../lib/serviceApi.ts';
import type { GuestScan } from '../../lib/serviceTypes.ts';
import type { Guest } from '../../model/guests.ts';
import { serializeProject } from '../../model/projectFile.ts';
import { pickProjectData, projectStore, useProject } from '../../store/projectStore.ts';
import { ScriptSummary } from '../service/ScriptSummary.tsx';
import { Banner } from '../ui/Banner.tsx';
import { Button } from '../ui/Button.tsx';
import { Commands } from '../ui/Commands.tsx';
import { Field, inputClass } from '../ui/Field.tsx';
import { PanelRow } from '../ui/SubPanel.tsx';
import type { GuestCreating } from './useGuestJob.ts';

/**
 * Creates the guest from the app: sign in, look at the preview, agree. The password stays in
 * this component from the check until the guest is created, and nowhere else.
 */
export function GuestCreate({ guest, creating }: { guest: Guest; creating: GuestCreating }) {
  const t = useT();
  const c = t.guests.create;
  const f = t.service.deploy.servers.fingerprint;
  const locale = useLocale();
  const config = useProject((s) => s.config);
  const servers = useProject((s) => s.servers);
  const plan = useNetworkPlan();
  const planned = usePlannedNetworks();
  const waits = [guest.network, ...guest.nets.map((n) => n.network)].some((n) => planned.has(n));
  const missing = createMissing(guest, config, servers, locale);
  const choices = useMemo(
    () => createServers(guest, config, plan, servers),
    [guest, config, plan, servers],
  );
  const [index, setIndex] = useState<number | null>(null);
  const [typed, setTyped] = useState<string | null>(null);
  const [password, setPassword] = useState('');
  const [scan, setScan] = useState<GuestScan | null>(null);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** What the preview was made of. */
  const [shown, setShown] = useState<{ of: string; hostKey: string } | null>(null);

  const server = choices.find((s) => s.index === index) ?? choices[0]!;
  const address = typed ?? server.address;
  const now = JSON.stringify([guest, config, server.index, address.trim()]);
  const { job, refresh, clear } = creating;
  const mine = job?.guest === guest.id ? job : null;
  const running = job !== null && job.result === null;

  if (job && running && !mine) return <Banner tone="info" title={c.other(job.name)} />;
  // Before anybody types a password: the server could not do it.
  if (waits && !(mine && running))
    return (
      <Banner tone="warning" title={t.guests.builder.fields.networkFirst}>
        <p>
          {t.guests.builder.fields.networkFirstText}{' '}
          <a
            href={toHash({ view: 'change' })}
            className="font-medium underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-accent-500"
          >
            {t.guests.builder.fields.networkFirstGo}
          </a>
        </p>
      </Banner>
    );
  if (missing.length > 0 && !(mine && running))
    return (
      <Banner tone="warning" title={c.missing}>
        <ul className="list-disc space-y-1 pl-5">
          {missing.map((m) => (
            <li key={m}>{m}</li>
          ))}
        </ul>
      </Banner>
    );

  const attempt = async (work: () => Promise<void>) => {
    setWorking(true);
    setError(null);
    try {
      await work();
    } catch (e) {
      const code = e instanceof ServiceFailure ? e.code : 'offline';
      setError(code === 'dryFirst' ? c.changed : t.service.failures[code]);
    } finally {
      setWorking(false);
    }
  };
  const start = async (hostKey: string, apply: boolean) => {
    await runGuest({
      project: serializeProject(pickProjectData(projectStore.getState())),
      guest: guest.id,
      server: server.index,
      address: address.trim(),
      hostKey,
      password,
      locale,
      apply,
    });
    setScan(null);
    if (apply) {
      setPassword('');
      setShown(null);
    } else setShown({ of: now, hostKey });
    await refresh();
  };
  const cancel = () => {
    setPassword('');
    setScan(null);
    setShown(null);
    setError(null);
    clear();
  };
  const ready = mine?.phase === 'preview' && mine.result === 'ok' && password !== '' && shown;
  const fresh = ready && ready.of === now;
  const facts = servers[String(server.index)];

  return (
    <div className="flex flex-col gap-4">
      {!(mine && running) && !fresh && (
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            void attempt(async () => {
              const found = await scanGuestServer(address.trim());
              // Compared once is enough, as long as it stays the same.
              if (found.known) await start(found.hostKey, false);
              else setScan(found);
            });
          }}
        >
          <PanelRow bare cols={2}>
            <Field label={c.server}>
              {(id) => (
                <select
                  id={id}
                  value={server.index}
                  onChange={(e) => {
                    setIndex(Number(e.target.value));
                    setTyped(null);
                    setScan(null);
                  }}
                  className={inputClass}
                >
                  {choices.map((s) => (
                    <option key={s.index} value={s.index}>
                      {s.hostname}
                      {s.lacks && ` (${c.lacks[s.lacks]})`}
                    </option>
                  ))}
                </select>
              )}
            </Field>
            <Field label={c.address}>
              {(id) => (
                <input
                  id={id}
                  value={address}
                  spellCheck={false}
                  autoComplete="off"
                  onChange={(e) => {
                    setTyped(e.target.value);
                    setScan(null);
                  }}
                  className={`${inputClass} font-mono`}
                />
              )}
            </Field>
            <Field label={c.password} hint={c.passwordHint}>
              {(id, describedBy) => (
                <input
                  id={id}
                  type="password"
                  autoComplete="off"
                  aria-describedby={describedBy}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className={inputClass}
                />
              )}
            </Field>
          </PanelRow>
          {facts?.setup?.sshPasswords === false && <Banner tone="warning" title={c.keysOnly} />}
          {ready && !fresh && <p className="text-sm">{c.changed}</p>}
          {scan ? (
            <div className="flex flex-col gap-2 bg-white dark:bg-slate-900 rounded-md border border-slate-200 p-3 dark:border-slate-800">
              {scan.changed && (
                <Banner tone="error" title={c.changedKey}>
                  {c.changedText}
                </Banner>
              )}
              <p className="text-sm">{f.text}</p>
              <p className="font-mono text-sm break-all">{scan.fingerprint}</p>
              <p className="text-sm">{c.compare}</p>
              <Commands text="ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub" />
              <span className="flex flex-wrap gap-2">
                <Button
                  variant="primary"
                  busy={working}
                  disabled={working || password === ''}
                  onClick={() => void attempt(() => start(scan.hostKey, false))}
                >
                  {c.trust}
                </Button>
                <Button onClick={cancel}>{c.cancel}</Button>
              </span>
            </div>
          ) : (
            <span>
              <Button
                type="submit"
                variant="primary"
                busy={working}
                disabled={working || password === '' || address.trim() === ''}
              >
                {mine ? c.again : c.check}
              </Button>
            </span>
          )}
        </form>
      )}
      {error && (
        <p role="alert" className="text-sm text-red-700 dark:text-red-400">
          {error}
        </p>
      )}
      {mine && (running || !ready || fresh) && (
        <div className="flex flex-col gap-3 bg-white dark:bg-slate-900 rounded-md border border-slate-200 p-3 dark:border-slate-800">
          <div role="status" className="text-sm font-medium">
            {running ? (
              <span className="flex items-start gap-2">
                <LoaderCircle
                  className="mt-0.5 h-4 w-4 shrink-0 animate-spin motion-reduce:animate-none"
                  aria-hidden
                />
                {mine.phase === 'preview'
                  ? c.running.preview(mine.host)
                  : mine.phase === 'create'
                    ? c.running.create(mine.name, mine.host)
                    : c.running.read}
              </span>
            ) : mine.result === 'ok' || mine.result === null ? (
              // After a reload of the page the password is gone, so it is checked again.
              fresh && c.ready
            ) : (
              <span className="text-red-700 dark:text-red-400">{c.result[mine.result]}</span>
            )}
          </div>
          {mine.output && (
            <>
              <ScriptSummary text={mine.output} mono />
              <details>
                <summary className="cursor-pointer text-xs text-slate-600 dark:text-slate-400">
                  {c.output}
                </summary>
                <pre
                  tabIndex={0}
                  className="mt-1 max-h-80 overflow-auto rounded-md bg-slate-100 px-3 py-2 font-mono text-xs dark:bg-slate-800/60"
                >
                  {mine.output}
                </pre>
              </details>
            </>
          )}
          {!running && (
            <span className="flex flex-wrap gap-2">
              {fresh && (
                <Button
                  variant="primary"
                  busy={working}
                  disabled={working}
                  onClick={() => void attempt(() => start(fresh ? shown.hostKey : '', true))}
                >
                  {c.now(mine.host)}
                </Button>
              )}
              <Button onClick={cancel}>{c.cancel}</Button>
            </span>
          )}
        </div>
      )}
    </div>
  );
}

/** Says that the guest was just created, and what is left to do inside it. */
export function GuestCreated({ guest, creating }: { guest: Guest; creating: GuestCreating }) {
  const t = useT().guests;
  const locale = useLocale();
  const config = useProject((s) => s.config);
  const servers = useProject((s) => s.servers);
  const plan = useNetworkPlan();
  const { created, clear } = creating;
  if (created?.guest !== guest.id) return null;
  const { after } = guestCommands(guest, config, plan, servers, locale);
  return (
    <Banner tone="success" title={t.create.done(created.name, created.host)} onDismiss={clear}>
      {!created.read && <p>{t.create.unread}</p>}
      <p>{t.builder.afterTitle}:</p>
      <ol className="mt-1 list-decimal space-y-1 pl-5">
        {after.map((a) => (
          <li key={a}>{a}</li>
        ))}
      </ol>
    </Banner>
  );
}
