// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useState } from 'react';
import { useT } from '../../i18n/index.ts';
import { changePassword } from '../../lib/accessApi.ts';
import { Button } from '../ui/Button.tsx';
import { Field, inputClass } from '../ui/Field.tsx';
import { FormSection } from '../ui/FormSection.tsx';
import { ProofForm } from './ProofForm.tsx';

export function PasswordSection({ min, onChanged }: { min: number; onChanged: () => void }) {
  const { access, page } = useT().service;
  const t = access.password;
  const [open, setOpen] = useState(false);
  const [next, setNext] = useState('');
  const [repeat, setRepeat] = useState('');
  const close = () => {
    setOpen(false);
    setNext('');
    setRepeat('');
  };
  const field = (label: string, value: string, set: (v: string) => void) => (
    <Field label={label}>
      {(id) => (
        <input
          id={id}
          type="password"
          autoComplete="new-password"
          required
          minLength={min}
          value={value}
          onChange={(e) => set(e.target.value)}
          className={inputClass}
        />
      )}
    </Field>
  );
  return (
    <FormSection id="access-password" title={t.title} description={t.text}>
      {open ? (
        <ProofForm
          action={t.change}
          min={min}
          onCancel={close}
          onSubmit={async (proof) => {
            await changePassword(proof, next, repeat);
            close();
            onChanged();
          }}
        >
          <div className="grid gap-4 sm:grid-cols-2">
            {field(page.newPassword(min), next, setNext)}
            {field(page.repeat, repeat, setRepeat)}
          </div>
        </ProofForm>
      ) : (
        <div>
          <Button onClick={() => setOpen(true)}>{t.change}</Button>
        </div>
      )}
    </FormSection>
  );
}
