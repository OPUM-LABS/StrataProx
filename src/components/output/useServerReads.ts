import { useCallback } from 'react';
import type { CheckLine } from '../../engine/verifyServers.ts';
import { useLocale } from '../../i18n/index.ts';
import { useLibraryIndex } from '../../store/projectLibrary.ts';
import { storeReads, type CollectorText } from '../../store/takeReads.ts';

/** Keeps collector files as the servers' newest read; for the project that is open now. */
export function useServerReads(): { load: (items: readonly CollectorText[]) => CheckLine[] } {
  const locale = useLocale();
  const { activeId } = useLibraryIndex();
  const load = useCallback(
    (items: readonly CollectorText[]) => storeReads(activeId, items, locale),
    [activeId, locale],
  );
  return { load };
}
