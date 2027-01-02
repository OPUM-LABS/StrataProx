// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { localDay } from '../../lib/routines.ts';
import { Check, ExternalLink } from 'lucide-react';
import { useState } from 'react';
import { deviceMaker } from '../../engine/deviceMakers.ts';
import { attacksOn, type KnownAttack, lookedToday, makerNameOf, type Seen, stateOf, versionOf } from '../../engine/handDevices.ts'; // prettier-ignore
import { useDateLocale, useT } from '../../i18n/index.ts';
import { useMayEdit } from '../../store/useMayEdit.ts';
import type { HandDevice } from '../../model/schema.ts';
import { Button } from '../ui/Button.tsx';
import { FormWindow } from '../ui/FormWindow.tsx';
import { HandForm } from './HandForm.tsx';

const muted = 'text-xs text-slate-600 dark:text-slate-400';

/** A device somebody looks after: when to look again, and what is attacked of its maker. */
export function HandRow({
  device: d,
  label,
  attacks,
  seen,
  taken,
  onChange,
  onRemove,
}: {
  device: HandDevice;
  /** What it is in the design. */
  label: string;
  attacks: readonly KnownAttack[];
  seen: readonly Seen[];
  taken: readonly string[];
  onChange: (device: HandDevice) => void;
  onRemove: () => void;
}) {
  const canEdit = useMayEdit();
  const T = useT();
  const t = T.security.devices.noted;
  const dates = useDateLocale();
  const [editing, setEditing] = useState(false);
  const [today] = useState(() => localDay());
  const day = (iso: string) =>
    new Date(iso).toLocaleDateString(dates, { dateStyle: 'medium', timeZone: 'UTC' });
  const state = stateOf(d, attacks, today);
  const { version, read } = versionOf(d, seen);
  const maker = deviceMaker(d.maker);
  const older = attacksOn(d, attacks).filter((a) => !state.attacks.includes(a));
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="min-w-0">
          <p className="text-sm font-medium break-words">
            {d.name}
            {label && <span className="font-normal"> ({label})</span>}
          </p>
          <p className={`${muted} break-words`}>
            {[makerNameOf(d), d.model].filter(Boolean).join(' ')}
            {version && (
              <>
                {', '}
                <span className="font-mono">{version}</span>
                {read && ` (${t.fromServers})`}
              </>
            )}
          </p>
          {!state.due && <p className={muted}>{t.looked(day(d.looked), day(state.next))}</p>}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {maker?.url && (
            <a
              className="inline-flex items-center gap-1 text-sm underline underline-offset-2"
              href={maker.url}
              target="_blank"
              rel="noreferrer"
            >
              {t.page(maker.name)}
              <ExternalLink className="h-3.5 w-3.5" aria-hidden />
            </a>
          )}
          {canEdit && (
            <>
              <Button
                variant={state.due || state.attacks.length > 0 ? 'primary' : 'secondary'}
                icon={<Check className="h-4 w-4" aria-hidden />}
                onClick={() => onChange(lookedToday({ ...d, version }, attacks, today))}
              >
                {t.done}
              </Button>
              <Button onClick={() => setEditing(true)}>{t.edit}</Button>
              <Button variant="danger" onClick={onRemove}>
                {T.service.reading.remove}
              </Button>
            </>
          )}
        </div>
      </div>
      {state.due && (
        <p className="text-sm text-amber-800 dark:text-amber-300">{t.due(day(d.looked))}</p>
      )}
      {state.attacks.length > 0 && (
        <div className="text-sm">
          <p className="text-red-700 dark:text-red-400">{t.attacks(state.attacks.length)}</p>
          <Attacks list={state.attacks} day={day} />
        </div>
      )}
      {older.length > 0 && (
        <details className="text-sm">
          <summary className={`cursor-pointer ${muted}`}>{t.before(older.length)}</summary>
          <Attacks list={older.slice(0, 50)} day={day} />
        </details>
      )}
      {editing && (
        <FormWindow title={d.name} onClose={() => setEditing(false)}>
          <HandForm
            device={d}
            seen={seen.find((s) => s.key === d.seen)}
            taken={taken}
            onSave={(next) => {
              setEditing(false);
              onChange(next);
            }}
          />
        </FormWindow>
      )}
    </div>
  );
}

function Attacks({ list, day }: { list: readonly KnownAttack[]; day: (iso: string) => string }) {
  return (
    <ul className="mt-1 list-disc space-y-0.5 pl-5">
      {list.map((a) => (
        <li key={a.id} className="break-words">
          <a
            className="font-mono text-xs underline underline-offset-2"
            href={`https://nvd.nist.gov/vuln/detail/${a.id}`}
            target="_blank"
            rel="noreferrer"
          >
            {a.id}
          </a>{' '}
          {a.product} <span className={muted}>{day(a.day)}</span>
        </li>
      ))}
    </ul>
  );
}
