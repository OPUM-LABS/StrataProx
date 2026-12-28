import { useState } from 'react';
import { useT } from '../../i18n/index.ts';
import { customerLabel } from '../../lib/rightsText.ts';
import { customerForNew, makesFor, useAccess, workFor } from '../../store/access.ts';
import { useLibraryIndex } from '../../store/projectLibrary.ts';
import { Field, inputClass } from '../ui/Field.tsx';

/** For whom the project is that is made here; asked only when there is a choice. */
export function ForCustomer({ onChange }: { onChange?: (customer: string) => void } = {}) {
  const t = useT();
  const access = useAccess();
  const { activeId } = useLibraryIndex();
  const may = makesFor(access);
  const [chosen, setChosen] = useState(() => customerForNew(activeId, access) ?? '');
  if (access.customers.length < 2 || may.length === 0) return null;
  const value = may.some((c) => c.id === chosen)
    ? chosen
    : (customerForNew(activeId, access) ?? '');
  return (
    <Field label={t.projects.customers.forWhom} className="max-w-md">
      {(id) => (
        <select
          id={id}
          value={value}
          onChange={(e) => {
            setChosen(e.target.value);
            workFor(e.target.value);
            onChange?.(e.target.value);
          }}
          className={inputClass}
        >
          {may.map((c) => (
            <option key={c.id} value={c.id}>
              {customerLabel(c, t)}
            </option>
          ))}
        </select>
      )}
    </Field>
  );
}
