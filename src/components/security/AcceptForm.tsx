// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useState } from 'react';
import { useT } from '../../i18n/index.ts';
import { Button } from '../ui/Button.tsx';
import { Field, inputClass } from '../ui/Field.tsx';
import { Segmented } from '../ui/Segmented.tsx';
import type { AcceptGiven } from './acceptContext.ts';

const DAYS = [30, 90, 180, 365];

/** Why a hole is all right for now, and until when. */
export function AcceptForm({
  about,
  onAccept,
  onClose,
}: {
  about: Pick<AcceptGiven, 'package' | 'hole' | 'waiting'>;
  onAccept: (given: AcceptGiven) => Promise<void>;
  onClose: () => void;
}) {
  const T = useT();
  const t = T.security.accept;
  const [reason, setReason] = useState('');
  const [days, setDays] = useState('90');
  const [busy, setBusy] = useState(false);
  return (
    <form
      className="my-2 flex max-w-xl flex-col gap-3 bg-white dark:bg-slate-900 rounded-md border border-slate-300 p-3 text-sm dark:border-slate-700"
      onSubmit={(e) => {
        e.preventDefault();
        setBusy(true);
        void onAccept({ ...about, reason: reason.trim(), days: Number(days) }).finally(() =>
          setBusy(false),
        );
      }}
    >
      <Field label={t.reason} hint={t.reasonHint}>
        {(id, describedBy) => (
          <textarea
            id={id}
            aria-describedby={describedBy}
            required
            autoFocus
            rows={2}
            maxLength={1000}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            className={inputClass}
          />
        )}
      </Field>
      <Segmented
        label={t.days}
        size="sm"
        value={days}
        options={DAYS.map((d) => ({ value: String(d), label: t.forDays(d) }))}
        onChange={setDays}
      />
      <p className="text-xs text-slate-600 dark:text-slate-400">
        {t.note} {about.waiting && t.noteWaiting}
      </p>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant="primary" busy={busy} disabled={!reason.trim()}>
          {t.save}
        </Button>
        <Button onClick={onClose}>{t.cancel}</Button>
      </div>
    </form>
  );
}
