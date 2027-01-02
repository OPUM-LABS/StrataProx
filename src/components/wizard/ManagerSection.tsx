// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useT } from '../../i18n/index.ts';
import type { ProjectConfig } from '../../model/schema.ts';
import { useAccess } from '../../store/access.ts';
import { useLibraryIndex } from '../../store/projectLibrary.ts';
import { useProject } from '../../store/projectStore.ts';
import { useOtherClusters } from '../customers/useFitClusters.ts';
import { Button } from '../ui/Button.tsx';
import { FormSection } from '../ui/FormSection.tsx';
import { Segmented } from '../ui/Segmented.tsx';
import { PanelRow } from '../ui/SubPanel.tsx';
import { DeviceAddress } from './DeviceAddress.tsx';

const PLACES = ['none', 'own', 'vm', 'elsewhere'] as const;

/** The Proxmox Datacenter Manager: where it runs, and that this cluster is in it. */
export function ManagerSection() {
  const manager = useProject((s) => s.config.manager);
  const change = useProject((s) => s.changeAdmin);
  const t = useT();
  const m = t.admin.manager;
  const { activeId } = useLibraryIndex();
  const { projects } = useAccess();
  const { others } = useOtherClusters(projects[activeId]?.customer ?? '', activeId);
  const set = (next: ProjectConfig['manager'] | null) =>
    change((c) => {
      const rest = { ...c };
      delete rest.manager;
      return next ? { ...rest, manager: next } : rest;
    });
  // One is enough for all clusters of a customer.
  const theirs = others.filter(({ config: c }) => c.manager?.address);
  const known = theirs.filter(
    ({ config: c }, i) =>
      c.manager!.address !== manager?.address &&
      theirs.findIndex((x) => x.config.manager!.address === c.manager!.address) === i,
  );
  return (
    <FormSection id="manager" title={t.wizard.guide.titles.manager}>
      <Segmented
        field="manager.place"
        label={m.label}
        hint={
          <span className="flex flex-col gap-1.5">
            <span>{m.hint}</span>
            {PLACES.map((v) => (
              <span key={v}>
                <span className="font-medium">{m.options[v].label}:</span> {m.options[v].text}
              </span>
            ))}
          </span>
        }
        value={manager?.place ?? 'none'}
        onChange={(place) =>
          set(
            place === 'none'
              ? null
              : {
                  place,
                  // The address of one here is none of one somewhere else.
                  address:
                    (place === 'elsewhere') === (manager?.place === 'elsewhere')
                      ? (manager?.address ?? '')
                      : '',
                },
          )
        }
        options={PLACES.map((value) => ({ value, label: m.options[value].label }))}
      />
      {(!manager || manager.place === 'elsewhere') &&
        known.map(({ id, name, config: c }) => (
          <Button
            key={id}
            className="w-fit"
            onClick={() => set({ place: 'elsewhere', address: c.manager!.address })}
          >
            {m.use(name, c.manager!.address)}
          </Button>
        ))}
      {manager && (
        <div className="rounded-sm border border-slate-300 bg-white dark:border-slate-700 dark:bg-slate-900">
          <PanelRow cols={1}>
            <DeviceAddress kind="pdm" field="manager.address" />
          </PanelRow>
        </div>
      )}
    </FormSection>
  );
}
