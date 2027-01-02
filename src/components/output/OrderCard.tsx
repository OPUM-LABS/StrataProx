// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { ShoppingCart } from 'lucide-react';
import { useMemo } from 'react';
import { billOfMaterials, toOrder } from '../../engine/billOfMaterials.ts';
import { useNetworkPlan } from '../../engine/useNetworkPlan.ts';
import { useLocale, useT } from '../../i18n/index.ts';
import { openPage } from '../../lib/hashNav.ts';
import { useProject } from '../../store/projectStore.ts';
import { Button } from '../ui/Button.tsx';
import { FormSection } from '../ui/FormSection.tsx';

/** The order list in one line, on the overview of the plan. */
export function OrderCard() {
  const locale = useLocale();
  const config = useProject((s) => s.config);
  const plan = useNetworkPlan();
  const t = useT();
  const o = t.output.order;
  const lines = useMemo(
    () => toOrder(billOfMaterials(config, plan, locale)),
    [config, plan, locale],
  );
  const open = lines.filter((l) => l.open).length;
  return (
    <FormSection id="plan-bom" title={t.engine.bom.title}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm">
          {o.count(lines.length)}
          {open > 0 && ` ${o.open(open)}.`}
        </p>
        <Button
          icon={<ShoppingCart className="h-4 w-4" aria-hidden />}
          onClick={() => {
            openPage({ view: 'output', tab: 'order' });
          }}
        >
          {o.show}
        </Button>
      </div>
    </FormSection>
  );
}
