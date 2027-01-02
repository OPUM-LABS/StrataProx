// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useMemo } from 'react';
import { fixesFor, mayHaveFix, type Fix } from '../../engine/fixes.ts';
import type { Finding } from '../../engine/rulesEngine.ts';
import { useLocale } from '../../i18n/index.ts';
import { useProject } from '../../store/projectStore.ts';

const NONE: Fix[] = [];

/** The solutions of a finding in the open project. */
export function useFixes(finding: Finding): Fix[] {
  const config = useProject((s) => s.config);
  const servers = useProject((s) => s.servers);
  const guests = useProject((s) => s.guests);
  const riskAcceptances = useProject((s) => s.riskAcceptances);
  const locale = useLocale();
  return useMemo(
    () =>
      mayHaveFix(finding)
        ? fixesFor(
            { config, servers, guests, riskAcceptances, checklistState: {} },
            finding,
            locale,
          )
        : NONE,
    [config, servers, guests, riskAcceptances, finding, locale],
  );
}
