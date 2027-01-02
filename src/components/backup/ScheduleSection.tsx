// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useState } from 'react';
import { useT } from '../../i18n/index.ts';
import { setBackupPlan } from '../../lib/backupApi.ts';
import type { BackupKeep, BackupState } from '../../lib/backupTypes.ts';
import { parseClock } from '../../lib/clock.ts';
import { mostKept } from '../../lib/restoreChoice.ts';
import { Banner } from '../ui/Banner.tsx';
import { Button } from '../ui/Button.tsx';
import { Field, inputClass } from '../ui/Field.tsx';
import { FormSection } from '../ui/FormSection.tsx';
import { Toggle } from '../ui/Toggle.tsx';
import type { Act } from './useBackup.tsx';
import { useShown } from './useShown.ts';

const LIMITS: Record<keyof BackupKeep, [number, number]> = { last: [1, 365], weeks: [0, 52], months: [0, 60] }; // prettier-ignore

/** When StrataProx backs itself up, how many of them stay, and where they lie. */
export function ScheduleSection({
  state,
  act,
  onDone,
}: {
  state: BackupState;
  act: Act;
  onDone: (text: string) => void;
}) {
  const T = useT().selfBackup;
  const t = T.schedule;
  const shown = useShown();
  // Switched on in the form as long as nobody has decided: that is what the section is for.
  const [on, setOn] = useState(state.on || state.last === null);
  const [at, setAt] = useState(state.at);
  const [keep, setKeep] = useState<Record<keyof BackupKeep, string>>({
    last: String(state.keep.last),
    weeks: String(state.keep.weeks),
    months: String(state.keep.months),
  });
  const [folder, setFolder] = useState(state.folder);
  const [busy, setBusy] = useState(false);
  const time = parseClock(at);
  const numbers = { last: Number(keep.last), weeks: Number(keep.weeks), months: Number(keep.months) }; // prettier-ignore
  const fits = (Object.keys(LIMITS) as (keyof BackupKeep)[]).every((k) => {
    const [min, max] = LIMITS[k];
    return keep[k] !== '' && Number.isInteger(numbers[k]) && numbers[k] >= min && numbers[k] <= max;
  });
  const changed =
    !state.on ||
    !on ||
    time !== state.at ||
    folder !== state.folder ||
    (Object.keys(LIMITS) as (keyof BackupKeep)[]).some((k) => numbers[k] !== state.keep[k]);
  const number = (k: keyof BackupKeep, label: string, unit?: string) => (
    <Field label={label}>
      {(id) => (
        <span className="flex items-center gap-2 text-sm">
          <input
            id={id}
            type="number"
            min={LIMITS[k][0]}
            max={LIMITS[k][1]}
            value={keep[k]}
            onChange={(e) => setKeep({ ...keep, [k]: e.target.value })}
            className={`${inputClass} w-24!`}
          />
          {unit}
        </span>
      )}
    </Field>
  );
  return (
    <FormSection
      id="backup-schedule"
      title={state.on ? t.title : `2. ${t.title}`}
      description={t.text}
      locked={state.passphraseSince ? undefined : T.needPassphrase}
    >
      <form
        className="flex flex-col gap-5"
        onSubmit={(e) => {
          e.preventDefault();
          if (!fits || !time) return;
          setBusy(true);
          void act(() => setBackupPlan({ on, at: time, keep: numbers, folder }), 'locked')
            .then((ok) => ok && onDone(t.saved))
            .finally(() => setBusy(false));
        }}
      >
        <p className="text-sm">
          {!state.on
            ? t.off
            : state.last && !state.last.problem
              ? t.last_ok(shown.at(state.last.at))
              : state.last
                ? null
                : t.none}
        </p>
        <Toggle label={t.on} checked={on} onChange={setOn} />
        <Field label={t.at}>
          {(id) => (
            <input
              id={id}
              inputMode="numeric"
              autoComplete="off"
              placeholder="03:30"
              value={at}
              // In 24 hours everywhere: a time field of the browser would follow its language.
              onBlur={() => setAt(parseClock(at) ?? at)}
              onChange={(e) => setAt(e.target.value)}
              className={`${inputClass} w-32!`}
            />
          )}
        </Field>
        <fieldset className="flex flex-col gap-3">
          <legend className="mb-2 text-sm font-semibold">{t.keep}</legend>
          <div className="flex flex-wrap gap-x-8 gap-y-3">
            {number('last', t.last)}
            {number('weeks', t.weeks, t.weeksUnit)}
            {number('months', t.months, t.monthsUnit)}
          </div>
          {fits && <p className="max-w-prose text-sm">{t.atMost(mostKept(numbers))}</p>}
        </fieldset>
        <Field label={t.folder} hint={t.folderHint}>
          {(id, hint) => (
            <input
              id={id}
              aria-describedby={hint}
              spellCheck={false}
              value={folder}
              onChange={(e) => setFolder(e.target.value)}
              className={`${inputClass} max-w-xl font-mono`}
            />
          )}
        </Field>
        {state.kept && state.kept.count > 0 && state.passphraseSince && (
          <p className="max-w-prose text-sm">
            {t.beside(state.kept.kept, state.kept.count, shown.size(state.kept.size))}
          </p>
        )}
        {state.free !== null && <p className="text-sm">{t.free(shown.size(state.free))}</p>}
        {state.sameDisk && !state.target && <Banner tone="warning" title={t.sameDisk} />}
        <div>
          <Button
            type="submit"
            variant={changed ? 'primary' : 'secondary'}
            busy={busy}
            disabled={!fits || !time || busy}
          >
            {t.save}
          </Button>
        </div>
      </form>
    </FormSection>
  );
}
