// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useT } from '../../i18n/index.ts';
import { goToElement } from '../../lib/focusField.ts';
import { toHash } from '../../lib/hashNav.ts';
import { useLoadedReads } from '../../store/loadedReads.ts';
import { useLibraryIndex } from '../../store/projectLibrary.ts';
import { Button } from '../ui/Button.tsx';

/** Servers read for the design wait there until somebody decides; said wherever they were read. */
export function Undecided({ onGo }: { onGo?: () => void }) {
  const t = useT().service.reads;
  const waiting = useLoadedReads(useLibraryIndex().activeId).filter((l) => !l.applied).length;
  if (waiting === 0) return null;
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border-l-4 border-accent-500 bg-accent-50 dark:bg-accent-500/10 px-4 py-3 text-sm">
      <p className="min-w-0 flex-1 basis-52">{t.undecided(waiting)}</p>
      <Button
        onClick={() => {
          onGo?.();
          goToElement(toHash({ view: 'wizard', step: 'servers' }), ['[data-section="inventory"]']);
        }}
      >
        {t.decide}
      </Button>
    </div>
  );
}
