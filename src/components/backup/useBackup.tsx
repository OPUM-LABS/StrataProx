// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { useT } from '../../i18n/index.ts';
import { unlock } from '../../lib/accessApi.ts';
import { backupState } from '../../lib/backupApi.ts';
import type { BackupState } from '../../lib/backupTypes.ts';
import { ServiceFailure } from '../../lib/serviceApi.ts';
import { ProofForm } from '../access/ProofForm.tsx';
import { FormWindow } from '../ui/FormWindow.tsx';

const BUSY_MS = 1500;

/** Does something and shows how it is afterwards. Whether it went well. */
export type Act = (run: () => Promise<unknown>, locks?: 'locked') => Promise<boolean>;

/**
 * The state of the backups and what is done with them. What is `locked` asks for password and code
 * first, and then does what was asked for.
 */
export function useBackup(may: boolean): {
  state: BackupState | null;
  error: string | null;
  dismiss: () => void;
  act: Act;
  reload: () => Promise<void>;
  /** The window that asks; to be drawn somewhere on the page. */
  asks: ReactNode;
} {
  const t = useT();
  const { failures, access } = t.service;
  const [state, setState] = useState<BackupState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [waiting, setWaiting] = useState<{
    run: () => Promise<unknown>;
    done: (ok: boolean) => void;
  } | null>(null);
  const why = useCallback(
    (e: unknown) => failures[e instanceof ServiceFailure ? e.code : 'offline'],
    [failures],
  );
  /** As it is now, also for what follows a step in the same breath: nobody proves it twice. */
  const open = useRef(false);
  const reload = useCallback(
    () =>
      backupState().then(
        (s) => {
          open.current = s.unlocked > 5;
          setState(s);
        },
        (e: unknown) => {
          setError(why(e));
        },
      ),
    [why],
  );
  useEffect(() => {
    if (may) void reload();
  }, [may, reload]);
  const busy = state?.working != null;
  useEffect(() => {
    if (!busy) return;
    const timer = window.setInterval(() => void reload(), BUSY_MS);
    return () => window.clearInterval(timer);
  }, [busy, reload]);

  const attempt = async (run: () => Promise<unknown>): Promise<boolean> => {
    setError(null);
    // So that the page shows what is under way, also when it answers only at its end.
    const soon = window.setTimeout(() => void reload(), 400);
    try {
      await run();
      return true;
    } catch (e) {
      // It locked itself meanwhile.
      if (e instanceof ServiceFailure && e.code === 'unlock')
        return new Promise((done) => setWaiting({ run, done }));
      setError(why(e));
      return false;
    } finally {
      window.clearTimeout(soon);
      await reload();
    }
  };
  const act: Act = (run, locks) =>
    locks && !open.current ? new Promise((done) => setWaiting({ run, done })) : attempt(run);

  const asks = waiting && (
    <FormWindow
      title={t.service.failures.unlock}
      onClose={() => {
        setWaiting(null);
        waiting.done(false);
      }}
    >
      <ProofForm
        action={access.unlock.action}
        onCancel={() => {
          setWaiting(null);
          waiting.done(false);
        }}
        onSubmit={async (proof) => {
          await unlock(proof);
          setWaiting(null);
          void attempt(waiting.run).then(waiting.done);
        }}
      />
    </FormWindow>
  );
  return { state, error, dismiss: () => setError(null), act, reload, asks };
}
