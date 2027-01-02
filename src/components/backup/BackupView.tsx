// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useEffect, useState } from 'react';
import { useT } from '../../i18n/index.ts';
import type { RestoreDone } from '../../lib/backupTypes.ts';
import { setBackupPlan } from '../../lib/backupApi.ts';
import { hasService, isAdmin } from '../../lib/service.ts';
import { Banner } from '../ui/Banner.tsx';
import { FilesSection } from './FilesSection.tsx';
import { PassphraseSection } from './PassphraseSection.tsx';
import { OpenForm, RestoredPanel, RestorePanel } from './RestorePanel.tsx';
import { ScheduleSection } from './ScheduleSection.tsx';
import { TargetSection } from './TargetSection.tsx';
import { useBackup } from './useBackup.tsx';
import { useShown } from './useShown.ts';

/** The backup of StrataProx itself: for administrators of the self-hosted edition. */
export function BackupView() {
  const T = useT();
  const t = T.selfBackup;
  const may = hasService && isAdmin;
  const shown = useShown();
  const { state, error, dismiss, act, asks } = useBackup(may);
  const [done, setDone] = useState<string | null>(null);
  /** The one whose passphrase is asked for. */
  const [openName, setOpening] = useState<string | null>(null);
  const opening = state?.files.find((f) => f.name === openName && !f.damaged);
  const [restored, setRestored] = useState<RestoreDone | null>(null);
  const top = () => window.scrollTo({ top: 0 });
  // What went wrong stands at the top, also when the button was far below.
  useEffect(() => {
    if (error) window.scrollTo({ top: 0 });
  }, [error]);
  const said = (text: string) => {
    setDone(text);
    top();
  };
  const last = state?.last;
  const copy = state?.target?.last;
  const under = state?.working;
  const restore = restored ? (
    <RestoredPanel done={restored} onClose={() => setRestored(null)} />
  ) : state?.opened ? (
    <RestorePanel
      key={state.opened.name}
      view={state.opened}
      act={act}
      onDone={(d) => {
        setRestored(d);
        top();
      }}
    />
  ) : opening ? (
    <OpenForm key={opening.name} file={opening} act={act} onClose={() => setOpening(null)} />
  ) : null;
  const passphrase = state && (
    <PassphraseSection
      state={state}
      act={act}
      onDone={() => {
        // The first one is why somebody is here: with it, the nights begin.
        if (state.on || state.last !== null) return said(t.passphrase.done);
        const { at, keep, folder } = state;
        void act(() => setBackupPlan({ on: true, at, keep, folder }), 'locked').then((ok) =>
          said(ok ? t.passphrase.doneFirst(at) : t.passphrase.done),
        );
      }}
    />
  );
  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-4">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight">{t.title}</h1>
        <p className="mt-1 max-w-3xl text-sm text-slate-600 dark:text-slate-400">
          {!hasService ? T.service.access.onlyService : may ? t.intro : t.onlyAdmin}
        </p>
      </header>
      {asks}
      {error && <Banner tone="error" title={error} onDismiss={dismiss} />}
      {done && <Banner tone="success" title={done} onDismiss={() => setDone(null)} />}
      {may && !state && !error && <p className="text-sm">{t.loading}</p>}
      {state && (
        <>
          <p role="status" className="text-sm empty:hidden">
            {under && t.working[under]}
          </p>
          {state.on && last?.problem && (
            <Banner tone="warning" title={t.problem.last(shown.at(last.at))}>
              <p>{t.problems[last.problem]}</p>
              {last.detail && <p className="mt-1 font-mono text-xs break-all">{last.detail}</p>}
              <p className="mt-1">{t.problem.again}</p>
            </Banner>
          )}
          {copy?.problem && (
            <Banner tone="warning" title={t.problem.copy(shown.at(copy.at))}>
              <p>{t.problems[copy.problem]}</p>
              {copy.detail && <p className="mt-1 font-mono text-xs break-all">{copy.detail}</p>}
            </Banner>
          )}
          {/* One thing at a time: while something is restored, the rest would only distract. */}
          {restore ?? (
            <>
              {!state.passphraseSince && passphrase}
              <ScheduleSection
                key={`${state.on} ${state.at} ${state.folder} ${JSON.stringify(state.keep)}`}
                state={state}
                act={act}
                onDone={said}
              />
              <FilesSection
                state={state}
                act={act}
                onDone={said}
                onRestore={(f) => {
                  setDone(null);
                  dismiss();
                  setOpening(f.name);
                  top();
                }}
                onUploaded={(name) => {
                  setDone(null);
                  setOpening(name);
                  top();
                }}
              />
              <TargetSection
                state={state}
                act={act}
                onDone={said}
                onFetched={(name) => {
                  setDone(null);
                  setOpening(name);
                  top();
                }}
              />
              {state.passphraseSince && passphrase}
            </>
          )}
        </>
      )}
    </div>
  );
}
