// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { Button } from '../ui/Button.tsx';
import { useId } from 'react';
import { againstDisk, namedDisk, type DiskRules } from '../../engine/diskRoles.ts';
import { useLocale, useT } from '../../i18n/index.ts';
import type { KeptDisk } from '../../engine/checklistGenerator.ts';
import { exampleDisk, isUnclear, keptDisk, valuesOf, type Blank } from '../../lib/blanks.ts';
import { useBlanks } from '../../store/blanks.ts';
import { inputClass } from '../ui/Field.tsx';

/** The names only the servers know, entered once: every command of the repair then has them. */
export function Blanks({
  of,
  scope,
  keep,
  rules,
  listed,
  planned,
}: {
  of: readonly Blank[];
  scope: string;
  /** Disks with data on them: none of them may be erased. */
  keep: readonly KeptDisk[];
  /** Of a repair: which disk each field may take. */
  rules: DiskRules | undefined;
  /** The disks the step names itself. */
  listed: readonly string[];
  /** So many Ceph disks the design has there. */
  planned: number;
}) {
  const t = useT().output.view.blanks;
  const locale = useLocale();
  const given = useBlanks((s) => s.given);
  const [old, neu] = [given[`${scope} OLD-DISK`]?.trim(), given[`${scope} NEW-DISK`]?.trim()];
  return (
    <fieldset className="rounded-md border border-slate-300 px-3 py-2.5 dark:border-slate-700 print:hidden">
      <legend className="px-1 text-sm font-medium">{t.title}</legend>
      <div className="grid gap-x-4 gap-y-2 sm:grid-cols-2">
        {of.map((b) => (
          <OneBlank
            key={b}
            blank={b}
            at={`${scope} ${b}`}
            keep={keep}
            against={rules ? againstDisk(b, given[`${scope} ${b}`] ?? '', rules, Object.fromEntries(of.map((x) => [x, given[`${scope} ${x}`] ?? ''])), locale) : ''} // prettier-ignore
            is={rules ? namedDisk(b, given[`${scope} ${b}`] ?? '', rules) : ''}
            listed={listed}
            planned={planned}
          />
        ))}
      </div>
      {old && old === neu && (
        <p role="alert" className="mt-2 text-[13px] text-red-700 dark:text-red-400">
          {t.sameDisk}
        </p>
      )}
    </fieldset>
  );
}

function OneBlank({
  blank,
  at,
  keep,
  against,
  is,
  listed,
  planned,
}: {
  blank: Blank;
  at: string;
  keep: readonly KeptDisk[];
  /** Why this disk cannot be the one; '' = it may. */
  against: string;
  /** The disk that was named, in full; '' = not known. */
  is: string;
  listed: readonly string[];
  planned: number;
}) {
  const t = useT().output.view.blanks;
  const { isThat } = useT().engine.change.disks;
  const id = useId();
  const value = useBlanks((s) => s.given[at] ?? '');
  const set = useBlanks((s) => s.set);
  const kept = blank === 'CEPH-DISK' || (blank === 'NEW-DISK' && keep.length > 0) ? value.split(/[\s,]+/).map((x) => (x ? keptDisk(x, keep) : undefined)).find(Boolean) : undefined; // prettier-ignore
  const wrong =
    against !== '' ||
    kept !== undefined ||
    (value.trim() !== '' && valuesOf(blank, value, keep) === null);
  const entered = blank === 'CEPH-DISK' && !wrong ? (valuesOf(blank, value, keep)?.length ?? 0) : 0;
  return (
    <div className="min-w-0 text-sm">
      <label htmlFor={id}>{t.names[blank]}</label>
      <input
        id={id}
        value={value}
        placeholder={`<${blank}>`}
        spellCheck={false}
        autoComplete="off"
        aria-invalid={wrong || undefined}
        aria-describedby={wrong ? `${id}-wrong` : undefined}
        onChange={(e) => set(at, e.target.value)}
        className={`${inputClass} mt-1 font-mono text-[13px]`}
      />
      {blank === 'CEPH-DISK' && listed.length > 0 && value.trim() === '' && (
        <Button className="mt-1.5 px-2! py-1! text-xs!" onClick={() => set(at, listed.join(' '))}>
          {t.listed(listed.join(', '))}
        </Button>
      )}
      {planned > 0 && entered > planned && (
        <p role="alert" className="mt-1 text-[13px] text-red-700 dark:text-red-400">
          {t.more(entered, planned)}
        </p>
      )}
      {entered > 0 && entered < planned && (
        <p role="status" className="mt-1 text-[13px] text-amber-800 dark:text-amber-300">
          {t.fewer(entered, planned)}
        </p>
      )}
      {is !== '' && !wrong && (
        <p role="status" className="mt-1 text-[13px]">
          {isThat(is)}
        </p>
      )}
      {wrong && (
        <p
          id={`${id}-wrong`}
          role={against || kept ? 'alert' : undefined}
          className="mt-1 text-[13px] text-red-700 dark:text-red-400"
        >
          {against
            ? against
            : kept
              ? t.keep(kept.label)
              : blank === 'CEPH-DISK' && isUnclear(value, keep)
                ? t.unclear(exampleDisk(keep))
                : t.wrong}
        </p>
      )}
    </div>
  );
}
