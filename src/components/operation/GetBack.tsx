// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { ArrowRight } from 'lucide-react';
import { useMemo, type ReactNode } from 'react';
import { candidates, testedCount } from '../../engine/restoreTest.ts';
import { useDateLocale, useT } from '../../i18n/index.ts';
import { openPage, type Route } from '../../lib/hashNav.ts';
import { hasBackup } from '../../model/backupTargets.ts';
import { useShown } from '../../store/asItRuns.ts';
import { useProject } from '../../store/projectStore.ts';
import { Button } from '../ui/Button.tsx';
import { FormSection } from '../ui/FormSection.tsx';

const muted = 'text-slate-600 dark:text-slate-400';

/** The three ways back: a file or a VM, a test that it works, and the whole cluster. */
export function GetBack() {
  const T = useT();
  const t = T.guided.restore;
  const rebuild = T.projects.rebuild;
  const { config, servers } = useShown(true);
  const tests = useProject((s) => s.restoreTests);
  const list = useMemo(() => candidates(config, servers, tests), [config, servers, tests]);
  const open = tests?.open;
  return (
    <FormSection id="op-back" title={T.output.operation.getBack}>
      <ul className="flex flex-col divide-y divide-slate-200 text-sm dark:divide-slate-800">
        <Way
          title={T.trouble.back.title}
          text={T.trouble.back.intro}
          button={T.output.operation.choose}
          route={{ view: 'bring-back' }}
          primary={!open}
        />
        {hasBackup(config) && (
          <Way
            title={t.section}
            text={
              open
                ? t.running(`${open.name} (${open.guest})`)
                : list.length > 0
                  ? t.count(testedCount(list), list.length)
                  : t.noGuests
            }
            button={open ? t.goOn : t.start}
            route={{ view: 'restore-test' }}
            primary={open !== undefined}
          >
            <LastTests />
          </Way>
        )}
        <Way
          title={rebuild.title}
          text={rebuild.sectionText}
          button={T.output.operation.choose}
          route={{ view: 'rebuild' }}
        />
      </ul>
    </FormSection>
  );
}

function Way({
  title,
  text,
  button,
  route,
  primary = false,
  children,
}: {
  title: string;
  text: string;
  button: string;
  route: Route;
  primary?: boolean;
  children?: ReactNode;
}) {
  return (
    <li className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-2.5 first:pt-0 last:pb-0">
      <span className="min-w-0 flex-1 basis-72">
        <span className="block font-medium">{title}</span>
        <span className={`block ${muted}`}>{text}</span>
        {children}
      </span>
      <Button
        variant={primary ? 'primary' : 'secondary'}
        aria-label={`${title}: ${button}`}
        icon={<ArrowRight className="h-4 w-4" aria-hidden />}
        onClick={() => openPage(route)}
      >
        {button}
      </Button>
    </li>
  );
}

const SHOWN = 5;

/** The newest tests, how each ended and how long it took. */
function LastTests() {
  const t = useT().guided.restore;
  const dates = useDateLocale();
  const done = useProject((s) => s.restoreTests?.done);
  const last = (done ?? []).slice(-SHOWN).reverse();
  if (last.length === 0) return null;
  return (
    <details className="mt-1">
      <summary className="cursor-pointer font-medium">{t.lastTests}</summary>
      <ul className="mt-1 flex flex-col">
        {last.map((d, i) => (
          <li key={i} className="flex flex-wrap gap-x-3">
            <span>
              {d.name} ({d.guest})
            </span>
            <span className={d.result === 'ok' ? muted : 'text-red-700 dark:text-red-400'}>
              {[
                new Date(`${d.day}T12:00:00`).toLocaleDateString(dates, { dateStyle: 'medium' }),
                d.result === 'ok' ? t.ok : t.problem,
                d.minutes !== null && t.took(d.minutes),
                d.note,
              ]
                .filter(Boolean)
                .join(' · ')}
            </span>
          </li>
        ))}
      </ul>
    </details>
  );
}
