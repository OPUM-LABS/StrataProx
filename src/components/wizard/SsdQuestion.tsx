import { asksBootSsd, dataSsdPlace } from '../../engine/ssdWear.ts';
import { useT } from '../../i18n/index.ts';
import { useProject } from '../../store/projectStore.ts';
import { Segmented } from '../ui/Segmented.tsx';

type Props =
  | { field: 'storage.bootSsd' }
  /** `place`: the disks it stands with; asked only with the first that are SSDs. */
  | { field: 'storage.dataSsd'; place: 'main' | 'ceph' | 'extra' };

/** Consumer or enterprise SSDs, with the disks they are; nothing where there are none. */
export function SsdQuestion(props: Props) {
  const boot = props.field === 'storage.bootSsd';
  const value = useProject(({ config: { storage: s } }) => (boot ? s.bootSsd : s.dataSsd));
  const asked = useProject(({ config }) =>
    props.field === 'storage.dataSsd' ? dataSsdPlace(config) === props.place : asksBootSsd(config),
  );
  const update = useProject((s) => s.updateStorage);
  const t = useT().storage.step.ssd;
  if (!asked) return null;
  return (
    <Segmented
      field={props.field}
      label={boot ? t.boot : t.data}
      hint={value === 'consumer' ? `${t.description} ${t.consumerHint}` : t.description}
      always={value === 'consumer'}
      value={value ?? 'unknown'}
      onChange={(v) => {
        const kind = v === 'unknown' ? undefined : v;
        update(boot ? { bootSsd: kind } : { dataSsd: kind });
      }}
      options={(['consumer', 'enterprise', 'unknown'] as const).map((v) => ({
        value: v,
        label: t.options[v],
      }))}
    />
  );
}
