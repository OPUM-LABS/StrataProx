import { hasBackup } from '../../model/backupTargets.ts';
import { useShown } from '../../store/asItRuns.ts';
import { ArrowRight } from 'lucide-react';
import { useMemo } from 'react';
import { candidates, testedCount } from '../../engine/restoreTest.ts';
import { useDateLocale, useT } from '../../i18n/index.ts';
import { openPage } from '../../lib/hashNav.ts';
import { useProject } from '../../store/projectStore.ts';
import { Button } from '../ui/Button.tsx';
import { FormSection } from '../ui/FormSection.tsx';

const SHOWN = 5;

/** Which guests have come back in a test, and the way to the next one. */
export function RestoreTestPanel() {
  const t = useT().guided.restore;
  const dates = useDateLocale();
  const { config, servers } = useShown(true);
  const tests = useProject((s) => s.restoreTests);
  const list = useMemo(() => candidates(config, servers, tests), [config, servers, tests]);
  if (!hasBackup(config)) return null;
  const last = (tests?.done ?? []).slice(-SHOWN).reverse();
  const open = tests?.open;
  return (
    <FormSection id="op-restore" title={t.section} description={t.sectionText}>
      <p className="text-sm">
        {list.length > 0 ? t.count(testedCount(list), list.length) : t.noGuests}
      </p>
      {last.length > 0 && (
        <div>
          <h3 className="text-sm font-semibold">{t.lastTests}</h3>
          <ul className="flex flex-col divide-y divide-slate-200 text-sm dark:divide-slate-800">
            {last.map((d, i) => (
              <li key={i} className="flex flex-wrap justify-between gap-x-4 py-1.5">
                <span>
                  {d.name} ({d.guest})
                </span>
                <span
                  className={
                    d.result === 'ok'
                      ? 'text-slate-600 dark:text-slate-400'
                      : 'text-red-700 dark:text-red-400'
                  }
                >
                  {[
                    new Date(`${d.day}T12:00:00`).toLocaleDateString(dates),
                    d.result === 'ok' ? t.ok : t.problem,
                    d.minutes !== null && t.took(d.minutes),
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {open && <p className="text-sm font-medium">{t.running(`${open.name} (${open.guest})`)}</p>}
      <div>
        <Button
          variant={open ? 'primary' : 'secondary'}
          icon={<ArrowRight className="h-4 w-4" aria-hidden />}
          onClick={() => openPage({ view: 'restore-test' })}
        >
          {open ? t.goOn : t.start}
        </Button>
      </div>
    </FormSection>
  );
}
