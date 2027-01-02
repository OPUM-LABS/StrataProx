// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { money } from '../../engine/budget.ts';
import { isCounted, type Fix } from '../../engine/fixes.ts';
import type { Finding } from '../../engine/rulesEngine.ts';
import { useLocale, useT, type Messages } from '../../i18n/index.ts';
import { useExpert } from '../../lib/expert.ts';
import { openPage } from '../../lib/hashNav.ts';
import { formatEuro } from '../../model/licensing.ts';
import { projectStore, useProject } from '../../store/projectStore.ts';
import { usePendingEdits } from '../change/usePendingEdits.ts';
import { Button } from '../ui/Button.tsx';
import { setFixed } from './fixed.ts';
import { SEVERITY_STYLE } from './severity.ts';

const titleOf = (fix: Fix, t: Messages): string =>
  isCounted(fix.id) && fix.count
    ? t.health.fix.counted[fix.id](...fix.count)
    : t.health.fix.titles[fix.id as keyof typeof t.health.fix.titles];

const intoView = (el: HTMLDivElement | null) => el?.scrollIntoView({ block: 'nearest' });

/** The solutions of a finding: what each brings with it, and the button that takes it over. */
export function FixPanel({ id, fixes }: { id: string; fixes: Fix[] }) {
  const t = useT();
  const f = t.health.fix;
  const open = useProject((s) => s.change !== undefined);
  const solve = useProject((s) => s.solve);
  const pending = usePendingEdits();
  const take = (fix: Fix) => {
    const title = titleOf(fix, t);
    const before = projectStore.getState().config;
    solve(fix.config, fix.asChange ? title : null);
    if (fix.asChange) {
      openPage({ view: 'change' });
    } else setFixed({ title, before, after: projectStore.getState().config });
  };
  return (
    // Opened at the end of a list, it would else be below the edge.
    <div id={id} ref={intoView} className="mt-3 flex flex-col gap-3">
      <h3 className="text-xs font-semibold">{f.title}</h3>
      {fixes.map((fix) => (
        <div
          key={fix.id}
          data-fix={fix.id}
          className="flex flex-col gap-2 rounded-md border border-slate-300 bg-white p-3 dark:border-slate-700 dark:bg-slate-900"
        >
          <p className="text-sm font-semibold">{titleOf(fix, t)}</p>
          {f.notes[fix.id] && <p className="text-xs">{f.notes[fix.id]}</p>}
          <Effect fix={fix} />
          {fix.asChange && !open && (
            <p className="text-xs text-slate-600 dark:text-slate-400">{f.planText}</p>
          )}
          {fix.asChange && !open && pending ? (
            // They would count as how the cluster runs already.
            <div className="flex flex-col items-start gap-2">
              <p className="text-xs">{f.pending}</p>
              <Button onClick={() => openPage({ view: 'change' })}>{f.toPending}</Button>
            </div>
          ) : (
            <div>
              <Button variant="primary" onClick={() => take(fix)}>
                {!fix.asChange ? f.apply : open ? f.add : f.plan}
                <span className="sr-only">: {titleOf(fix, t)}</span>
              </Button>
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

function Effect({ fix }: { fix: Fix }) {
  const t = useT();
  const f = t.health.fix;
  const locale = useLocale();
  const { from, to } = fix.perYear;
  const expert = useExpert();
  const facts = [
    expert ? '' : f.score(fix.score.from, fix.score.to),
    from === to ? '' : (to > from ? f.more : f.less)(formatEuro(Math.abs(to - from), locale)),
    fix.once && (fix.once.from !== fix.once.to || fix.once.missing + fix.once.before > 0) ? f.once(money(fix.once.from, fix.once.currency, locale), money(fix.once.to, fix.once.currency, locale), fix.once.missing, fix.once.before) : '', // prettier-ignore
    !fix.once && fix.buy.length > 0 && !fix.asChange ? f.noPrices : '',
  ].filter(Boolean);
  const parts = (list: Fix['buy']) => list.map((p) => `${p.count} × ${p.item}`).join('; ');
  const findings = (list: Finding[]) => (
    <ul className="flex flex-col gap-0.5">
      {list.map((x) => {
        const { icon: Icon, text } = SEVERITY_STYLE[x.severity];
        return (
          <li key={x.ruleId} className="flex items-start gap-1.5">
            <Icon
              className={`mt-0.5 h-3 w-3 shrink-0 ${text}`}
              aria-label={t.common.labels.severity[x.severity]}
            />
            <span className="min-w-0">{x.title}</span>
          </li>
        );
      })}
    </ul>
  );
  const rows = [
    { label: f.solves, show: fix.solved.length > 0, value: findings(fix.solved) },
    { label: f.adds, show: fix.added.length > 0, value: findings(fix.added) },
    { label: f.buy, show: fix.buy.length > 0, value: parts(fix.buy) },
    { label: f.spare, show: fix.spare.length > 0, value: parts(fix.spare) },
  ].filter((r) => r.show);
  return (
    <div className="flex flex-col gap-1.5 text-xs">
      {facts.length > 0 && <p className="font-medium tabular-nums">{facts.join(' · ')}</p>}
      {fix.left && fix.left !== 'critical' && <p>{f.left[fix.left]}</p>}
      {rows.length > 0 && (
        <dl className="flex flex-col gap-1.5">
          {rows.map((r) => (
            <div key={r.label}>
              <dt className="text-slate-600 dark:text-slate-400">{r.label}</dt>
              <dd className="wrap-anywhere">{r.value}</dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  );
}
