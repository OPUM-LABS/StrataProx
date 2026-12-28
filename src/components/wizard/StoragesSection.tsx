import { Plus, X } from 'lucide-react';
import { useState } from 'react';
import { useT } from '../../i18n/index.ts';
import { canAddExtra, planStorages } from '../../model/extraStorage.ts';
import { MAX_EXTRA_STORAGES } from '../../model/schema.ts';
import { withNewStorage } from '../../model/storageEdit.ts';
import { useProject } from '../../store/projectStore.ts';
import { Button } from '../ui/Button.tsx';
import { FormSection } from '../ui/FormSection.tsx';
import { InactiveNote } from '../ui/InactiveNote.tsx';
import { KindPicker } from './KindPicker.tsx';
import { BesideProxmox, OtherDisks } from './RealPlaces.tsx';
import { StorageCard } from './StorageCard.tsx';
import { SystemCard } from './StorageDisks.tsx';

/** The storages of the design, all of one kind of card, as Proxmox VE lists them. */
export function StoragesSection() {
  const config = useProject((s) => s.config);
  const change = useProject((s) => s.changeStorages);
  const t = useT();
  const l = t.storage.list;
  const [adding, setAdding] = useState(false);
  const all = planStorages(config);
  const full = !canAddExtra(config);
  return (
    <FormSection
      id="storage"
      title={t.wizard.guide.titles.storage}
      terms={['ceph', 'osd', 'zfsReplication']}
    >
      <OtherDisks />
      <StorageCard p={all[0]!} at={0} />
      {all.length > 1 && (
        <div data-field="storage.extra" className="flex flex-col gap-4">
          {all.slice(1).map((p, i) => (
            <StorageCard key={p.index} p={p} at={i + 1} />
          ))}
        </div>
      )}
      <SystemCard />
      <BesideProxmox />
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
          {...(all.length > 1 ? {} : { 'data-field': 'storage.extra' })}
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
