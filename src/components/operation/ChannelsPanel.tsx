// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { Plus } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useDateLocale, useLocale, useT } from '../../i18n/index.ts';
import { channels, removeChannel, saveChannel, ServiceFailure, testChannel } from '../../lib/serviceApi.ts'; // prettier-ignore
import { CHANNEL_KINDS, type Channel, type ChannelKind } from '../../lib/serviceTypes.ts';
import { Button } from '../ui/Button.tsx';
import { Field, inputClass } from '../ui/Field.tsx';
import { FormSection } from '../ui/FormSection.tsx';
import { Segmented } from '../ui/Segmented.tsx';

const muted = 'text-slate-600 dark:text-slate-400';
/** Often outside the own network: there only the numbers go, unless somebody wants more. */
const OUTSIDE = new Set<ChannelKind>(['ntfy', 'slack', 'discord']);
const OPEN_URL = new Set<ChannelKind>(['gotify', 'ntfy']);

/** The report after the nightly read by other ways than email. */
export function ChannelsPanel() {
  const T = useT();
  const t = T.service.channels;
  const errors = T.service.failures;
  const dates = useDateLocale();
  const [list, setList] = useState<Channel[] | null>(null);
  /** The ID of one that is changed; '' = a new one. */
  const [editing, setEditing] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const why = (e: unknown) => errors[e instanceof ServiceFailure ? e.code : 'offline'];
  const load = async () => setList(await channels());
  useEffect(() => {
    channels().then(setList, (e: unknown) => setNote({ ok: false, text: why(e) }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const run = async (id: string, work: () => Promise<{ ok: boolean; text: string } | null>) => {
    setBusy(id);
    setNote(null);
    try {
      const said = await work();
      await load();
      setNote(said);
    } catch (e) {
      setNote({ ok: false, text: why(e) });
    } finally {
      setBusy(null);
    }
  };
  const form = (channel: Channel | null) => (
    <ChannelForm
      key={channel?.id ?? ''}
      channel={channel}
      onCancel={() => setEditing(null)}
      onSaved={async () => {
        await load();
        setEditing(null);
        setNote({ ok: true, text: t.saved });
      }}
    />
  );
  return (
    <FormSection id="op-channels" title={t.title} description={t.intro}>
      {list && list.length > 0 && (
        <ul className="flex flex-col divide-y divide-slate-200 dark:divide-slate-800">
          {list.map((c) => (
            <li key={c.id} className="py-3 first:pt-0">
              {editing === c.id ? (
                form(c)
              ) : (
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium break-words">{c.name}</p>
                    <p className={`text-xs break-words ${muted}`}>
                      {[t.kinds[c.kind], c.where, c.topic, c.says === 'all' ? t.all : t.counts]
                        .filter(Boolean)
                        .join(' · ')}{' '}
                      {/* prettier-ignore */}
                    </p>
                    <p
                      className={`mt-0.5 text-xs break-words ${c.last && !c.last.ok ? 'text-red-700 dark:text-red-400' : muted}`}
                    >
                      {!c.last
                        ? t.never
                        : c.last.ok
                          ? t.lastOk(
                              new Date(c.last.at).toLocaleString(dates, {
                                dateStyle: 'medium',
                                timeStyle: 'short',
                              }),
                            )
                          : `${t.lastBad(new Date(c.last.at).toLocaleString(dates, { dateStyle: 'medium', timeStyle: 'short' }))} ${t.errors[c.last.kind]} ${c.last.detail}`}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      disabled={busy !== null}
                      onClick={() =>
                        void run(c.id, async () => {
                          const r = await testChannel(c.id);
                          return r.ok
                            ? { ok: true, text: t.sent(c.name) }
                            : { ok: false, text: `${t.errors[r.kind]} ${r.detail}`.trim() };
                        })
                      }
                    >
                      {busy === c.id ? T.service.mail.sending : t.test}
                      <span className="sr-only">: {c.name}</span>
                    </Button>
                    <Button
                      variant="ghost"
                      disabled={busy !== null}
                      onClick={() => {
                        setNote(null);
                        setEditing(c.id);
                      }}
                    >
                      {t.change}
                      <span className="sr-only">: {c.name}</span>
                    </Button>
                    <Button
                      variant="ghost"
                      disabled={busy !== null}
                      onClick={() => {
                        if (window.confirm(t.removeConfirm(c.name)))
                          void run(c.id, async () => {
                            await removeChannel(c.id);
                            return null;
                          });
                      }}
                    >
                      {t.remove}
                      <span className="sr-only">: {c.name}</span>
                    </Button>
                  </div>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      {note && (
        <p
          role={note.ok ? 'status' : 'alert'}
          className={`text-sm break-words ${note.ok ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-700 dark:text-red-400'}`}
        >
          {note.text}
        </p>
      )}
      {editing === ''
        ? form(null)
        : list && (
            <div>
              <Button
                icon={<Plus className="h-4 w-4" aria-hidden />}
                onClick={() => {
                  setNote(null);
                  setEditing('');
                }}
              >
                {t.add}
              </Button>
            </div>
          )}
    </FormSection>
  );
}

function ChannelForm({
  channel: c,
  onSaved,
  onCancel,
}: {
  channel: Channel | null;
  onSaved: () => Promise<void>;
  onCancel: () => void;
}) {
  const T = useT();
  const t = T.service.channels;
  const m = T.service.mail;
  const locale = useLocale();
  const [kind, setKind] = useState<ChannelKind>(c?.kind ?? 'gotify');
  const [name, setName] = useState(c?.name ?? '');
  const [url, setUrl] = useState(c && OPEN_URL.has(c.kind) ? c.where : '');
  const [topic, setTopic] = useState(c?.topic ?? '');
  const [token, setToken] = useState('');
  const [says, setSays] = useState<Channel['says'] | null>(c?.says ?? null);
  const [when, setWhen] = useState<Channel['when']>(c?.when ?? 'new');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // An address that is a secret does not come back from the service.
  const keeps = c?.kind === kind && !OPEN_URL.has(kind);
  const said = says ?? (OUTSIDE.has(kind) ? 'counts' : 'all');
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
          autoComplete="off"
          onChange={(e) => {
            set(e.target.value);
            setError(null);
          }}
          {...more}
          className={inputClass}
        />
      )}
    </Field>
  );
  return (
    <form
      className="flex flex-col gap-4"
      aria-label={c?.name ?? t.add}
      onSubmit={(e) => {
        e.preventDefault();
        setBusy(true);
        saveChannel({
          ...{ id: c?.id ?? null, kind, name: name.trim() || t.kinds[kind], topic: topic.trim() },
          ...{ when, says: said, locale: c?.locale ?? locale },
          url: url.trim() || null,
          token: token.trim() || null,
        })
          .then(onSaved)
          .catch((x: unknown) => {
            const code = x instanceof ServiceFailure ? x.code : 'offline';
            setError(code === 'input' ? t.invalid : code === 'mailPassword' ? t.needsToken : T.service.failures[code]); // prettier-ignore
          })
          .finally(() => setBusy(false));
      }}
    >
      <Field label={t.first} hint={t.about[kind]} className="max-w-xl">
        {(id, hint) => (
          <select
            id={id}
            aria-describedby={hint}
            value={kind}
            className={inputClass}
            onChange={(e) => {
              setKind(e.target.value as ChannelKind);
              setError(null);
            }}
          >
            {CHANNEL_KINDS.map((k) => (
              <option key={k} value={k}>
                {t.kinds[k]}
              </option>
            ))}
          </select>
        )}
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        {input(
          t.url[kind],
          url,
          setUrl,
          {
            type: 'url',
            required: !keeps,
            placeholder: keeps ? `${c.where}: ${t.kept}` : t.example[kind],
          },
          /^http:/i.test(url.trim()) ? t.plain : OPEN_URL.has(kind) ? undefined : t.secretUrl,
        )}
        {input(t.name, name, setName, { maxLength: 60, placeholder: t.kinds[kind] }, t.nameHint)}
        {kind === 'ntfy' &&
          input(
            t.topic,
            topic,
            setTopic,
            { required: true, pattern: '[A-Za-z0-9_\\-]{1,64}' },
            t.topicHint,
          )}{' '}
        {/* prettier-ignore */}
        {kind !== 'slack' &&
          kind !== 'discord' &&
          input(
            kind === 'gotify' ? t.token.gotify : t.token.other,
            token,
            setToken,
            {
              type: 'password',
              autoComplete: 'new-password',
              placeholder: c?.kind === kind && c.hasToken ? t.kept : '',
            },
            t.tokenHint,
          )}
      </div>
      <Segmented
        label={t.says}
        value={said}
        options={[
          { value: 'counts', label: t.counts },
          { value: 'all', label: t.all },
        ]}
        hint={said === 'counts' ? t.countsHint : t.allHint}
        onChange={setSays}
      />
      <Segmented
        label={m.when}
        value={when}
        options={[
          { value: 'new', label: m.whenNew },
          { value: 'always', label: m.whenAlways },
        ]}
        onChange={setWhen}
      />
      {error && (
        <p role="alert" className="text-sm text-red-700 dark:text-red-400">
          {error}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant="primary" disabled={busy}>
          {t.save}
        </Button>
        <Button variant="ghost" onClick={onCancel}>
          {t.cancel}
        </Button>
      </div>
    </form>
  );
}
