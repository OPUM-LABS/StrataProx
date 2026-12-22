import {
  ArrowLeft,
  ArrowRight,
  Factory,
  FileUp,
  LayoutTemplate,
  ServerCog,
  Waypoints,
  type LucideIcon,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useT } from '../../i18n/index.ts';
import { zodParser } from '../../lib/parsers.ts';
import type { StartWith } from '../../lib/routes.ts';
import type { Sample } from '../../model/samples.ts';
import { MetaSchema } from '../../model/schema.ts';
import { Button } from '../ui/Button.tsx';
import { Field, inputClass } from '../ui/Field.tsx';
import { CollectorInput, type CollectorText } from '../wizard/CollectorInput.tsx';
import { SampleList } from './SampleList.tsx';

const ICON: Record<StartWith | 'running', LucideIcon> = {
  new: Factory,
  existing: ServerCog,
  running: Waypoints,
  sample: LayoutTemplate,
  file: FileUp,
};
const ORDER = ['new', 'existing', 'running', 'sample', 'file'] as const;

const parseName = zodParser(MetaSchema.shape.name);

/**
 * How a project begins: what is there, then what that way needs, a name or a file. The first
 * page of someone new, and “New project” for everyone else.
 */
export function StartView({
  chosen,
  first,
  suggestedName,
  onChoose,
  onRunning,
  onCreate,
  onSample,
  onFiles,
  onBack,
}: {
  /** The way that was chosen, as in the address. */
  chosen: StartWith | undefined;
  /** Nobody has a project yet. */
  first: boolean;
  suggestedName: string;
  onChoose: (what: StartWith) => void;
  /** The import has a page of its own. */
  onRunning: () => void;
  onCreate: (mode: 'new' | 'existing', name: string) => void;
  onSample: (sample: Sample) => void;
  onFiles: (files: CollectorText[]) => void;
  onBack: () => void;
}) {
  const t = useT().projects.start;
  const next = useRef<HTMLElement>(null);
  useEffect(() => {
    // On a phone it is below the ways.
    if (chosen) next.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [chosen]);
  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1 basis-72">
          <h1 className="text-2xl font-semibold tracking-tight">{first ? t.welcome : t.title}</h1>
          <p className="mt-1 max-w-3xl text-sm text-slate-600 dark:text-slate-400">
            {first ? t.welcomeText : t.text}
          </p>
        </div>
        {!first && (
          <Button variant="ghost" icon={<ArrowLeft className="h-4 w-4" />} onClick={onBack}>
            {t.back}
          </Button>
        )}
      </header>

      <section aria-labelledby="start-what" className="flex flex-col gap-3">
        <h2 id="start-what" className="text-lg font-semibold">
          {t.question}
        </h2>
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {ORDER.map((what) => {
            const Icon = ICON[what];
            const active = what === chosen;
            return (
              <li key={what}>
                <button
                  type="button"
                  aria-pressed={what === 'running' ? undefined : active}
                  onClick={() => (what === 'running' ? onRunning() : onChoose(what))}
                  className={`flex h-full w-full cursor-pointer items-start gap-3 rounded-lg border p-4 text-left transition-colors hover:border-accent-500 focus-visible:outline-2 focus-visible:outline-accent-500 ${active ? 'border-accent-500 bg-accent-500/14' : 'border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900/60'}`}
                >
                  <Icon
                    className="mt-0.5 h-5 w-5 shrink-0 text-accent-700 dark:text-accent-400"
                    aria-hidden
                  />
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold">{t.ways[what].title}</span>
                    <span className="mt-0.5 block text-sm text-slate-600 dark:text-slate-400">
                      {t.ways[what].text}
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </section>

      {chosen && (
        <section
          ref={next}
          aria-labelledby="start-next"
          className="flex scroll-mb-6 flex-col gap-3 rounded-lg border border-accent-500 p-4"
        >
          <h2 id="start-next" className="text-lg font-semibold">
            {t.next[chosen].title}
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400">{t.next[chosen].text}</p>
          {(chosen === 'new' || chosen === 'existing') && (
            <NameForm
              key={chosen}
              suggested={suggestedName}
              label={t.next[chosen].go}
              onDone={(name) => onCreate(chosen, name)}
            />
          )}
          {chosen === 'sample' && <SampleList onPick={onSample} />}
          {chosen === 'file' && (
            <CollectorInput service={false} pasting={false} dropText={t.drop} onLoad={onFiles} />
          )}
        </section>
      )}
    </div>
  );
}

export function NameForm({
  suggested,
  label,
  onDone,
}: {
  suggested: string;
  /** Of the button. */
  label: string;
  onDone: (name: string) => void;
}) {
  const t = useT().projects.start;
  const [name, setName] = useState(suggested);
  const parsed = parseName(name);
  return (
    <form
      className="flex flex-wrap items-end gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (parsed.ok) onDone(parsed.value);
      }}
    >
      <Field label={t.name} hint={t.nameHint} className="min-w-0 flex-1 basis-64">
        {(id, hint) => (
          <input
            id={id}
            aria-describedby={hint}
            aria-invalid={!parsed.ok}
            value={name}
            autoFocus
            onFocus={(e) => e.target.select()}
            onChange={(e) => setName(e.target.value)}
            className={inputClass}
          />
        )}
      </Field>
      <Button
        type="submit"
        variant="primary"
        disabled={!parsed.ok}
        icon={<ArrowRight className="h-4 w-4" aria-hidden />}
      >
        {label}
      </Button>
    </form>
  );
}
