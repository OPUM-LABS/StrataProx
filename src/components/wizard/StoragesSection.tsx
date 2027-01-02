// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { Plus, X } from 'lucide-react';
import { useState } from 'react';
import { useT } from '../../i18n/index.ts';
import { storageHosts } from '../../engine/perServer.ts';
import { scrollBehavior } from '../../lib/scroll.ts';
import { canAddExtra, isLocal, planStorages, type PlanStorage } from '../../model/extraStorage.ts';
import { MAX_EXTRA_STORAGES } from '../../model/schema.ts';
import { kindOf, withNewStorage } from '../../model/storageEdit.ts';
import { useProject } from '../../store/projectStore.ts';
import { Button } from '../ui/Button.tsx';
import { Fold } from '../ui/Fold.tsx';
import { FormSection } from '../ui/FormSection.tsx';
import { InactiveNote } from '../ui/InactiveNote.tsx';
import { KindPicker } from './KindPicker.tsx';
import { OtherDisks } from './OtherDisks.tsx';
import { StorageTable } from './StorageTable.tsx';
import { useNotThere } from './useNotThere.ts';
import { useReal } from './useReal.ts';
import { StorageCard } from './StorageCard.tsx';
import { SystemCard } from './StorageDisks.tsx';

/** The settings of a storage, folded under the table; '' = of the system. */
const foldOf = (id: string) => `storage-settings-${id || 'system'}`;

/** The storages of the design, all of one kind of card, as Proxmox VE lists them. */
export function StoragesSection() {
  const config = useProject((s) => s.config);
  const change = useProject((s) => s.changeStorages);
  const t = useT();
  const l = t.storage.list;
  const [adding, setAdding] = useState(false);
  const all = planStorages(config);
  const full = !canAddExtra(config);
  const { table } = useReal();
  const missing = useNotThere().storages;
  const kindText = (p: PlanStorage) =>
    [
      isLocal(p) ? t.storage.step.extra.kinds[p.kind] : l.kinds[kindOf(p)],
      storageHosts(config, p),
      missing.has(p.id) && t.wizard.bridges.notThere,
    ]
      .filter(Boolean)
      .join(' · ');
  const showSettings = (id: string) => {
    const el = document.getElementById(foldOf(id));
    if (!(el instanceof HTMLDetailsElement)) return;
    el.open = true;
    el.scrollIntoView({ block: 'start', behavior: scrollBehavior() });
    el.querySelector('summary')?.focus({ preventScroll: true });
  };
  return (
    <FormSection
      id="storage"
      title={t.wizard.guide.titles.storage}
      terms={['ceph', 'osd', 'zfsReplication']}
    >
      <OtherDisks />
      {table ? (
        <>
          <StorageTable table={table} onSettings={showSettings} />
          <h3 className="text-sm font-semibold">{t.storage.real.settings}</h3>
          <div className="flex flex-col gap-1.5">
            <Fold id={foldOf(all[0]!.id)} title={all[0]!.id} text={kindText(all[0]!)}>
              <StorageCard p={all[0]!} at={0} />
            </Fold>
            {all.length > 1 && (
              <div data-field="storage.extra" className="flex flex-col gap-1.5">
                {all.slice(1).map((p, i) => (
                  <Fold key={p.index} id={foldOf(p.id)} title={p.id} text={kindText(p)}>
                    <StorageCard p={p} at={i + 1} />
                  </Fold>
                ))}
              </div>
            )}
            <Fold id={foldOf('')} title={t.storage.disks.system} text={t.storage.disks.systemIs}>
              <SystemCard />
            </Fold>
          </div>
        </>
      ) : (
        <>
          <StorageCard p={all[0]!} at={0} />
          {all.length > 1 && (
            <div data-field="storage.extra" className="flex flex-col gap-4">
              {all.slice(1).map((p, i) => (
                <StorageCard key={p.index} p={p} at={i + 1} />
              ))}
            </div>
          )}
          <SystemCard />
        </>
      )}
      {adding && !full ? (
        <div className="rounded-sm border border-slate-300 bg-white px-4 py-3.5 dark:border-slate-700 dark:bg-slate-900">
          <KindPicker
            p={null}
            value={null}
            onPick={(kind) => {
              change((c) => withNewStorage(c, kind));
              setAdding(false);
            }}
          />
          <Button
            variant="ghost"
            className="mt-2"
            icon={<X className="h-4 w-4" aria-hidden />}
            onClick={() => setAdding(false)}
          >
            {l.cancel}
          </Button>
        </div>
      ) : (
        <div
          data-field={all.length > 1 ? 'storage.add' : 'storage.extra'}
          className="flex flex-wrap items-center gap-3"
        >
          <Button
            icon={<Plus className="h-4 w-4" aria-hidden />}
            onClick={() => setAdding(true)}
            disabled={full}
          >
            {t.storage.step.extra.add}
          </Button>
          {full && <InactiveNote text={l.max(MAX_EXTRA_STORAGES + 1)} />}
        </div>
      )}
    </FormSection>
  );
}
