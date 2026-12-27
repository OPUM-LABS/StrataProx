import {
  withDrawn,
  withPortSpeed,
  type FacePort,
  type SwitchFace,
} from '../../engine/switchFaces.ts';
import { useT } from '../../i18n/index.ts';
import { NIC_SPEED_LABEL } from '../../model/derive.ts';
import { NIC_SPEEDS, type NicSpeed } from '../../model/schema.ts';
import { useProject } from '../../store/projectStore.ts';
import { Field, inputClass } from '../ui/Field.tsx';

/** What these ports can do; the others of their kind keep theirs. */
export function PortSpeed({ face, ports }: { face: SwitchFace; ports: readonly FacePort[] }) {
  const t = useT();
  const s = t.wizard.faces;
  const stored = useProject((x) => x.config.switchFaces);
  const all = withDrawn(stored, face);
  const set = useProject((x) => x.setSwitchFaces);
  const same = ports.every((p) => p.speed === ports[0]!.speed);
  return (
    <Field label={ports.length === 1 ? s.portSpeed : s.portsSpeed}>
      {(id) => (
        <select
          id={id}
          value={same ? ports[0]!.speed : ''}
          onChange={(e) => set(withPortSpeed(all, face, ports, e.target.value as NicSpeed))}
          className={inputClass}
        >
          {!same && (
            <option value="" disabled>
              {s.different}
            </option>
          )}
          {NIC_SPEEDS.map((x) => (
            <option key={x} value={x}>
              {t.common.num(NIC_SPEED_LABEL[x])}
            </option>
          ))}
        </select>
      )}
    </Field>
  );
}
