// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useMemo } from 'react';
import { billOfMaterials, toOrder } from '../../engine/billOfMaterials.ts';
import { useNetworkPlan } from '../../engine/useNetworkPlan.ts';
import { useLocale } from '../../i18n/index.ts';
import { orderState } from '../../lib/ordered.ts';
import { useProject } from '../../store/projectStore.ts';

/** What has to be ordered, and whether somebody has said that it is. */
export function useOrdered() {
  const locale = useLocale();
  const config = useProject((s) => s.config);
  const ticks = useProject((s) => s.checklistState);
  const plan = useNetworkPlan();
  const wanted = useMemo(
    () => toOrder(billOfMaterials(config, plan, locale, { prices: false })),
    [config, plan, locale],
  );
  return { wanted, ordered: orderState(wanted, config.order ?? {}, ticks).ordered };
}
