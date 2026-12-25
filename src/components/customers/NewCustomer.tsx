import { useState } from 'react';
import { useT } from '../../i18n/index.ts';
import { addCustomer } from '../../lib/customerApi.ts';
import { ServiceFailure } from '../../lib/serviceApi.ts';
import { Button } from '../ui/Button.tsx';
import { Field, inputClass } from '../ui/Field.tsx';

/** Asks for the name of a new customer; everything else is on their page. */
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
  const [error, setError] = useState<string | null>(null);
  return (
    <form
      className="flex flex-wrap items-end gap-3 rounded-lg border border-accent-500 p-4"
      onSubmit={(e) => {
        e.preventDefault();
        addCustomer(name.trim()).then(onDone, (x: unknown) =>
          setError(
            x instanceof ServiceFailure && x.code === 'known'
              ? c.known
              : t.service.failures[x instanceof ServiceFailure ? x.code : 'offline'],
          ),
        );
      }}
    >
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
      <Button type="submit" variant="primary" disabled={!name.trim()}>
        {c.create}
      </Button>
      <Button onClick={onCancel}>{c.cancel}</Button>
    </form>
  );
}
