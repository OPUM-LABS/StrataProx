// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useMemo } from 'react';
import { PackageCheck } from 'lucide-react';
import { taskAgainst } from '../../engine/taskAgainst.ts';
import { useDateLocale, useLocale, useT } from '../../i18n/index.ts';
import { toHash } from '../../lib/hashNav.ts';
import { money } from '../../engine/budget.ts';
import { toOrder } from '../../engine/billOfMaterials.ts';
import { arrivals, arrivedKey, costOf, onTheWay, sentOf } from '../../lib/ordered.ts';
import { orderOfChange } from '../../lib/orderOfChange.ts';
import { useProject } from '../../store/projectStore.ts';
import { Button } from '../ui/Button.tsx';
import { FormSection } from '../ui/FormSection.tsx';

/**
 * What belongs to ordering and to no design: disks the last read calls ill, and what was ordered for a
 * change that was cancelled. Until round 30 the page said “Nothing to order” beside both.
 */
export function OrderAside() {
  const { aside: o, arrivals: arr } = useT().output.order;
  const locale = useLocale();
  const dates = useDateLocale();
  const project = useProject((s) => s);
  const settle = useProject((s) => s.setOpenPoint);
  const ill = useMemo(
    () => (project.config.meta.running || project.deployed?.complete ? taskAgainst('operate.disk-health', project, 0, locale) : []), // prettier-ignore
    [project, locale],
  );
  const sent = onTheWay(project);
  // A change that is about something else took it over: it is none of its parts.
  const { change, config } = project;
  const other = change?.sent && change.sentFor && !sentOf(change, toOrder(orderOfChange(change, project, locale))) ? change : undefined; // prettier-ignore
  const prices = config.order?.prices;
  const list = (of: NonNullable<(typeof sent)[number]['sent']>) => {
    const all = Object.entries(of);
    const cost = costOf(
      all.map(([, x]) => x),
      prices,
    );
    const sums = arrivals(of, prices);
    return (
      <>
        <ul className="mt-1 list-disc pl-5">
          {all.map(([id, x]) => (
            <li key={id}>{`${x.count} × ${x.item}`}</li>
          ))}
        </ul>
        {cost > 0 && (
          <p className="mt-1 font-medium">
            {o.cost(money(Math.round(cost * 100) / 100, config.order?.currency ?? 'EUR', locale))}
            {sums.noPrice > 0 && ` ${arr.noPrice(sums.noPrice)}`}
          </p>
        )}
      </>
    );
  };
  if (ill.length + sent.length === 0 && !other) return null;
  return (
    <FormSection id="order-aside" title={o.title}>
      {ill.length > 0 && (
        <div className="text-sm">
          <p>{o.disks}</p>
          <ul className="mt-1 list-disc pl-5">
            {ill.map((x) => (
              <li key={x}>{x}</li>
            ))}
          </ul>
          <a
            href={toHash({ view: 'change' })}
            className="mt-1 inline-block font-medium text-accent-700 underline underline-offset-2 dark:text-accent-400"
          >
            {o.replace}
          </a>
        </div>
      )}
      {other && (
        <div className="text-sm">
          <p>{o.sentFor(other.sentFor!)}</p>
          {list(other.sent!)}
        </div>
      )}
      {sent.map((h) => (
        <div key={h.startedAt} className="text-sm">
          <p>
            {h.sentFor
              ? o.sentFor(h.sentFor)
              : o.sent(
                  h.name,
                  new Date(h.finishedAt).toLocaleDateString(dates, { dateStyle: 'medium' }),
                )}
          </p>
          {list(h.sent!)}
          <Button
            className="mt-2"
            icon={<PackageCheck className="h-4 w-4" aria-hidden />}
            onClick={() => settle(arrivedKey(h), { settled: new Date().toISOString() })}
          >
            {o.settled}
          </Button>
        </div>
      ))}
    </FormSection>
  );
}
