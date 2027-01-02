// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useMemo } from 'react';
import { judgeLook, type LookResult } from '../../engine/lookNow.ts';
import { useLocale } from '../../i18n/index.ts';
import { hasService } from '../../lib/service.ts';
import type { ServiceServer } from '../../lib/serviceTypes.ts';
import { useLook } from '../../store/look.ts';
import { useLibraryIndex } from '../../store/projectLibrary.ts';
import { useReading } from '../service/useReading.ts';

/** What the last live look found, in the language of the page; null = nobody looked yet. */
export function useLookResult(): LookResult | null {
  const { activeId } = useLibraryIndex();
  const { text } = useLook(activeId);
  const locale = useLocale();
  return useMemo(() => (text === null ? null : judgeLook(text, locale)), [text, locale]);
}

/** Whether StrataProx can look by itself, and over which connection. */
export function useLookWay(): {
  service: boolean;
  cluster: ServiceServer | undefined;
  others: ServiceServer[];
} {
  const { cluster, others } = useReading('state');
  return { service: hasService, cluster, others };
}
