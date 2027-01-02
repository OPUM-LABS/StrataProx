// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { Building2, FlaskConical } from 'lucide-react';
import { useT } from '../../i18n/index.ts';
import type { ProjectConfig } from '../../model/schema.ts';
import { Segmented } from '../ui/Segmented.tsx';

export type Purpose = NonNullable<ProjectConfig['meta']['purpose']>;

/** Production or homelab, on the start page and in the design. */
export function PurposeCards({
  value,
  onChange,
  field,
}: {
  value: Purpose;
  onChange: (purpose: Purpose) => void;
  /** In the design, whose section has the question as its line. */
  field?: string;
}) {
  const p = useT().wizard.purpose;
  return (
    <Segmented<Purpose>
      {...(field ? { field, hideLabel: true } : {})}
      label={p.question}
      variant="cards"
      columns={2}
      value={value}
      onChange={onChange}
      options={[
        {
          value: 'production',
          label: p.production,
          description: p.productionDescription,
          icon: <Building2 className="h-4 w-4" aria-hidden />,
        },
        {
          value: 'homelab',
          label: p.homelab,
          description: p.homelabDescription,
          icon: <FlaskConical className="h-4 w-4" aria-hidden />,
        },
      ]}
    />
  );
}
