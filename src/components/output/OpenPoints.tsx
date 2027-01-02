// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { KeptText } from '../ui/KeptText.tsx';
import { openPage } from '../../lib/hashNav.ts';
import { goToField } from '../../lib/focusField.ts';
import { rememberTrip } from '../../lib/wayBack.ts';
import { useMayEdit } from '../../store/useMayEdit.ts';
import { localDay } from '../../lib/routines.ts';
import { ArrowRight, Check } from 'lucide-react';
import { useState } from 'react';
import { isSeenTo, type OpenPoint } from '../../engine/report/openPoints.ts';
import { useT } from '../../i18n/index.ts';
import { useProject } from '../../store/projectStore.ts';
import { Button } from '../ui/Button.tsx';
import { inputClass } from '../ui/Field.tsx';
import { InlineCode } from '../ui/InlineCode.tsx';

const label = 'flex flex-col gap-1 text-[13px] font-medium';

/** Who sees to each open point, and until when: the record prints it. */
export function OpenPoints({
  points,
  more = false,
}: {
  points: readonly OpenPoint[];
  /** With a field for one StrataProx does not know. */
  more?: boolean;
}) {
  const t = useT().output.export.handover.points;
  const save = useProject((s) => s.setOpenPoint);
  const [who, setWho] = useState('');
  const [until, setUntil] = useState('');
  const today = localDay();
  const empty = points.filter((p) => p.kind !== 'accepted' && !isSeenTo(p, today));
  return (
    <div className="flex flex-col gap-3">
      {/* Most of them go to the same person: nobody types it twelve times. */}
      {empty.length > 1 && (
        <form
          className="flex flex-wrap items-end gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            for (const p of empty)
              save(p.key, { who: p.who || who.trim(), until: p.until && p.until >= today ? p.until : until || p.until }); // prettier-ignore
          }}
        >
          <label className={label}>
            {t.who}
            <input
              value={who}
              maxLength={80}
              onChange={(e) => setWho(e.target.value)}
              className={`${inputClass} w-48!`}
            />
          </label>
          <label className={label}>
            {t.until}
            <input
              type="date"
              value={until}
              min={today}
              onChange={(e) => setUntil(e.target.value)}
              className={`${inputClass} w-44!`}
            />
          </label>
          <Button type="submit" disabled={!who.trim() && !until}>
            {t.forAll(empty.length)}
          </Button>
        </form>
      )}
      <ul className="flex flex-col gap-2">
        {points.map((p) => (
          <li
            key={p.key}
            className="flex flex-col gap-2 rounded-sm border border-slate-200 bg-white px-3 py-2.5 dark:border-slate-800 dark:bg-slate-950"
          >
            <p className="text-sm wrap-anywhere">
              {p.kind === 'unchecked' && (
                <span className="text-slate-600 dark:text-slate-400">{t.unchecked} </span>
              )}
              <InlineCode text={p.text} />
              {p.kind === 'accepted' && (
                <span className="text-slate-600 dark:text-slate-400"> · {t.accepted}</span>
              )}
            </p>
            <div className="flex flex-wrap items-end gap-3">
              <label className={label}>
                <span>
                  {t.who}
                  <span className="sr-only">: {p.text}</span>
                </span>
                <KeptText
                  value={p.who}
                  maxLength={80}
                  className={`${inputClass} w-48!`}
                  onSave={(name) => save(p.key, { who: name })}
                />
              </label>
              <label className={label}>
                <span>
                  {t.until}
                  <span className="sr-only">: {p.text}</span>
                </span>
                <input
                  type="date"
                  value={p.until ?? ''}
                  min={today}
                  className={`${inputClass} w-44!`}
                  onChange={(e) => save(p.key, { until: e.target.value || null })}
                />
              </label>
              {p.until && p.until < today && (
                <p role="alert" className="text-[13px] text-red-700 dark:text-red-400">
                  {t.past}
                </p>
              )}
              {p.at && (
                <Button
                  icon={<ArrowRight className="h-4 w-4" aria-hidden />}
                  onClick={() => {
                    rememberTrip();
                    if ('view' in p.at!) openPage(p.at);
                    else goToField(p.at!.step, p.at!.field);
                  }}
                >
                  {t.show}
                  <span className="sr-only">: {p.text}</span>
                </Button>
              )}
              {p.kind === 'change' && (
                <Button
                  icon={<Check className="h-4 w-4" aria-hidden />}
                  onClick={() => save(p.key, { settled: new Date().toISOString() })}
                >
                  {t.settled}
                  <span className="sr-only">: {p.text}</span>
                </Button>
              )}
            </div>
          </li>
        ))}
      </ul>
      {more && <AddPoint />}
    </div>
  );
}

/** What only people know, such as keys that somebody still has to bring. */
function AddPoint() {
  const t = useT().output.export.handover.points;
  const save = useProject((s) => s.saveTask);
  const [title, setTitle] = useState('');
  const mayEdit = useMayEdit();
  if (!mayEdit) return null;
  return (
    <form
      className="flex flex-wrap items-end gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        save({ title: title.trim(), text: '', commands: '', every: null, start: null, who: '' });
        setTitle('');
      }}
    >
      <label className={`${label} min-w-0 flex-1 basis-64`}>
        {t.more}
        <input
          value={title}
          maxLength={120}
          onChange={(e) => setTitle(e.target.value)}
          className={inputClass}
        />
      </label>
      <Button type="submit" disabled={!title.trim()}>
        {t.add}
      </Button>
    </form>
  );
}
