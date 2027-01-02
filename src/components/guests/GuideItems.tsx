// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { ExternalLink } from 'lucide-react';
import type { GuideItem } from '../../engine/guestGuide.ts';
import { useT } from '../../i18n/index.ts';
import { InlineCode } from '../ui/InlineCode.tsx';

/** Topics of the guide, each with its section of the Proxmox documentation. */
export function GuideItems({ items }: { items: readonly GuideItem[] }) {
  return (
    <ul className="flex flex-col divide-y divide-slate-200 dark:divide-slate-800">
      {items.map((i) => (
        <li key={i.id} className="py-3 first:pt-0 last:pb-0">
          <h3 className="text-sm font-semibold">{i.title}</h3>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            <InlineCode text={i.text} /> {i.doc && <DocLink href={i.doc} about={i.title} />}
          </p>
        </li>
      ))}
    </ul>
  );
}

export function DocLink({ href, about }: { href: string; about: string }) {
  const t = useT().guests;
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex items-center gap-1 font-medium whitespace-nowrap text-accent-700 underline underline-offset-2 dark:text-accent-400"
    >
      {t.docs}
      <span className="sr-only">: {about}</span>
      <ExternalLink className="h-3 w-3" aria-hidden />
    </a>
  );
}
