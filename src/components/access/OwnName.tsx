// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useState } from 'react';
import { useT } from '../../i18n/index.ts';
import { setOwnName } from '../../lib/accessApi.ts';
import { Button } from '../ui/Button.tsx';
import { Field, inputClass } from '../ui/Field.tsx';
import { FormSection } from '../ui/FormSection.tsx';
import { useAccessError } from './useAccessError.ts';

/** What the first account is called, so that not everything it does stands under “admin”. */
export function OwnName({ shown, onChanged }: { shown: string; onChanged: () => void }) {
  const t = useT().service.access.users;
  const why = useAccessError();
  const [name, setName] = useState(shown);
  const [error, setError] = useState<string | null>(null);
  return (
    <FormSection id="access-name" title={t.own.title} description={t.own.text}>
      <form
        className="flex flex-wrap items-end gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          setOwnName(name.trim()).then(onChanged, (x: unknown) => setError(why(x)));
        }}
      >
        <Field label={t.name} className="w-72 max-w-full">
          {(id) => (
            <input
              id={id}
              value={name}
              maxLength={40}
              autoComplete="off"
              onChange={(e) => {
                setName(e.target.value);
                setError(null);
              }}
              className={inputClass}
            />
          )}
        </Field>
        <Button type="submit" disabled={name.trim() === shown}>
          {t.own.save}
        </Button>
      </form>
      {error && (
        <p role="alert" className="text-sm text-red-700 dark:text-red-400">
          {error}
        </p>
      )}
    </FormSection>
  );
}
