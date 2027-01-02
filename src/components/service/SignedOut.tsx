// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { signOut, useSigningOut } from '../../store/signOut.ts';
import { useEffect, useRef } from 'react';
import { useT } from '../../i18n/index.ts';
import { toLogin, useSignedOut } from '../../lib/service.ts';
import { useProjectSync } from '../../store/serviceProjects.ts';
import { Button } from '../ui/Button.tsx';

/**
 * Signed out while the page is open: the time is over, somebody removed them or invited them
 * again. Nothing reaches StrataProx any more, so nobody may go on working as if it did.
 */
export function SignedOut() {
  const t = useT().service.signedOut;
  const ref = useRef<HTMLDialogElement>(null);
  const looked = useSignedOut();
  const { status } = useProjectSync();
  const leaving = useSigningOut();
  const out = looked || status === 'signedOut';
  useEffect(() => {
    if (out && !ref.current?.open) ref.current?.showModal();
  }, [out]);
  if (!out) return null;
  return (
    <dialog
      ref={ref}
      // There is nothing behind it to go back to.
      onCancel={(e) => e.preventDefault()}
      aria-labelledby="signed-out"
      className="m-auto w-[min(28rem,calc(100vw-2rem))] rounded-xl border border-slate-200 bg-white p-5 text-slate-900 backdrop:bg-slate-950/70 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
    >
      <h2 id="signed-out" className="text-base font-semibold">
        {t.title}
      </h2>
      <p className="mt-2 text-sm">{t.text}</p>
      <div className="mt-4 flex flex-wrap gap-2">
        <Button variant="primary" onClick={toLogin}>
          {t.again}
        </Button>
        {/* On a computer others use as well. */}
        <Button disabled={leaving} onClick={() => void signOut()}>
          {t.clear}
        </Button>
      </div>
    </dialog>
  );
}
