// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { putInAgain } from '../../engine/putBack.ts';
import { CodeBlock } from '../ui/CodeBlock.tsx';
import { isUndone, leftKey, leftStand, logLines } from '../../engine/changeLog.ts';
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
  const handover = useProject((s) => s.handover);
  const config = useProject((s) => s.config);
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
          .map(({ h, i }) => ({
            h,
            i,
            stand: leftStand(h, { servers, handover, history, config }),
          }))
          .map(({ h, i, stand }) => (
            <li key={`${h.startedAt} ${i}`} className="flex flex-col gap-2 py-3 first:pt-0">
              <p className="flex flex-wrap items-baseline gap-x-3 text-sm">
                <span className="font-mono text-xs text-slate-600 dark:text-slate-400">
                  {date.format(new Date(h.finishedAt))}
                </span>
                <span className="font-semibold">{h.name}</span>
              </p>
              <p className="text-sm text-slate-600 dark:text-slate-400">
                {logLines(h, locale, { servers, handover, history, config }).join(' · ')}
              </p>
              {stand === 'back' && <p className="text-sm">{h.replaced ? c.putBack : c.asBefore}</p>}
              {stand === 'out' && (
                <p className="text-sm font-medium">{h.replaced ? c.notBack : c.notAsBefore}</p>
              )}
              {h.left !== undefined &&
                (stand === 'out' || stand === 'open') &&
                (h.undo ?? putInAgain(h, servers)).length > 0 && ( // prettier-ignore
                  <CodeBlock title={c.undo} code={(h.undo ?? putInAgain(h, servers)).join('\n')} />
                )}
              {/* What is still done on the servers, or was said to be settled by mistake. */}
              {(!!h.left || isUndone(h)) && (stand === 'settled' || stand === 'open') && (
                <Button
                  className="w-fit"
                  onClick={
                    () =>
                    setPoint(leftKey(h), { settled: stand === 'settled' ? undefined : new Date().toISOString() }) // prettier-ignore
                  }
                >
                  {stand === 'settled' ? c.notSettled : c.settled}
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
