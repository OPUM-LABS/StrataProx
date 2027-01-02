// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { withoutBackup } from '../../engine/services.ts';
import { useT } from '../../i18n/index.ts';
import { FormSection } from '../ui/FormSection.tsx';
import { useServices } from './useServices.ts';

/** Whether each service would come back as a whole, or only some of its guests. */
export function ServicesBack() {
  const t = useT().services;
  const views = useServices().filter((v) => v.state !== 'empty');
  if (views.length === 0) return null;
  return (
    <FormSection id="services-back" title={t.loss.title} description={t.loss.text}>
      <ul className="flex flex-col divide-y divide-slate-200 text-sm dark:divide-slate-800">
        {views.map(({ service, parts }) => {
          const bad = withoutBackup(parts);
          const unknown = parts.some((p) => p.state === 'unknown' || p.backup === 'unknown');
          const says =
            bad.length > 0
              ? t.loss.missing(bad.map((p) => `${p.name} (${t.backup[p.backup]})`).join(', '))
              : unknown
                ? t.loss.unknown
                : t.loss.whole;
          return (
            <li key={service.id} className="py-1.5">
              <span className="font-medium">{service.name}</span>:{' '}
              <span
                className={
                  bad.length > 0
                    ? 'text-red-700 dark:text-red-400'
                    : unknown
                      ? 'text-slate-600 dark:text-slate-400'
                      : 'text-emerald-700 dark:text-emerald-400'
                }
              >
                {says}
              </span>
            </li>
          );
        })}
      </ul>
    </FormSection>
  );
}
