// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useT } from '../../i18n/index.ts';
import { useSeen } from './useServices.ts';
import { useGuestName } from './useLinkText.ts';

/** What runs in a guest, what it uses and who uses it; nothing where nobody looked into it. */
export function InsideLine({ guest, short = false }: { guest: number; short?: boolean }) {
  const t = useT().services.inside;
  const { links, programs } = useSeen();
  const name = useGuestName();
  const runs = (programs.get(guest) ?? []).map((p) => p.name);
  const list = (ids: number[]) => {
    const names = [...new Set(ids)].map(name);
    return names.length > 4 ? `${names.slice(0, 3).join(', ')} ${t.more(names.length - 3)}` : names.join(', '); // prettier-ignore
  };
  const uses = links.filter((l) => l.from === guest);
  const usedBy = links.filter((l) => l.to === guest);
  const parts = [
    runs.length > 0 && t.runs(runs.slice(0, 5).join(', ')),
    uses.length > 0 && t.usesThem(list(uses.map((l) => l.to))),
    usedBy.length > 0 && t.usedBy(list(usedBy.map((l) => l.from))),
  ].filter(Boolean);
  if (parts.length === 0) return null;
  return (
    <span
      className={`block wrap-anywhere text-slate-600 dark:text-slate-400 ${short ? 'text-xs' : 'text-sm'}`}
    >
      {parts.join(' · ')}
    </span>
  );
}
