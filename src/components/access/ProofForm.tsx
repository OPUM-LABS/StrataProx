// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useState, type ReactNode } from 'react';
import { useT } from '../../i18n/index.ts';
import type { Proof } from '../../lib/accessApi.ts';
import { me } from '../../lib/service.ts';
import { Field, inputClass } from '../ui/Field.tsx';
import { ChangeForm } from './ChangeForm.tsx';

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
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  return (
    <ChangeForm
      action={action}
      {...(min === undefined ? {} : { min })}
      onCancel={onCancel}
      onSubmit={() =>
        onSubmit({ password, code }).catch((x: unknown) => {
          // Whatever was wrong, the code may be spent.
          setCode('');
          throw x;
        })
      }
    >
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
    </ChangeForm>
  );
}
