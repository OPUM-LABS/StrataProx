// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { Trash2 } from 'lucide-react';
import { useContext, type ReactNode } from 'react';
import { useT } from '../../i18n/index.ts';
import { LateEdits } from '../../lib/lateEdits.ts';
import type { ParseResult } from '../../lib/parsers.ts';
import { Button } from '../ui/Button.tsx';
import { Field } from '../ui/Field.tsx';
import { ValidatedInput } from '../ui/ValidatedInput.tsx';
import { OpenRow } from './openRow.ts';
import { RoutedBy } from './RoutedBy.tsx';
import { VlanColor } from './VlanColor.tsx';

/** One setting of a network as text, with its label. */
export function TextField<T>({
  label,
  hint,
  field,
  of,
  ...input
}: {
  label: string;
  hint?: ReactNode;
  field?: string | undefined;
  /** The network, for who only hears the page. */
  of: string;
  value: T;
  parse: (text: string) => ParseResult<T>;
  format?: (value: T) => string;
  onCommit: (value: T) => void;
  placeholder?: string;
  mono?: boolean;
  offer?: (text: string) => { label: string; run: (before: T) => void } | null;
}) {
  return (
    <Field label={label} hint={hint} {...(field && { field })}>
      {(id, about) => (
        <ValidatedInput
          id={id}
          ariaLabel={`${label}: ${of}`}
          {...(about && { describedBy: about })}
          {...input}
        />
      )}
    </Field>
  );
}

/** Its VLAN, with the colour the switches show it in. */
export function VlanField<T>({
  vlan,
  field,
  of,
  hint,
  late = false,
  ...input
}: {
  vlan: number | null;
  hint?: ReactNode;
  /** Only once it is typed: half a number would be another VLAN. */
  late?: boolean;
  field?: string;
  of: string;
  value: T;
  parse: (text: string) => ParseResult<T>;
  format: (value: T) => string;
  onCommit: (value: T) => void;
  placeholder?: string;
}) {
  const label = useT().wizard.network.colVlanId;
  const always = useContext(LateEdits);
  return (
    <Field label={label} hint={hint} {...(field && { field })}>
      {(id, about) => (
        <LateEdits value={late || always}>
          <VlanColor vlan={vlan} name={of}>
            <ValidatedInput
              id={id}
              ariaLabel={`${label}: ${of}`}
              {...(about && { describedBy: about })}
              mono
              {...input}
            />
          </VlanColor>
        </LateEdits>
      )}
    </Field>
  );
}

export function RoutedField({
  of,
  name,
  field,
}: {
  of: string | null;
  name: string;
  /** A link leads to it here. */
  field?: string | undefined;
}) {
  const label = useT().wizard.router.column;
  return (
    <div className="flex flex-col gap-1.5" data-field={field}>
      <span className="text-sm font-medium text-slate-700 dark:text-slate-200">{label}</span>
      <RoutedBy of={of} name={name} />
    </div>
  );
}

/** A line below the settings, across all of them. */
export const RowNote = ({ children }: { children: ReactNode }) => (
  <p className="col-span-full text-xs text-slate-600 dark:text-slate-400">{children}</p>
);

/** Takes the network away, and closes its settings. */
export function RemoveNetwork({ label, onRemove }: { label: string; onRemove: () => boolean }) {
  const { show } = useContext(OpenRow);
  return (
    <div className="col-span-full">
      <Button
        className="border border-red-300 px-2! py-1! text-xs! dark:border-red-500/50"
        variant="danger"
        icon={<Trash2 className="h-3.5 w-3.5" aria-hidden />}
        onClick={() => {
          if (onRemove()) show(null);
        }}
      >
        {label}
      </Button>
    </div>
  );
}
