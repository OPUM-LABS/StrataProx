import { ArrowRight } from 'lucide-react';
import { useT } from '../../i18n/index.ts';
import { toHash } from '../../lib/hashNav.ts';
import { useProject } from '../../store/projectStore.ts';
import { Button } from '../ui/Button.tsx';
import { FormSection } from '../ui/FormSection.tsx';
import { Segmented } from '../ui/Segmented.tsx';

/** “Is Proxmox VE installed?”; the installation itself is in the deployment plan (v1.22). */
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
        <div className="flex flex-col items-start gap-3">
          <p className="text-sm text-slate-600 dark:text-slate-400">{s.later}</p>
          <Button
            icon={<ArrowRight className="h-4 w-4" />}
            onClick={() => {
              window.location.hash = toHash({ view: 'output', tab: 'prepare' });
              window.scrollTo({ top: 0 });
            }}
          >
            {s.open}
          </Button>
        </div>
      )}
    </FormSection>
  );
}
