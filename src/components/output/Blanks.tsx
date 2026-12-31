import { useId } from 'react';
import { useT } from '../../i18n/index.ts';
import { blankValue, type Blank } from '../../lib/blanks.ts';
import { useBlanks } from '../../store/blanks.ts';
import { inputClass } from '../ui/Field.tsx';

/** The names only the servers know, entered once: every command of the repair then has them. */
export function Blanks({ of, scope }: { of: readonly Blank[]; scope: string }) {
  const t = useT().output.view.blanks;
  const given = useBlanks((s) => s.given);
  const [old, neu] = [given[`${scope} OLD-DISK`]?.trim(), given[`${scope} NEW-DISK`]?.trim()];
  return (
    <fieldset className="rounded-md border border-slate-300 px-3 py-2.5 dark:border-slate-700 print:hidden">
      <legend className="px-1 text-sm font-medium">{t.title}</legend>
      <div className="grid gap-x-4 gap-y-2 sm:grid-cols-2">
        {of.map((b) => (
          <OneBlank key={b} blank={b} at={`${scope} ${b}`} />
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

function OneBlank({ blank, at }: { blank: Blank; at: string }) {
  const t = useT().output.view.blanks;
  const id = useId();
  const value = useBlanks((s) => s.given[at] ?? '');
  const set = useBlanks((s) => s.set);
  const wrong = value.trim() !== '' && blankValue(value) === null;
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
      {wrong && (
        <p id={`${id}-wrong`} className="mt-1 text-[13px] text-red-700 dark:text-red-400">
          {t.wrong}
        </p>
      )}
    </div>
  );
}
