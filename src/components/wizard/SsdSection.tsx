import { useT } from '../../i18n/index.ts';
import { asksBootSsd, asksDataSsd } from '../../engine/ssdWear.ts';
import type { SsdClass } from '../../model/schema.ts';
import { useProject } from '../../store/projectStore.ts';
import { FormSection } from '../ui/FormSection.tsx';
import { Segmented } from '../ui/Segmented.tsx';

/** Consumer or enterprise SSDs: what wears out, and what the plan says about it. */
export function SsdSection() {
  const { dataSsd, bootSsd } = useProject((s) => s.config.storage);
  const data = useProject((s) => asksDataSsd(s.config));
  const boot = useProject((s) => asksBootSsd(s.config));
  const update = useProject((s) => s.updateStorage);
  const t = useT().storage.step.ssd;
  if (!data && !boot) return null;

  const options = (['consumer', 'enterprise', 'unknown'] as const).map((value) => ({
    value,
    label: t.options[value],
  }));
  const known = (v: SsdClass | 'unknown') => (v === 'unknown' ? undefined : v);
  return (
    <FormSection id="ssd" title={t.title} description={t.description}>
      {data && (
        <Segmented
          field="storage.dataSsd"
          label={t.data}
          value={dataSsd ?? 'unknown'}
          onChange={(v) => update({ dataSsd: known(v) })}
          options={options}
        />
      )}
      {boot && (
        <Segmented
          field="storage.bootSsd"
          label={t.boot}
          value={bootSsd ?? 'unknown'}
          onChange={(v) => update({ bootSsd: known(v) })}
          options={options}
        />
      )}
      {(dataSsd === 'consumer' && data) || (bootSsd === 'consumer' && boot) ? (
        <p className="text-sm text-slate-600 dark:text-slate-400">{t.consumerHint}</p>
      ) : null}
    </FormSection>
  );
}
