import { useMemo } from 'react';
import { changePicture } from '../../engine/changePicture.ts';
import { useLocale, useT } from '../../i18n/index.ts';
import { useProject } from '../../store/projectStore.ts';
import { Button } from '../ui/Button.tsx';
import { FormWindow } from '../ui/FormWindow.tsx';

/** So many settings are named. */
const TOLD = 4;

/**
 * Somebody edited the design of a cluster that is set up: nothing has changed yet, and first it is
 * asked what the edit is.
 */
export function HeldEdit() {
  const T = useT();
  const t = T.projects.change;
  const locale = useLocale();
  const held = useProject((s) => s.held);
  const config = useProject((s) => s.config);
  const answer = useProject((s) => s.answerHeld);
  const facts = useMemo(
    () => (held ? changePicture(config, held.edit(config), [], {}, locale).facts : []),
    [held, config, locale],
  );
  if (!held) return null;
  // What it changes says more than that something was edited.
  const first = facts[0];
  const full = first ? `${first.label}: ${first.to ?? '–'}` : t.editsName;
  const name = full.length > 80 ? `${full.slice(0, 78)} …` : full;
  return (
    <FormWindow title={t.held.title} onClose={() => answer('leave')}>
      <div className="flex flex-col gap-4 text-sm">
        {facts.length > 0 && (
          <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1">
            {facts.slice(0, TOLD).map((f) => (
              <div key={`${f.group} ${f.label}`} className="contents">
                <dt className="text-slate-600 dark:text-slate-400">{f.label}</dt>
                <dd className="font-medium wrap-anywhere">
                  {f.from ?? '–'} → {f.to ?? '–'}
                </dd>
              </div>
            ))}
          </dl>
        )}
        {facts.length > TOLD && <p>{T.projects.whatChanged.more(facts.length - TOLD)}</p>}
        <p>{t.held.text}</p>
        <div className="flex flex-wrap gap-2">
          <Button variant="primary" onClick={() => answer('change', name)}>
            {t.held.change}
          </Button>
          <Button onClick={() => answer('runs')}>{t.editsAccept}</Button>
          <Button variant="ghost" onClick={() => answer('leave')}>
            {t.held.leave}
          </Button>
        </div>
        <p className="text-slate-600 dark:text-slate-400">{t.held.runs}</p>
      </div>
    </FormWindow>
  );
}
