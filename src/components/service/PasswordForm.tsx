// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useId, useState, type ReactNode } from 'react';
import { useT } from '../../i18n/index.ts';
import { ServiceFailure } from '../../lib/serviceApi.ts';
import { Button } from '../ui/Button.tsx';
import { inputClass } from '../ui/Field.tsx';
import { InlineCode } from '../ui/InlineCode.tsx';

/**
 * Asks for the root password of a server, for one connection: it is kept nowhere, and not in the
 * page either once it was used.
 */
export function PasswordForm({
  action,
  onSubmit,
  children,
  more,
  label,
  wrong,
}: {
  /** Of the button. */
  action: string;
  /** Gives back what the server printed when it did not work out there. */
  onSubmit: (password: string) => Promise<string | null>;
  /** Above the password. */
  children?: ReactNode;
  /** Other buttons. */
  more?: ReactNode;
  /** Of the password, when it is not that of root. */
  label?: string;
  /** What to say when it is not taken. */
  wrong?: string;
}) {
  const t = useT().service;
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** Somebody stopped it: that is no error. */
  const [stopped, setStopped] = useState(false);
  const [output, setOutput] = useState<string | null>(null);
  const id = useId();
  const submit = async () => {
    setBusy(true);
    setError(null);
    setStopped(false);
    setOutput(null);
    try {
      setOutput(await onSubmit(password));
    } catch (e) {
      const code = e instanceof ServiceFailure ? e.code : 'offline';
      if (code === 'stopped') setStopped(true);
      else setError(code === 'password' && wrong ? wrong : t.failures[code]);
    } finally {
      setPassword('');
      setBusy(false);
    }
  };
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      {children}
      <div className="flex flex-wrap items-end gap-2">
        <div className="flex flex-col gap-1">
          <label htmlFor={id} className="text-sm">
            {label ?? t.deploy.servers.password.label}
          </label>
          <input
            id={id}
            type="password"
            autoComplete="off"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className={`${inputClass} max-w-xs`}
          />
        </div>
        <Button type="submit" variant="primary" busy={busy} disabled={busy || password === ''}>
          {action}
        </Button>
        {more}
      </div>
      {stopped && (
        <p role="status" className="text-sm">
          {t.failures.stopped}
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm text-red-700 dark:text-red-400">
          <InlineCode text={error} />
        </p>
      )}
      {output !== null && (
        <div role="alert" className="flex flex-col gap-1">
          <p className="text-sm text-red-700 dark:text-red-400">{t.reading.printed}</p>
          <pre className="max-h-60 overflow-auto rounded-md bg-slate-100 px-3 py-2 font-mono text-xs whitespace-pre-wrap dark:bg-slate-800/60">
            {output}
          </pre>
        </div>
      )}
    </form>
  );
}
