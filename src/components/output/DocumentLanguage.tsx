// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { LOCALES, LOCALE_LABEL, useLocale, useT } from '../../i18n/index.ts';
import { useProject } from '../../store/projectStore.ts';
import { Segmented } from '../ui/Segmented.tsx';

/** The one language of all documents and files of the project. */
export function DocumentLanguage({ scripts = false }: { scripts?: boolean }) {
  const p = useT().output.export.passOn;
  const ui = useLocale();
  const language = useProject((s) => s.config.report.language);
  const update = useProject((s) => s.updateReport);
  return (
    <Segmented
      label={p.language}
      hint={scripts ? p.languageScripts : p.languageShared}
      value={language ?? ui}
      options={LOCALES.map((l) => ({ value: l, label: LOCALE_LABEL[l], lang: l }))}
      onChange={(l) => update({ language: l })}
    />
  );
}
