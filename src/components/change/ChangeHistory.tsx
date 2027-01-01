import { putBack } from '../../engine/putBack.ts';
import { CodeBlock } from '../ui/CodeBlock.tsx';
import { isUndone, leftKey, logLines } from '../../engine/changeLog.ts';
import { useDateLocale, useLocale, useT } from '../../i18n/index.ts';
import type { ChangeLog } from '../../model/schema.ts';
import { useProject } from '../../store/projectStore.ts';
import { changePlace } from '../../lib/filePlace.ts';
import { FilesAt } from '../files/FilesAt.tsx';
import { useProjectFiles } from '../files/useProjectFiles.ts';
import { Button } from '../ui/Button.tsx';
import { Field, inputClass } from '../ui/Field.tsx';
import { FormSection } from '../ui/FormSection.tsx';

const NONE: ChangeLog[] = [];

/** The finished changes of this cluster, the newest first, each with room for a note. */
export function ChangeHistory() {
  const servers = useProject((s) => s.servers);
  const history = useProject((s) => s.history ?? NONE);
  const setNote = useProject((s) => s.setHistoryNote);
  const points = useProject((s) => s.handover?.points);
  const setPoint = useProject((s) => s.setOpenPoint);
  const locale = useLocale();
  const dates = useDateLocale();
  const c = useT().projects.change.history;
  const files = useProjectFiles();
  if (history.length === 0) return null;
  const date = new Intl.DateTimeFormat(dates, { dateStyle: 'medium' });
  return (
    <FormSection id="change-history" title={c.title} question={c.text}>
      <ol className="flex flex-col divide-y divide-slate-200 dark:divide-slate-800">
        {history
          .map((h, i) => ({ h, i }))
          .reverse()
          .map(({ h, i }) => (
            <li key={`${h.startedAt} ${i}`} className="flex flex-col gap-2 py-3 first:pt-0">
              <p className="flex flex-wrap items-baseline gap-x-3 text-sm">
                <span className="font-mono text-xs text-slate-600 dark:text-slate-400">
                  {date.format(new Date(h.finishedAt))}
                </span>
                <span className="font-semibold">{h.name}</span>
              </p>
              <p className="text-sm text-slate-600 dark:text-slate-400">
                {logLines(
                  h,
                  locale,
                  putBack(h, servers) === true
                    ? { who: '', until: null, ...points?.[leftKey(h)], settled: true }
                    : points?.[leftKey(h)],
                ).join(' · ')}
              </p>
              {putBack(h, servers) === true && <p className="text-sm">{c.putBack}</p>}
              {putBack(h, servers) === false && points?.[leftKey(h)]?.settled && (
                <p className="text-sm font-medium">{c.notBack}</p>
              )}{' '}
              {/* prettier-ignore */}
              {!!h.left &&
                h.undo &&
                putBack(h, servers) !== true &&
                !points?.[leftKey(h)]?.settled && (
                  <CodeBlock title={c.undo} code={h.undo.join('\n')} />
                )}
              {/* What is still done on the servers, or was said to be settled by mistake. */}
              {(!!h.left || isUndone(h)) && putBack(h, servers) === null && (
                <Button
                  className="w-fit"
                  onClick={
                    () =>
                    setPoint(leftKey(h), { settled: points?.[leftKey(h)]?.settled ? undefined : new Date().toISOString() }) // prettier-ignore
                  }
                >
                  {points?.[leftKey(h)]?.settled ? c.notSettled : c.settled}
                  <span className="sr-only">: {h.name}</span>
                </Button>
              )}
              <Field label={c.note}>
                {(id) => (
                  <textarea
                    id={id}
                    rows={2}
                    maxLength={2000}
                    value={h.note}
                    placeholder={c.notePlaceholder}
                    onChange={(e) => setNote(i, e.target.value)}
                    className={inputClass}
                  />
                )}
              </Field>
              <FilesAt place={changePlace(h)} of={files} />
            </li>
          ))}
      </ol>
    </FormSection>
  );
}
