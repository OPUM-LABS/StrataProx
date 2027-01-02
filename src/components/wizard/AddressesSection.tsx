// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { Plus } from 'lucide-react';
import { useState } from 'react';
import { useT } from '../../i18n/index.ts';
import { MAX_OWN_DEVICES } from '../../model/schema.ts';
import { useProject } from '../../store/projectStore.ts';
import { Button } from '../ui/Button.tsx';
import { FormSection } from '../ui/FormSection.tsx';
import { SubPanel } from '../ui/SubPanel.tsx';
import { AddDevice } from './AddDevice.tsx';
import { ADDRESS_COLS } from './AddressLine.tsx';
import { DeviceAddresses } from './DeviceAddresses.tsx';
import { OobAddresses } from './OobAddresses.tsx';
import { ServerAddresses } from './ServerAddresses.tsx';
import { TableGroup } from './TableGroup.tsx';
import { Unfold } from '../ui/Unfold.tsx';

/** “Addresses”: which one each server and device has in the networks above, in one table. */
export function AddressesSection() {
  const t = useT().wizard;
  const x = t.addressTable;
  const oob = useProject((s) => s.config.network.oob.placement !== 'none');
  const full = useProject((s) => (s.config.network.devices?.length ?? 0) >= MAX_OWN_DEVICES);
  const [adding, setAdding] = useState(false);
  return (
    <FormSection
      id="addresses"
      title={t.guide.titles.addresses}
      question={t.guide.questions.addresses}
    >
      <SubPanel
        title={x.table}
        meta={
          <span data-field="network.devices">
            <Button
              icon={<Plus className="h-4 w-4" aria-hidden />}
              aria-expanded={adding}
              disabled={full}
              onClick={() => setAdding(!adding)}
            >
              {x.add}
            </Button>
          </span>
        }
      >
        <Unfold open={adding}>
          <AddDevice onClose={() => setAdding(false)} />
        </Unfold>
        <div className="@container px-4 py-3.5">
          <div
            aria-hidden
            className={`hidden gap-x-3 pb-2 text-xs font-medium text-slate-600 @lg:grid dark:text-slate-400 ${ADDRESS_COLS}`}
          >
            <span>{t.ipPlan.colDevice}</span>
            <span>{t.ipPlan.colNetwork}</span>
            <span>{t.ipPlan.colAddress}</span>
          </div>
          <TableGroup title={x.groups.servers}>
            <ServerAddresses />
          </TableGroup>
          <TableGroup title={x.groups.devices} field="network.addressing.devices">
            <DeviceAddresses />
          </TableGroup>
          {oob && (
            <TableGroup title={x.groups.oob}>
              <OobAddresses />
            </TableGroup>
          )}
        </div>
      </SubPanel>
    </FormSection>
  );
}
