// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useState, type FormEvent, type ReactNode } from 'react';
import { useT } from '../../i18n/index.ts';
import { Button } from '../ui/Button.tsx';
import { useAccessError } from './useAccessError.ts';

/** One change on the page “Settings”: what it asks for, its button, and what went wrong. */
export function ChangeForm({
  action,
  min,
  onSubmit,
  onCancel,
  children,
}: {
  /** Of the button. */
  action: string;
  /** The least characters of a new password, if one is asked for. */
  min?: number;
  /** Throws an `AccessFailure`. */
  onSubmit: () => Promise<void>;
  onCancel: () => void;
  children?: ReactNode;
}) {
  const t = useT().service.access.proof;
  const why = useAccessError(min);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    onSubmit()
      .catch((x: unknown) => setError(why(x)))
      .finally(() => setBusy(false));
  };
  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      {children}
      {error && (
        <p role="alert" className="text-sm text-red-700 dark:text-red-400">
          {error}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant="primary" busy={busy} disabled={busy}>
          {action}
        </Button>
        <Button type="button" variant="ghost" onClick={onCancel}>
          {t.cancel}
        </Button>
      </div>
    </form>
  );
}
