// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useMemo } from 'react';
import { serverViews, type ServerView } from '../../engine/serverView.ts';
import { useLocale } from '../../i18n/index.ts';
import { runningState } from '../../lib/operation.ts';
import { useRunning } from './useRunning.ts';

/** The cluster as it runs, server by server. */
export function useServerViews(): ServerView[] {
  const known = useRunning();
  const locale = useLocale();
  return useMemo(() => {
    const now = runningState(known);
    return serverViews(now.config, now.servers, locale, known);
  }, [known, locale]);
}
