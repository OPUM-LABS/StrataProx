// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { Plug } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { COLLECTOR_FILENAME } from '../../engine/collectorScript.ts';
import { planNetwork } from '../../engine/networkGenerator.ts';
import { checkCommand } from '../../engine/verifyServers.ts';
import { useLocale, useT } from '../../i18n/index.ts';
import { runningState } from '../../lib/operation.ts';
import type { Into } from '../../lib/pendingReads.ts';
import { goToPart } from '../../lib/places.ts';
import { hasService, isAdmin } from '../../lib/service.ts';
import { useMayEdit } from '../../store/useMayEdit.ts';
import { useLibraryIndex } from '../../store/projectLibrary.ts';
import { projectStore } from '../../store/projectStore.ts';
import { closeReadWindow, useReadWindow } from '../../store/readWindow.ts';
import { forgetOutcome, offerRead, useReadOutcome, type CollectorText } from '../../store/takeReads.ts'; // prettier-ignore
import { CheckLines } from '../output/CheckLines.tsx';
import { Button } from '../ui/Button.tsx';
import { CollectorSteps } from '../wizard/CollectorSteps.tsx';
import { ReadCluster } from './ReadCluster.tsx';
import { Undecided } from './Undecided.tsx';
import { useReading } from './useReading.ts';
import { useDismiss } from '../ui/useDismiss.ts';

/** Every other way to read the servers, over any page: connecting one, once, or by hand. */
export function ReadWindow() {
  const canEdit = useMayEdit();
  const into = useReadWindow();
  return into && canEdit ? <Window into={into} /> : null;
}

function Window({ into }: { into: Into }) {
  const T = useT();
  const t = T.service.reads;
  const locale = useLocale();
  const ref = useRef<HTMLDialogElement>(null);
  const dismiss = useDismiss(ref);
  const { activeId } = useLibraryIndex();
  const { cluster, known } = useReading(into);
  const outcome = useReadOutcome(activeId);
  // What was read before is not about what is done here.
  const [opened] = useState(() => Date.now());
  useEffect(() => ref.current?.showModal(), []);
  const command = useMemo(() => {
    if (into === 'design') return undefined;
    const { config } = runningState(projectStore.getState());
    return checkCommand(config, planNetwork(config), COLLECTOR_FILENAME);
  }, [into]);
  // For the project it was opened for, also when it is closed before a read has ended.
  const load = (items: CollectorText[]) => {
    forgetOutcome();
    offerRead(activeId, items, into, locale);
  };
  const fold = 'cursor-pointer font-medium';
  return (
    <dialog
      ref={ref}
      {...dismiss}
      onClose={closeReadWindow}
      aria-labelledby="read-window-title"
      className="m-auto w-[min(46rem,calc(100vw-2rem))] rounded-xl border border-slate-200 bg-white p-0 text-slate-900 backdrop:bg-slate-950/60 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
    >
      <div className="flex max-h-[calc(100vh-4rem)] flex-col gap-4 overflow-y-auto p-5 text-sm">
        <header>
          <h2 id="read-window-title" className="text-base font-semibold">
            {t.title}
          </h2>
          <p className="mt-1 text-slate-600 dark:text-slate-400">{t.text}</p>
        </header>
        {hasService && isAdmin && known && !cluster && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border-l-4 border-accent-500 bg-accent-50 dark:bg-accent-500/10 px-4 py-3">
            <p className="min-w-0 flex-1 basis-60">{t.connectText}</p>
            <Button
              variant="primary"
              icon={<Plug className="h-4 w-4" aria-hidden />}
              onClick={() => {
                ref.current?.close();
                goToPart('connected-servers');
              }}
            >
              {T.service.reading.connect}
            </Button>
          </div>
        )}
        {hasService && isAdmin && (
          <details>
            <summary className={fold}>{t.once}</summary>
            <div className="mt-3">
              <ReadCluster onLoad={load} />
            </div>
          </details>
        )}
        <details open={!hasService || !isAdmin}>
          <summary className={fold}>{t.byHand}</summary>
          <div className="mt-3">
            <CollectorSteps command={command} onLoad={load} />
          </div>
        </details>
        <div aria-live="polite" className="flex flex-col gap-3 empty:hidden">
          {outcome && outcome.at >= opened && <CheckLines lines={outcome.lines} />}
          {into === 'design' && <Undecided onGo={() => ref.current?.close()} />}
        </div>
        <footer className="flex justify-end">
          <Button variant="ghost" onClick={() => ref.current?.close()}>
            {t.close}
          </Button>
        </footer>
      </div>
    </dialog>
  );
}
