// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { Lock, LockOpen } from 'lucide-react';
import { useEffect, useState, type ComponentProps } from 'react';
import { useT } from '../../i18n/index.ts';
import { AccessFailure, lock, unlock } from '../../lib/accessApi.ts';
import { Button } from '../ui/Button.tsx';
import { ChangeForm } from './ChangeForm.tsx';
import { ProofForm } from './ProofForm.tsx';

/** Whether people and the certificate can be changed without being asked again. */
export interface Unlocking {
  open: boolean;
  minutes: number;
  /** Asks the service how it is now; done once the page shows it. */
  refresh: () => Promise<void>;
}

/**
 * A change that needs the unlocked session: while it is locked, password and code are asked
 * first, and what was typed for the change is kept by whoever draws this.
 */
export function UnlockedForm({
  unlocking,
  ...form
}: { unlocking: Unlocking } & ComponentProps<typeof ChangeForm>) {
  const t = useT().service.access.unlock;
  if (!unlocking.open)
    return (
      <ProofForm
        action={t.action}
        onCancel={form.onCancel}
        onSubmit={async (proof) => {
          await unlock(proof);
          await unlocking.refresh();
        }}
      >
        <p className="text-sm">{t.text(unlocking.minutes)}</p>
      </ProofForm>
    );
  return (
    <ChangeForm
      {...form}
      onSubmit={() =>
        form.onSubmit().catch(async (e: unknown) => {
          // It locked itself meanwhile: ask again instead of only saying so.
          if (e instanceof AccessFailure && e.problem.error === 'unlock')
            return unlocking.refresh();
          throw e;
        })
      }
    />
  );
}

/** Shown while unlocked: how long still, and the way to lock it at once. */
export function UnlockBar({
  until,
  onLocked,
}: {
  /** By the clock of this browser. */
  until: number;
  onLocked: () => void;
}) {
  const t = useT().service.access.unlock;
  const [now, setNow] = useState(() => Date.now());
  const left = Math.max(0, Math.ceil((until - now) / 1000));
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  useEffect(() => {
    if (left === 0) onLocked();
  }, [left, onLocked]);
  const time = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
  return (
    <div className="sticky top-[calc(var(--header-h,4rem)+var(--guide-h,0px)+0.5rem)] z-[16] flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-md border border-accent-500 bg-white px-4 py-2 text-sm dark:bg-slate-950">
      <p className="flex min-w-0 flex-1 basis-64 items-start gap-2">
        <LockOpen
          aria-hidden
          className="mt-0.5 h-4 w-4 shrink-0 text-accent-700 dark:text-accent-400"
        />
        <span>
          <span className="font-medium">{t.open}</span>{' '}
          <span className="tabular-nums">{t.left(time)}</span>
        </span>
      </p>
      <Button
        icon={<Lock className="h-4 w-4" aria-hidden />}
        onClick={() => void lock().finally(onLocked)}
      >
        {t.lock}
      </Button>
    </div>
  );
}
