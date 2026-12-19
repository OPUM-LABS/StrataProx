import { ShoppingCart } from 'lucide-react';
import { useMemo } from 'react';
import { BOM_GROUPS, billOfMaterials, bomCsv } from '../../engine/billOfMaterials.ts';
import { useNetworkPlan } from '../../engine/useNetworkPlan.ts';
import { useLocale, useT } from '../../i18n/index.ts';
import { downloadText } from '../../lib/download.ts';
import { useProject } from '../../store/projectStore.ts';
import { Button } from '../ui/Button.tsx';
import { FormSection } from '../ui/FormSection.tsx';

/** The bill of materials in the overview: counts and reasons, grouped, with a CSV download. */
export function BomCard() {
  const locale = useLocale();
  const config = useProject((s) => s.config);
  const plan = useNetworkPlan();
  const t = useT().engine.bom;
  const lines = useMemo(() => billOfMaterials(config, plan, locale), [config, plan, locale]);

  return (
    <FormSection
      id="plan-bom"
      title={t.title}
      description={t.intro}
      aside={
        <Button
          icon={<ShoppingCart className="h-4 w-4" />}
          onClick={() =>
            downloadText('strataprox-bill-of-materials.csv', bomCsv(lines, locale), 'text/csv')
          }
        >
          {t.download}
        </Button>
      }
    >
      <table className="w-full text-sm">
        <thead className="sr-only">
          <tr>
            <th scope="col">{t.colCount}</th>
            <th scope="col">{t.colItem}</th>
            <th scope="col">{t.colReason}</th>
          </tr>
        </thead>
        {BOM_GROUPS.map((g) => {
          const rows = lines.filter((l) => l.group === g);
          if (rows.length === 0) return null;
          return (
            <tbody key={g}>
              <tr>
                <th
                  scope="colgroup"
                  colSpan={3}
                  className="pt-3 pb-1 text-left text-xs font-semibold tracking-wide text-slate-500 uppercase first:pt-0 dark:text-slate-400"
                >
                  {t.groups[g]}
                </th>
              </tr>
              {rows.map((l) => (
                <tr
                  key={l.id}
                  className="border-t border-slate-100 align-top dark:border-slate-800"
                >
                  <td className="w-12 py-1.5 pr-3 text-right font-mono tabular-nums">{l.count}×</td>
                  <td className="py-1.5 pr-3">{l.item}</td>
                  <td className="py-1.5 text-xs text-slate-600 dark:text-slate-400">{l.reason}</td>
                </tr>
              ))}
            </tbody>
          );
        })}
      </table>
    </FormSection>
  );
}
