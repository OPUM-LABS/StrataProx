// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { ReactNode } from 'react';
import { useT, type Messages } from '../../i18n/index.ts';
import { Explained } from './Explained.tsx';

export type GlossaryTerm = keyof Messages['common']['glossary'];

/** A technical term with a one-sentence explanation behind it: dotted underline. */
export function Term({ id, children }: { id: GlossaryTerm; children: ReactNode }) {
  const t = useT();
  return (
    <Explained
      text={t.common.glossary[id]}
      ariaLabel={typeof children === 'string' ? t.common.termAria(children) : undefined}
      className="cursor-help border-b border-dotted border-current/60 leading-tight focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-500"
    >
      {children}
    </Explained>
  );
}
