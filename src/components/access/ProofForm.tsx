import { useState, type FormEvent, type ReactNode } from 'react';
import { useT } from '../../i18n/index.ts';
import type { Proof } from '../../lib/accessApi.ts';
import { me } from '../../lib/service.ts';
import { Button } from '../ui/Button.tsx';
import { Field, inputClass } from '../ui/Field.tsx';
import { useAccessError } from './useAccessError.ts';

/**
 * Password and code once more, before a change of the login: an open browser alone must not be
 * enough for it. `children` = what else the change asks for.
 */
export function ProofForm({
  action,
  min,
  onSubmit,
  onCancel,
  first,
  children,
}: {
  /** Of the button. */
  action: string;
  /** The least characters of a new password, if one is asked for. */
  min?: number;
  /** Throws an `AccessFailure`. */
  onSubmit: (proof: Proof) => Promise<void>;
  onCancel: () => void;
  /** Asked before password and code. */
  first?: ReactNode;
  children?: ReactNode;
}) {
  const t = useT().service.access.proof;
  const why = useAccessError(min);
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    onSubmit({ password, code })
      .catch((x: unknown) => {
        setError(why(x));
        // Whatever was wrong, the code may be spent.
        setCode('');
      })
      .finally(() => setBusy(false));
  };
  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      {/* So that a password manager knows which entry it is. */}
      <input type="hidden" name="username" value={me.name} autoComplete="username" />
      {first}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t.password}>
          {(id) => (
            <input
              id={id}
              type="password"
              autoComplete="current-password"
              required
              autoFocus={!first}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className={inputClass}
            />
          )}
        </Field>
        <Field label={t.code} hint={t.codeHint}>
          {(id, hint) => (
            <input
              id={id}
              aria-describedby={hint}
              autoComplete="one-time-code"
              spellCheck={false}
              required
              maxLength={24}
              value={code}
              onChange={(e) => setCode(e.target.value)}
              className={`${inputClass} font-mono`}
            />
          )}
        </Field>
      </div>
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
