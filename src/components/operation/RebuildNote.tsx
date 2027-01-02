// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useDateLocale, useT } from '../../i18n/index.ts';
import { useProject } from '../../store/projectStore.ts';
import { Banner } from '../ui/Banner.tsx';

/** On a project that sets a lost cluster up again: what it is, and what comes before the first script. */
export function RebuildNote() {
  const t = useT().projects.rebuild.note;
  const dates = useDateLocale();
  const rebuild = useProject((s) => s.rebuild);
  if (!rebuild) return null;
  const at =
    rebuild.at &&
    new Date(rebuild.at).toLocaleString(dates, { dateStyle: 'medium', timeStyle: 'short' });
  return (
    <Banner tone="info" title={at ? t.title(rebuild.of, at) : t.titleDesign(rebuild.of)}>
      <p>{t.text}</p>
      <ul className="mt-1 flex list-disc flex-col gap-1 pl-5">
        {t.lines.map((l) => (
          <li key={l}>{l}</li>
        ))}
      </ul>
    </Banner>
  );
}
