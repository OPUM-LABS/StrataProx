// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { TriangleAlert } from 'lucide-react';
import { cableKinds, reach, type Cable } from '../../engine/cables.ts';
import { useT } from '../../i18n/index.ts';
import { decimalParser } from '../../lib/parsers.ts';
import type { CableChoice, CableKind, NicSpeed } from '../../model/schema.ts';
import { ValidatedInput } from '../ui/ValidatedInput.tsx';

const parseLength = decimalParser(0, 40_000, { unit: 'm', emptyAs: 0 });
const formatLength = (m: number) => (m === 0 ? '' : String(m));

/** Kind and length of a cable, with a word when it does not reach that far. */
export function CableField({
  name,
  cable,
  speeds,
  kinds = speeds.map((s) => cableKinds(s)).reduce((a, b) => a.filter((k) => b.includes(k))),
  lengthOnly = false,
  onChange,
}: {
  /** What is cabled, for screen readers. */
  name: string;
  cable: Cable;
  /** Of the ports it is for. */
  speeds: readonly NicSpeed[];
  kinds?: readonly CableKind[];
  /** Its kind is chosen somewhere else. */
  lengthOnly?: boolean;
  onChange: (patch: CableChoice) => void;
}) {
  const t = useT();
  const s = t.wizard.cable;
  const far = Math.min(...speeds.map((x) => reach(cable.kind, x)));
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex flex-wrap items-center gap-2">
        {!lengthOnly && (
          <select
            aria-label={s.kindAria(name)}
            value={cable.kind}
            onChange={(e) => onChange({ kind: e.target.value as CableKind })}
            className="max-w-full rounded-md border border-slate-300 bg-white px-2 py-1 text-xs focus:border-accent-500 focus:ring-1 focus:ring-accent-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950"
          >
            {kinds.map((k) => (
              <option key={k} value={k}>
                {s.kinds[k]}
              </option>
            ))}
          </select>
        )}
        <span className="flex items-center gap-1 text-xs">
          <ValidatedInput
            value={cable.lengthM}
            parse={parseLength}
            format={formatLength}
            onCommit={(lengthM) => onChange({ lengthM })}
            placeholder={s.open}
            ariaLabel={s.lengthAria(name)}
            className="w-16"
            mono
          />
          m
        </span>
      </div>
      {cable.lengthM > far && (
        <p className="flex items-start gap-1 text-xs text-amber-800 dark:text-amber-300">
          <TriangleAlert className="mt-px h-3.5 w-3.5 shrink-0" aria-hidden />
          {s.tooFar(far)}
        </p>
      )}
    </div>
  );
}
