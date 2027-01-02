// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useEffect, useState } from 'react';
import { useDateLocale, useLocale, useT } from '../../i18n/index.ts';
import { mailOff, mailState, saveMail, ServiceFailure, testMail } from '../../lib/serviceApi.ts';
import type { MailSettings, MailState } from '../../lib/serviceTypes.ts';
import { goToField } from '../../lib/focusField.ts';
import { Button } from '../ui/Button.tsx';
import { Field, inputClass } from '../ui/Field.tsx';
import { FormSection } from '../ui/FormSection.tsx';
import { Segmented } from '../ui/Segmented.tsx';
import { Recipients } from './Recipients.tsx';

const PORT = { starttls: '587', tls: '465', none: '25' } as const;

/** The mail that StrataProx sends after the nightly read, if someone sets it up. */
export function MailPanel() {
  const t = useT().service.mail;
  const errors = useT().service.failures;
  const [state, setState] = useState<MailState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [setup, setSetup] = useState(false);
  useEffect(() => {
    mailState().then(setState, (e: unknown) =>
      setError(errors[e instanceof ServiceFailure ? e.code : 'offline']),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <FormSection id="op-mail" title={t.title} description={t.intro}>
      <p className="text-sm">
        {t.other}{' '}
        <button
          type="button"
          onClick={() => goToField('operations', 'notifications.channel')}
          className="cursor-pointer font-medium text-accent-700 underline underline-offset-2 dark:text-accent-400"
        >
          {t.otherGo}
        </button>
      </p>
      {error && (
        <p role="alert" className="text-sm text-red-700 dark:text-red-400">
          {error}
        </p>
      )}
      {state && !state.settings && !setup && (
        <div className="flex flex-wrap items-center gap-3">
          <Button onClick={() => setSetup(true)}>{t.setUp}</Button>
          <span className="text-sm text-slate-600 dark:text-slate-400">{t.noMailServer}</span>
        </div>
      )}
      {state && (state.settings || setup) && (
        <MailForm
          state={state}
          onState={(next) => {
            setState(next);
            setSetup(next.settings !== null);
          }}
        />
      )}
    </FormSection>
  );
}

function MailForm({ state, onState }: { state: MailState; onState: (s: MailState) => void }) {
  const t = useT().service.mail;
  const errors = useT().service.failures;
  const locale = useLocale();
  const dates = useDateLocale();
  const s = state.settings;
  const [host, setHost] = useState(s?.host ?? '');
  const [port, setPort] = useState(String(s?.port ?? PORT.starttls));
  const [security, setSecurity] = useState<MailSettings['security']>(s?.security ?? 'starttls');
  const [user, setUser] = useState(s?.user ?? '');
  const [password, setPassword] = useState('');
  const [from, setFrom] = useState(s?.from ?? '');
  const [to, setTo] = useState<string[]>(s?.to ?? ['']);
  const [when, setWhen] = useState<MailSettings['when']>(s?.when ?? 'new');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const run = async (work: () => Promise<{ ok: boolean; text: string } | null>) => {
    setBusy(true);
    setNote(null);
    try {
      setNote(await work());
    } catch (e) {
      setNote({ ok: false, text: errors[e instanceof ServiceFailure ? e.code : 'offline'] });
    } finally {
      setBusy(false);
    }
  };
  const input = (
    label: string,
    value: string,
    set: (v: string) => void,
    more: React.InputHTMLAttributes<HTMLInputElement> = {},
    hint?: string,
  ) => (
    <Field label={label} hint={hint} className="min-w-0">
      {(id, described) => (
        <input
          id={id}
          aria-describedby={described}
          value={value}
          spellCheck={false}
          autoCapitalize="off"
          onChange={(e) => {
            set(e.target.value);
            setNote(null);
          }}
          {...more}
          className={inputClass}
        />
      )}
    </Field>
  );
  const last = state.last;
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        void run(async () => {
          await saveMail({
            ...{ host: host.trim(), port: Number(port), security, from: from.trim(), when, locale },
            user: security === 'none' ? '' : user.trim(),
            to: to.filter(Boolean),
            password: password === '' ? null : password,
          });
          setPassword('');
          onState(await mailState());
          return { ok: true, text: t.saved };
        });
      }}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        {input(t.host, host, setHost, { placeholder: 'mail.example.com' })}
        {input(t.port, port, setPort, { inputMode: 'numeric' })}
      </div>
      <Segmented
        label={t.security}
        value={security}
        options={[
          { value: 'starttls', label: 'STARTTLS' },
          { value: 'tls', label: 'TLS' },
          { value: 'none', label: t.none },
        ]}
        hint={security === 'none' ? t.noneHint : t.certificate}
        onChange={(v) => {
          // The usual port goes along, one that was typed stays.
          if (port === PORT[security]) setPort(PORT[v]);
          setSecurity(v);
        }}
      />
      {security !== 'none' && (
        <div className="grid gap-4 sm:grid-cols-2">
          {input(t.user, user, setUser, { autoComplete: 'off' }, t.userHint)}
          {input(
            t.password,
            password,
            setPassword,
            {
              type: 'password',
              autoComplete: 'new-password',
              placeholder: state.hasPassword ? t.kept : '',
            },
            t.passwordHint,
          )}
        </div>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        {input(t.from, from, setFrom, { type: 'email' })}
        <Recipients
          label={t.to}
          value={to}
          onChange={(next) => {
            setTo(next);
            setNote(null);
          }}
        />
      </div>
      <Segmented
        label={t.when}
        value={when}
        options={[
          { value: 'new', label: t.whenNew },
          { value: 'always', label: t.whenAlways },
        ]}
        hint={when === 'new' ? t.whenNewHint : undefined}
        onChange={setWhen}
      />
      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" variant="primary" disabled={busy}>
          {t.save}
        </Button>
        {s && (
          <>
            <Button
              disabled={busy}
              onClick={() =>
                void run(async () => {
                  const r = await testMail();
                  onState(await mailState());
                  return r.ok
                    ? {
                        ok: !r.refused,
                        text: r.refused ? t.refusedTo(r.refused.join(', ')) : t.sent,
                      }
                    : { ok: false, text: `${t.kinds[r.kind]} ${r.detail}`.trim() };
                })
              }
            >
              {busy ? t.sending : t.test}
            </Button>
            <Button
              variant="danger"
              disabled={busy}
              onClick={() => {
                if (!window.confirm(t.offConfirm)) return;
                void run(async () => {
                  await mailOff();
                  onState(await mailState());
                  return null;
                });
              }}
            >
              {t.off}
            </Button>
          </>
        )}
      </div>
      <div aria-live="polite" className="flex flex-col gap-1 text-sm empty:hidden">
        {note && (
          <p
            className={`wrap-anywhere ${note.ok ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-700 dark:text-red-400'}`}
          >
            {note.text}
          </p>
        )}
        {last && !note && (
          <p
            className={
              last.ok && !last.refused
                ? 'text-slate-600 dark:text-slate-400'
                : 'wrap-anywhere text-red-700 dark:text-red-400'
            }
          >
            {last.ok
              ? [
                  t.lastOk(
                    new Date(last.at).toLocaleString(dates, {
                      dateStyle: 'medium',
                      timeStyle: 'short',
                    }),
                  ),
                  last.refused && t.refusedTo(last.refused.join(', ')),
                ]
                  .filter(Boolean)
                  .join(' ')
              : `${t.lastBad(new Date(last.at).toLocaleString(dates, { dateStyle: 'medium', timeStyle: 'short' }))} ${t.kinds[last.kind]} ${last.detail}`}
          </p>
        )}
      </div>
    </form>
  );
}
