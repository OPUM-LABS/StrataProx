// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { ArrowRight } from 'lucide-react';
import { useT } from '../../i18n/index.ts';
import { Button } from '../ui/Button.tsx';
import { Field } from '../ui/Field.tsx';
import { FloatingCard } from '../ui/FloatingCard.tsx';
import { DeviceNameInput } from '../wizard/DeviceNameInput.tsx';

export interface ChosenPart {
  /** Server or device, as its name is kept. */
  key: string;
  label: string;
  /** What was clicked. */
  el: Element;
  /** To where all names and their pattern are set. */
  goNames: () => void;
  /** To its setting; missing = it has none. */
  go?: () => void;
}

/** A server or device of the diagram that was clicked: its name, and the way to its setting. */
export function PartCard({ part, onClose }: { part: ChosenPart; onClose: () => void }) {
  const s = useT().wizard.names;
  return (
    <FloatingCard title={part.label} anchor={part.el} width={256} focusInput onClose={onClose}>
      <div className="flex flex-col items-start gap-1.5">
        <Field label={s.name} className="w-full">
          {(id) => (
            <DeviceNameInput key={part.key} id={id} deviceKey={part.key} label={part.label} />
          )}
        </Field>
        <button
          type="button"
          onClick={part.goNames}
          className="text-xs font-medium text-accent-700 underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-accent-500 dark:text-accent-400"
        >
          {s.card.names}
        </button>
      </div>
      {part.go && (
        <Button
          className="w-fit"
          icon={<ArrowRight className="h-4 w-4" aria-hidden />}
          onClick={part.go}
        >
          {s.card.setting}
        </Button>
      )}
    </FloatingCard>
  );
}
