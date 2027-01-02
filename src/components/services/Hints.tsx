// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { Check, X } from 'lucide-react';
import { useMemo } from 'react';
import { hints, type Hint, type Seen } from '../../engine/services.ts';
import { useT } from '../../i18n/index.ts';
import type { Service } from '../../model/schema.ts';
import { Button } from '../ui/Button.tsx';
import { FormSection } from '../ui/FormSection.tsx';
import { useGuestName, useLinkText } from './useLinkText.ts';

/** What the services there are seem to need or to miss, each to be taken or declined for good. */
export function Hints({
  services,
  guests,
  seen,
  onChange,
}: {
  services: Service[];
  guests: readonly { id: number; name: string; pool: string }[];
  seen: Seen;
  onChange: (id: string, patch: Partial<Service>) => void;
}) {
  const t = useT().services.hints;
  const name = useGuestName();
  const linkText = useLinkText();
  const list = useMemo(() => hints(services, guests, seen), [services, guests, seen]);
  if (list.length === 0) return null;
  const said = (h: Hint) =>
    h.does === 'needs'
      ? t.needs(h.service.name, h.other.name)
      : h.does === 'add'
        ? t.add(name(h.guest), h.service.name)
        : t.order(h.service.name, h.guests.map(name).join(' → '));
  const take = (h: Hint) =>
    onChange(
      h.service.id,
      h.does === 'needs' ? { needs: [...h.service.needs, h.other.id] } : { guests: h.guests },
    );
  return (
    <FormSection id="services-hints" title={t.title} description={t.text}>
      <ul className="flex flex-col divide-y divide-slate-200 text-sm dark:divide-slate-800">
        {list.map((h) => (
          <li
            key={`${h.service.id} ${h.key}`}
            className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-2"
          >
            <span className="min-w-0 flex-1 basis-72 wrap-anywhere">
              {said(h)}{' '}
              <span className="text-slate-600 dark:text-slate-400">({linkText(h.link)})</span>
            </span>
            <span className="flex flex-wrap gap-2">
              <Button icon={<Check className="h-4 w-4" aria-hidden />} onClick={() => take(h)}>
                {t.take[h.does]}
              </Button>
              <Button
                variant="ghost"
                icon={<X className="h-4 w-4" aria-hidden />}
                onClick={() =>
                  onChange(h.service.id, { declined: [...(h.service.declined ?? []), h.key] })
                }
              >
                {t.decline}
              </Button>
            </span>
          </li>
        ))}
      </ul>
    </FormSection>
  );
}
