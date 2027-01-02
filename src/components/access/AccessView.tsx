// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { ArrowDown, LogOut, TriangleAlert } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { useDateLocale, useT } from '../../i18n/index.ts';
import { accessState, endSessions, noLogin } from '../../lib/accessApi.ts';
import { goToSection } from '../../lib/sections.ts';
import { openPage } from '../../lib/hashNav.ts';
import { toHash } from '../../lib/routes.ts';
import { hasService, isAdmin } from '../../lib/service.ts';
import { FIRST_USER, type AccessState } from '../../lib/serviceTypes.ts';
import { failedLately, MANY_FAILED, phoneLost } from '../../lib/signIns.ts';
import { Banner } from '../ui/Banner.tsx';
import { Button } from '../ui/Button.tsx';
import { FormSection } from '../ui/FormSection.tsx';
import { AuthenticatorSection } from './AuthenticatorSection.tsx';
import { ChannelsPanel } from '../operation/ChannelsPanel.tsx';
import { MailPanel } from '../operation/MailPanel.tsx';
import { BrandingPanel } from './BrandingPanel.tsx';
import { CertificateSection } from './CertificateSection.tsx';
import { FirstSteps } from './FirstSteps.tsx';
import { OwnName } from './OwnName.tsx';
import { PasswordSection } from './PasswordSection.tsx';
import { RecoverySection } from './RecoverySection.tsx';
import { StartValuesPanel } from './StartValuesPanel.tsx';
import { UnlockBar } from './Unlock.tsx';
import { UsersSection } from './UsersSection.tsx';
import { VersionSection } from './VersionSection.tsx';
import { useAccessError } from './useAccessError.ts';

const muted = 'text-sm text-slate-600 dark:text-slate-400';
/** Lines of the list before “Show all”. */
const SHOWN = 10;

/** Who can sign in to this StrataProx, who is and who was signed in (self-hosted only). */
export function AccessView() {
  const t = useT().service.access;
  const why = useAccessError();
  const [state, setState] = useState<AccessState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [without, setWithout] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  /** People and the certificate can be changed until then, by the clock of this browser. */
  const [until, setUntil] = useState<number | null>(null);
  const load = useCallback(
    () =>
      accessState().then(
        (s) => {
          setState(s);
          setUntil(s.unlocked > 0 ? Date.now() + s.unlocked * 1000 : null);
          setError(null);
        },
        (e: unknown) => (noLogin(e) ? setWithout(true) : setError(why(e))),
      ),
    [why],
  );
  useEffect(() => {
    if (hasService) void load();
  }, [load]);
  /** Something was changed: say so, and show the login as it is now. */
  const changed = (text: string) => {
    setDone(text);
    void load();
  };

  const unlocking = { open: until !== null, minutes: state?.unlockMinutes ?? 0, refresh: load };
  const relock = useCallback(() => {
    setUntil(null);
    void load();
  }, [load]);

  const lost = state !== null && phoneLost(state.records);
  const failed = state ? failedLately(state.records) : 0;
  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-4">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight">{t.title}</h1>
        <p className={`mt-1 ${muted}`}>{hasService ? t.intro : t.onlyService}</p>
        {state && state.me.name !== FIRST_USER && (
          <p className="mt-1 text-sm font-medium">
            {t.users.me(state.me.name, t.users.roles[state.me.role].title)}
          </p>
        )}
      </header>
      {error && <Banner tone="error" title={error} />}
      {done && <Banner tone="success" title={done} onDismiss={() => setDone(null)} />}
      {until !== null && <UnlockBar until={until} onLocked={relock} />}
      {without && (
        <>
          <Banner tone="info" title={t.noLogin}>
            <p>{t.noLoginText}</p>
          </Banner>
          {isAdmin && <OfStrataProx />}
        </>
      )}
      {state && (
        <>
          {/* One thing to do at a time: the lost phone first. */}
          {lost ? (
            <Banner tone="warning" title={t.lost.title}>
              <p>{t.lost.text(state.recovery.left)}</p>
              <Button
                className="mt-2"
                icon={<ArrowDown className="h-4 w-4" aria-hidden />}
                onClick={() => goToSection('access-authenticator')}
              >
                {t.lost.go}
              </Button>
            </Banner>
          ) : (
            // Before there were any, it is one of the first steps.
            state.recovery.left === 0 &&
            (state.recovery.madeAt !== null || state.steps.hidden) && (
              <Banner
                tone="warning"
                title={state.recovery.madeAt === null ? t.recovery.never : t.recovery.none}
              >
                <p>{state.me.name === FIRST_USER ? t.recovery.noneText : t.recovery.noneInvited}</p>
                <Button
                  className="mt-2"
                  icon={<ArrowDown className="h-4 w-4" aria-hidden />}
                  onClick={() => goToSection('access-recovery')}
                >
                  {t.recovery.go}
                </Button>
              </Banner>
            )
          )}
          {failed >= MANY_FAILED && (
            <Banner tone="warning" title={t.failed.title(failed)}>
              <p>{t.failed.text}</p>
            </Banner>
          )}
          <FirstSteps
            state={state}
            onChanged={() => void load()}
            onError={(e) => setError(why(e))}
          />
          {state.me.name === FIRST_USER && (
            <OwnName shown={state.me.shown ?? ''} onChanged={() => changed(t.users.own.done)} />
          )}
          <PasswordSection min={state.passwordMin} onChanged={() => changed(t.password.done)} />
          <AuthenticatorSection onChanged={() => changed(t.authenticator.done)} />
          <RecoverySection recovery={state.recovery} onChanged={() => void load()} />
          {state.me.role === 'admin' && (
            <UsersSection
              users={state.users}
              me={state.me.name}
              unlocking={unlocking}
              onChanged={changed}
            />
          )}
          {state.me.role === 'admin' && <OfStrataProx version />}
          {state.certificate && (
            <CertificateSection
              certificate={state.certificate}
              unlocking={unlocking}
              onChanged={changed}
            />
          )}
          <Sessions
            hidden={state.addressHidden}
            sessions={state.sessions}
            onEnd={(id) =>
              void endSessions(id).then(
                () => changed(id === undefined ? t.sessions.endedAll : t.sessions.ended),
                (e: unknown) => setError(why(e)),
              )
            }
          />
          <Records records={state.records} several={state.users.length > 1} />
        </>
      )}
    </div>
  );
}

/** What counts for the whole of StrataProx, for administrators. */
function OfStrataProx({ version }: { version?: boolean }) {
  const backup = useT().selfBackup;
  return (
    <>
      <StartValuesPanel />
      <MailPanel />
      <ChannelsPanel />
      <BrandingPanel />
      {version && <VersionSection />}
      <FormSection id="access-backup" title={backup.title} description={backup.intro}>
        <div>
          <Button onClick={() => openPage({ view: 'backups' })}>{backup.toBackup}</Button>
        </div>
      </FormSection>
    </>
  );
}

/** When something was, as the reader writes it. */
function useWhen(): (at: string) => string {
  const dates = useDateLocale();
  const format = new Intl.DateTimeFormat(dates, { dateStyle: 'medium', timeStyle: 'short' });
  return (at) => format.format(new Date(at));
}

function Sessions({
  sessions,
  hidden,
  onEnd,
}: {
  /** Docker shows its own address for every browser. */
  hidden: boolean;
  sessions: AccessState['sessions'];
  onEnd: (id?: string) => void;
}) {
  const t = useT().service.access;
  const when = useWhen();
  const several = new Set(sessions.map((s) => s.user)).size > 1;
  return (
    <FormSection id="access-sessions" title={t.sessions.title} description={t.sessions.text}>
      {hidden && <p className="text-sm">{t.sessions.docker}</p>}
      <ul className="flex flex-col divide-y divide-slate-200 dark:divide-slate-800">
        {sessions.map((s) => (
          <li key={s.id} className="flex flex-wrap items-center justify-between gap-3 py-2">
            <div className="min-w-0">
              <p className="text-sm font-medium">
                {[several && s.user, s.browser || t.unknownBrowser].filter(Boolean).join(' · ')}
                {s.current && (
                  <span className="ml-2 rounded bg-emerald-500/15 px-1.5 py-0.5 text-xs text-emerald-800 dark:text-emerald-300">
                    {t.sessions.current}
                  </span>
                )}
              </p>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                <span className="font-mono">{s.address}</span> · {t.sessions.since(when(s.since))}
              </p>
            </div>
            {!s.current && (
              <Button onClick={() => onEnd(s.id)}>
                {t.sessions.end}
                <span className="sr-only">: {s.browser || s.address}</span>
              </Button>
            )}
          </li>
        ))}
      </ul>
      {sessions.length > 1 && (
        <div>
          <Button icon={<LogOut className="h-4 w-4" aria-hidden />} onClick={() => onEnd()}>
            {t.sessions.endAll}
          </Button>
        </div>
      )}
    </FormSection>
  );
}

function Records({ records, several }: { records: AccessState['records']; several: boolean }) {
  const T = useT();
  const t = T.service.access;
  const when = useWhen();
  const [all, setAll] = useState(false);
  const shown = all ? records : records.slice(0, SHOWN);
  return (
    <FormSection id="access-records" title={t.records.title} description={t.records.text}>
      <p className="text-sm">
        {T.journal.told}{' '}
        {isAdmin && (
          <a className="font-medium underline" href={toHash({ view: 'log' })}>
            {T.journal.open}
          </a>
        )}
      </p>
      {records.length === 0 ? (
        <p className={muted}>{t.records.none}</p>
      ) : (
        <div className="relative overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="text-xs text-slate-600 dark:text-slate-400">
              <tr>
                {t.records.head.map((h) => (
                  <th key={h} scope="col" className="py-1.5 pr-4 font-medium">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {shown.map((r) => (
                <tr key={`${r.at} ${r.event} ${r.address}`}>
                  <td className="py-1.5 pr-4 whitespace-nowrap">{when(r.at)}</td>
                  <td className="py-1.5 pr-4">
                    {r.event === 'failed' ? (
                      <span className="inline-flex items-center gap-1.5 text-amber-800 dark:text-amber-300">
                        <TriangleAlert className="h-3.5 w-3.5 shrink-0" aria-hidden />
                        {t.records.failed(r.count ?? 1)}
                      </span>
                    ) : (
                      [
                        t.records.events[r.event] + (r.about ? `: ${r.about}` : ''),
                        several && (r.user ?? FIRST_USER),
                      ]
                        .filter(Boolean)
                        .join(' · ')
                    )}
                  </td>
                  <td className="py-1.5 pr-4 font-mono text-xs">{r.address}</td>
                  <td className="py-1.5">{r.browser || t.unknownBrowser}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {records.length > SHOWN && !all && (
        <div>
          <Button variant="ghost" onClick={() => setAll(true)}>
            {t.records.all(records.length)}
          </Button>
        </div>
      )}
    </FormSection>
  );
}
