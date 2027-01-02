// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useMemo, useState } from 'react';
import { useT } from '../../i18n/index.ts';
import { setStartValues } from '../../lib/customerApi.ts';
import { LateEdits } from '../../lib/lateEdits.ts';
import { ServiceFailure } from '../../lib/serviceApi.ts';
import { zodParser, type ParseResult } from '../../lib/parsers.ts';
import { createDefaultConfig } from '../../model/defaults.ts';
import { devicePattern, namePattern, namesByPattern, patternName } from '../../model/naming.ts';
import {
  MAX_START_NUMBER,
  NamePatternSchema,
  NamingSchema,
  NetworkSchema,
  type DeviceType,
} from '../../model/schema.ts';
import { startFor, tidyStart, withStartValues, type StartValues } from '../../model/startValues.ts';
import { serviceProjects } from '../../store/serviceProjects.ts';
import { Field } from '../ui/Field.tsx';
import { Fold } from '../ui/Fold.tsx';
import { ValidatedInput } from '../ui/ValidatedInput.tsx';
import { parseTimeServers, timeServerList } from '../wizard/parseTimeServers.ts';

/** Empty = nobody said. */
const optional =
  (parse: (text: string) => ParseResult<string>) =>
  (text: string): ParseResult<string> =>
    text.trim() === '' ? { ok: true, value: '' } : parse(text.trim().toLowerCase());
const parsePattern = optional(zodParser(NamePatternSchema));
const parseDomain = optional(zodParser(NetworkSchema.shape.addressing.shape.domain));
const parseType = optional(zodParser(NamingSchema.shape.types.shape.pve));

const EXAMPLES = ['{type}#', 'abc-{type}-##', '{room}-{type}##'];
const chip = (on: boolean) =>
  `rounded-md border px-2 py-1 font-mono text-xs focus-visible:outline-2 focus-visible:outline-accent-500 ${
    on
      ? 'border-accent-500 bg-accent-500/10'
      : 'border-slate-300 hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800'
  }`;

/**
 * What new projects begin with: names, domain and time servers. An empty field shows in grey what
 * counts then. Each value is kept when its field is left.
 */
export function StartValuesForm({
  id: customer,
  values,
  company,
}: {
  /** '' = for all customers. */
  id: string;
  values: StartValues;
  /** Of a customer: what counts for all. Missing = these are the ones for all. */
  company?: StartValues;
}) {
  const T = useT();
  const t = T.startValues;
  const s = T.wizard.names;
  const n = T.wizard.network;
  const [draft, setDraft] = useState(values);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const save = (patch: { [K in keyof StartValues]?: StartValues[K] | undefined }) => {
    const next = tidyStart({ ...draft, ...patch } as StartValues);
    setDraft(next);
    setStartValues(customer, next).then(
      () => {
        setNote({ ok: true, text: t.saved });
        void serviceProjects()?.pass();
      },
      (e: unknown) =>
        setNote({ ok: false, text: T.service.failures[e instanceof ServiceFailure ? e.code : 'offline'] }), // prettier-ignore
    );
  };
  const setType = (type: DeviceType, name: string) => {
    const types = { ...draft.types };
    if (name) types[type] = name;
    else delete types[type];
    save({ types });
  };
  /** Without what is entered here. */
  const usual = useMemo(() => withStartValues(createDefaultConfig(), company ?? {}), [company]);
  const next = useMemo(
    () => withStartValues(createDefaultConfig(), startFor(company, draft)),
    [company, draft],
  );
  const parseStart = (text: string): ParseResult<string> => {
    const x = text.trim();
    return x === '' || (/^\d{1,4}$/.test(x) && Number(x) <= MAX_START_NUMBER)
      ? { ok: true, value: x === '' ? '' : String(Number(x)) }
      : { ok: false, error: t.startWrong(MAX_START_NUMBER) };
  };
  const servers = [1, 2].map((i) => `${patternName(next, i)}.${next.network.addressing.domain}`);
  const pattern = devicePattern(next);
  const devices = pattern ? [...namesByPattern(next, pattern).values()] : [];
  const byPattern = (p: string) => {
    const names = [...namesByPattern(next, p).values()];
    return [...new Set([names[0], names.at(-1)])].join(', ');
  };
  const times = next.network.addressing.timeServers ?? [];
  const types = Object.keys(usual.network.naming.types) as DeviceType[];
  return (
    <LateEdits value={true}>
      <div className="flex flex-col gap-4 [&_input::placeholder]:italic">
        <div className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
          <Field label={t.pattern} hint={s.legend}>
            {(id, hint) => (
              <ValidatedInput
                id={id}
                {...(hint ? { describedBy: hint } : {})}
                value={draft.pattern ?? ''}
                parse={parsePattern}
                onCommit={(p) => save({ pattern: p || undefined })}
                placeholder={namePattern(usual)}
                mono
              />
            )}
          </Field>
          <Field label={s.start} hint={s.startHint}>
            {(id, hint) => (
              <ValidatedInput
                id={id}
                {...(hint ? { describedBy: hint } : {})}
                value={draft.start === undefined ? '' : String(draft.start)}
                parse={parseStart}
                onCommit={(x) => save({ start: x === '' ? undefined : Number(x) })}
                placeholder={String(usual.network.naming.start)}
                mono
              />
            )}
          </Field>
          <Field label={n.dnsDomain}>
            {(id) => (
              <ValidatedInput
                id={id}
                value={draft.domain ?? ''}
                parse={parseDomain}
                onCommit={(domain) => save({ domain: domain || undefined })}
                placeholder={usual.network.addressing.domain}
                mono
              />
            )}
          </Field>
          <Field label={n.timeServers} hint={T.startValues.timeHint}>
            {(id, hint) => (
              <ValidatedInput
                id={id}
                {...(hint ? { describedBy: hint } : {})}
                value={(draft.timeServers ?? []).join(', ')}
                parse={parseTimeServers}
                onCommit={(x) => save({ timeServers: timeServerList(x) })}
                placeholder={usual.network.addressing.timeServers?.join(', ') ?? n.timeServersEmpty}
                mono
              />
            )}
          </Field>
        </div>
        <div role="group" aria-label={s.devices} className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-medium">{s.devices}</span>
          {company && (
            <button
              type="button"
              aria-pressed={draft.devicePattern === undefined}
              onClick={() => save({ devicePattern: undefined })}
              className={chip(draft.devicePattern === undefined)}
            >
              {t.asForAll}
            </button>
          )}
          <button
            type="button"
            aria-pressed={company ? draft.devicePattern === '' : !draft.devicePattern}
            onClick={() => save({ devicePattern: company ? '' : undefined })}
            className={chip(company ? draft.devicePattern === '' : !draft.devicePattern)}
          >
            {s.noPattern}
          </button>
          {EXAMPLES.map((e) => (
            <button
              key={e}
              type="button"
              translate="no"
              aria-pressed={e === draft.devicePattern}
              onClick={() => save({ devicePattern: e })}
              className={chip(e === draft.devicePattern)}
            >
              {byPattern(e)}
            </button>
          ))}
        </div>
        <Fold title={s.ownPattern} {...(draft.devicePattern ? { text: draft.devicePattern } : {})}>
          <Field label={s.devicePatternLabel} hint={s.devicePatternHint}>
            {(id, hint) => (
              <ValidatedInput
                id={id}
                {...(hint ? { describedBy: hint } : {})}
                value={draft.devicePattern ?? ''}
                parse={parsePattern}
                onCommit={(p) => save({ devicePattern: p || undefined })}
                placeholder={devicePattern(usual) || s.noPattern}
                className="max-w-80"
                mono
              />
            )}
          </Field>
          <ul className="grid gap-x-6 gap-y-2 sm:grid-cols-2">
            {types.map((type) => (
              <li key={type} className="flex items-start gap-3">
                <span className="w-32 shrink-0 pt-1.5 text-sm break-words">{s.types[type]}</span>
                <ValidatedInput
                  value={draft.types?.[type] ?? ''}
                  parse={parseType}
                  onCommit={(name) => setType(type, name)}
                  placeholder={usual.network.naming.types[type]}
                  ariaLabel={s.shortAria(s.types[type])}
                  className="min-w-0 flex-1"
                  mono
                />
              </li>
            ))}
          </ul>
          <p className="text-xs text-slate-600 dark:text-slate-400">{s.typesNote}</p>
        </Fold>
        {/* Below the fields: as it grows, it must not push away the one somebody is about to click. */}
        <p className="rounded-sm border border-slate-200 bg-slate-50 px-3 py-2 text-sm dark:border-slate-800 dark:bg-slate-950/40">
          <span className="font-medium">{t.example}</span>{' '}
          <span translate="no" className="font-mono text-[13px] wrap-anywhere">
            {[...servers, '…'].join(', ')}
            {devices.length > 0 && ` · ${[...new Set(devices)].slice(0, 4).join(', ')}`}
            {times.length > 0 && ` · ${n.timeServers}: ${times.join(', ')}`}
          </span>
        </p>
        <p
          role="status"
          // In sight wherever the field is that was just left.
          className={`min-h-5 text-sm ${note ? 'sticky bottom-3 z-10 w-fit rounded-sm border border-current bg-white px-3 py-1 dark:bg-slate-900' : ''} ${note?.ok === false ? 'text-red-700 dark:text-red-400' : 'text-emerald-700 dark:text-emerald-400'}`}
        >
          {note?.text ?? ''}
        </p>
      </div>
    </LateEdits>
  );
}
