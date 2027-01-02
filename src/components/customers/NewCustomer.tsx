// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useEffect, useState } from 'react';
import { useT } from '../../i18n/index.ts';
import { addCustomer, nextCustomerNumber } from '../../lib/customerApi.ts';
import { isNumber } from '../../lib/ownNumbers.ts';
import { ServiceFailure } from '../../lib/serviceApi.ts';
import { Button } from '../ui/Button.tsx';
import { Field, inputClass } from '../ui/Field.tsx';
import { NumberField } from './NumberField.tsx';

/** Asks for the name and the number of a new customer; everything else is on their page. */
export function NewCustomer({
  onDone,
  onCancel,
}: {
  onDone: (id: string) => void;
  onCancel: () => void;
}) {
  const t = useT();
  const c = t.projects.customers;
  const [name, setName] = useState('');
  /** The next free one, until another is typed. */
  const [next, setNext] = useState('');
  const [typed, setTyped] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [numberError, setNumberError] = useState<string | null>(null);
  useEffect(() => {
    // Without an answer StrataProx gives it one when the customer is added.
    void nextCustomerNumber().then(setNext, () => undefined);
  }, []);
  const number = (typed ?? next).trim();
  return (
    <form
      className="flex flex-col gap-3 rounded-lg border border-accent-500 p-4"
      onSubmit={(e) => {
        e.preventDefault();
        // One nobody typed: it can be taken since, and then the next one is as good.
        addCustomer(name.trim(), typed === null ? '' : number).then(onDone, (x: unknown) => {
          const code = x instanceof ServiceFailure ? x.code : 'offline';
          if (code === 'numberKnown') setNumberError(t.service.failures[code]);
          else setError(code === 'known' ? c.known : t.service.failures[code]);
        });
      }}
    >
      <div className="flex flex-wrap items-start gap-3">
        <Field label={c.name} hint={error ?? c.nameHint} className="min-w-0 flex-1 basis-72">
          {(id, hint) => (
            <input
              id={id}
              aria-describedby={hint}
              aria-invalid={error !== null || undefined}
              value={name}
              autoFocus
              required
              maxLength={80}
              onChange={(e) => {
                setName(e.target.value);
                setError(null);
              }}
              className={inputClass}
            />
          )}
        </Field>
        <NumberField
          kind="customers"
          value={typed ?? next}
          error={numberError}
          onChange={(v) => {
            setTyped(v);
            setNumberError(null);
          }}
        />
      </div>
      <div className="flex flex-wrap gap-2">
        <Button
          type="submit"
          variant="primary"
          disabled={!name.trim() || (number !== '' && !isNumber(number))}
        >
          {c.create}
        </Button>
        <Button onClick={onCancel}>{c.cancel}</Button>
      </div>
    </form>
  );
}
