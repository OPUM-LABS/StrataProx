// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useMemo } from 'react';
import { PackageCheck } from 'lucide-react';
import { money } from '../../engine/budget.ts';
import { useLocale, useT } from '../../i18n/index.ts';
import { arrivals } from '../../lib/ordered.ts';
import { integerParser, type ParseResult } from '../../lib/parsers.ts';
import { priceOf } from '../../lib/price.ts';
import { MAX_PRICE, type Sent } from '../../model/schema.ts';
import { useProject } from '../../store/projectStore.ts';
import { Button } from '../ui/Button.tsx';
import { FormSection } from '../ui/FormSection.tsx';
import { ValidatedInput } from '../ui/ValidatedInput.tsx';

const parsePrice = (text: string): ParseResult<number | null> =>
  text.trim() === '' ? { ok: true, value: null } : priceOf(text, MAX_PRICE);

/**
 * What of an order has arrived, and what it cost in the end. A dealer sends half of it, and one thing
 * at another price: until round 32 there was one tick for all of it.
 */
export function Arrivals({ sent }: { sent: Sent }) {
  const t = useT();
  const a = t.output.order.arrivals;
  const locale = useLocale();
  const set = useProject((s) => s.setArrived);
  const order = useProject((s) => s.config.order);
  const sum = useMemo(() => arrivals(sent, order?.prices), [sent, order]);
  const say = (n: number) => money(Math.round(n * 100) / 100, order?.currency ?? 'EUR', locale);
  const lines = Object.entries(sent);
  if (lines.length === 0) return null;
  return (
    <FormSection
      id="order-arrived"
      title={a.title}
      description={a.state(sum.pieces, sum.came)}
      startsFolded={sum.came === 0 && !sum.otherPrice}
    >
      <ul className="flex flex-col divide-y divide-slate-200 dark:divide-slate-800">
        {lines.map(([id, x]) => {
          const agreed = order?.prices?.[x.paid ?? ''];
          const came = Math.min(x.came ?? 0, x.count);
          return (
            <li key={id} className="flex flex-wrap items-start gap-x-4 gap-y-2 py-2 text-sm">
              <div className="min-w-0 flex-1 basis-64">
                <p>{`${x.count} × ${t.common.num(x.item)}`}</p>
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  {came >= x.count ? a.all : a.missing(x.count - came)}
                  {agreed !== undefined && ` · ${a.agreed(say(agreed))}`}
                </p>
              </div>
              <label className="flex items-center gap-2">
                <span>{a.came}</span>
                <ValidatedInput
                  value={came}
                  parse={integerParser(0, x.count)}
                  onCommit={(n) => set(id, { came: n })}
                  ariaLabel={`${a.came}: ${x.item}`}
                  className="w-20"
                />
              </label>
              <label className="flex items-center gap-2">
                <span>{a.cost}</span>
                <ValidatedInput
                  value={x.cost ?? null}
                  parse={parsePrice}
                  format={(n) => (n === null ? '' : String(n))}
                  onCommit={(n) => set(id, { cost: n ?? undefined })}
                  placeholder={agreed === undefined ? '' : String(agreed)}
                  ariaLabel={`${a.cost}: ${x.item}`}
                  className="w-28"
                />
              </label>
            </li>
          );
        })}
      </ul>
      {sum.came < sum.pieces && (
        <Button
          className="w-fit"
          icon={<PackageCheck className="h-4 w-4" aria-hidden />}
          onClick={() => lines.forEach(([id, x]) => set(id, { came: x.count }))}
        >
          {a.allCame}
        </Button>
      )}
      {sum.total > 0 && (
        <dl className="grid max-w-md grid-cols-[minmax(0,1fr)_auto] gap-x-6 gap-y-1 text-sm">
          {(
            [
              ...(sum.otherPrice ? [[a.agreedSum, sum.agreed] as const] : []),
              [a.sum, sum.total],
              [a.still, sum.still],
            ] as const
          ).map(([name, n]) => (
            <div key={name} className="contents">
              <dt>{name}</dt>
              <dd className="text-right font-mono tabular-nums">{say(n)}</dd>
            </div>
          ))}
        </dl>
      )}
      {sum.noPrice > 0 && (
        <p className="text-xs text-slate-600 dark:text-slate-400">{a.noPrice(sum.noPrice)}</p>
      )}
    </FormSection>
  );
}
