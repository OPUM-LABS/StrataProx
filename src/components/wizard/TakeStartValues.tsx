// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { ClipboardCheck } from 'lucide-react';
import { useT } from '../../i18n/index.ts';
import { isInUse } from '../../lib/inUse.ts';
import { withStartValues } from '../../model/startValues.ts';
import { makesFor, startValuesOf, useAccess } from '../../store/access.ts';
import { useProject } from '../../store/projectStore.ts';
import { useLibraryIndex } from '../../store/projectLibrary.ts';
import { Button } from '../ui/Button.tsx';
import { Info } from '../ui/Info.tsx';

/** For a project from before the company had its own names: they are taken over with one click. */
export function TakeStartValues() {
  const t = useT().startValues;
  const access = useAccess();
  const { activeId } = useLibraryIndex();
  const config = useProject((s) => s.config);
  const inUse = useProject(isInUse);
  const take = useProject((s) => s.takeStartValues);
  const customer = access.projects[activeId]?.customer ?? null;
  const values = startValuesOf(customer, access);
  // The conventions are only told to those who make projects for this customer.
  const told = customer !== null && makesFor(access).some((c) => c.id === customer);
  // Servers that are there keep their names.
  if (inUse || !told || JSON.stringify(withStartValues(config, values)) === JSON.stringify(config))
    return null;
  return (
    <div className="flex items-center gap-1.5">
      <Button
        icon={<ClipboardCheck className="h-4 w-4" aria-hidden />}
        onClick={() => take(values)}
      >
        {t.take}
      </Button>
      <Info of={t.take}>{t.takeText}</Info>
    </div>
  );
}
