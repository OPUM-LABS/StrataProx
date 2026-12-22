import { useT } from '../../i18n/index.ts';
import { useProject } from '../../store/projectStore.ts';
import { FormSection } from '../ui/FormSection.tsx';
import { Segmented } from '../ui/Segmented.tsx';

/**
 * “Is Proxmox VE installed?” The installation is in the deployment plan (v1.22), but nothing here
 * leads there: it needs names, addresses and disks that the design has not asked for yet.
 */
export function BaseInstallSection() {
  const t = useT();
  const s = t.wizard.install;
  const done = useProject((st) => st.config.install.done);
  const update = useProject((st) => st.updateInstall);
  return (
    <FormSection
      id="install-done"
      title={t.wizard.guide.titles.install}
      question={s.question}
      field="install.done"
    >
      <Segmented
        field="install.done"
        label={s.question}
        hideLabel
        value={done ? 'yes' : 'no'}
        onChange={(v) => update({ done: v === 'yes' })}
        options={[
          { value: 'yes', label: s.yes },
          { value: 'no', label: s.no },
        ]}
      />
      {!done && (
        <div className="flex flex-col gap-1.5 text-sm text-slate-600 dark:text-slate-400">
          <p>{s.later}</p>
          <p>{s.readInstead}</p>
        </div>
      )}
    </FormSection>
  );
}
