// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { CircleCheck, CircleHelp, CircleArrowUp } from 'lucide-react';
import { useDateLocale, useT } from '../../i18n/index.ts';
import type { ServiceServer } from '../../lib/serviceTypes.ts';

/**
 * Whether the script on a server is the one of this version. It is always there: a check that only
 * speaks up when something is wrong looks the same as one that does not work.
 */
export function ScriptLine({ server: s }: { server: ServiceServer }) {
  const t = useT().service.reading.scriptState;
  const dates = useDateLocale();
  // Of one that is too old, its own notice says what to do.
  if (!s.script || s.script === 'outdated') return null;
  const at = s.last
    ? new Date(s.last.at).toLocaleString(dates, { dateStyle: 'medium', timeStyle: 'short' })
    : '';
  // Their key shows versions; there is no script on them.
  const bare = (s.nas || s.firewall) && !s.ipfire;
  const [Icon, color, text] = {
    current: [CircleCheck, 'text-emerald-600 dark:text-emerald-400', (bare ? t.key : t.current)(at)] as const, // prettier-ignore
    update: [CircleArrowUp, 'text-amber-600 dark:text-amber-400', t.update] as const,
    unknown: [CircleHelp, 'text-slate-500', t.unknown] as const,
  }[s.script];
  return (
    <p className="flex items-start gap-1.5 text-sm text-slate-600 dark:text-slate-400">
      <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${color}`} aria-hidden />
      {text}
    </p>
  );
}
