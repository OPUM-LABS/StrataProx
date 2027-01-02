// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { Info as Icon } from 'lucide-react';
import { useT } from '../../i18n/index.ts';
import { Explained } from './Explained.tsx';
import type { ReactNode } from 'react';

/**
 * What a setting is for, behind a small sign beside its label: it opens on mouseover, by click and
 * by keyboard. `id` = the text is also there for the control, for screen readers.
 */
export function Info({
  of,
  id,
  children,
}: {
  of: string;
  id?: string | undefined;
  children: ReactNode;
}) {
  const t = useT();
  return (
    <>
      <Explained
        text={children}
        ariaLabel={t.common.infoAria(of)}
        className="cursor-help rounded-full p-0.5 align-middle text-slate-600 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-accent-500 dark:text-slate-400 dark:hover:text-slate-100"
      >
        <Icon className="h-3.5 w-3.5" aria-hidden />
      </Explained>
      {id && (
        <span id={id} className="sr-only">
          {children}
        </span>
      )}
    </>
  );
}

/** The same for a text that belongs to no single label. */
export function More({ children }: { children: ReactNode }) {
  const t = useT();
  return (
    <Explained
      text={children}
      className="cursor-help border-b border-dotted border-current/60 text-xs leading-tight text-slate-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-500 dark:text-slate-400"
    >
      {t.common.more}
    </Explained>
  );
}
