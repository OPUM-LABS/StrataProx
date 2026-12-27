import { Plus } from 'lucide-react';
import type { CSSProperties } from 'react';
import { SPEED_COLOR } from '../../engine/speedColors.ts';
import { withDrawn, withGroups, type SwitchFace } from '../../engine/switchFaces.ts';
import { useT } from '../../i18n/index.ts';
import { NIC_SPEED_LABEL } from '../../model/derive.ts';
import { MAX_SWITCH_GROUPS, NIC_SPEEDS, type NicSpeed, type SwitchPortGroup } from '../../model/schema.ts'; // prettier-ignore
import { projectStore, useProject } from '../../store/projectStore.ts';
import { Button } from '../ui/Button.tsx';
import { inputClass } from '../ui/Field.tsx';
import { NumberStepper } from '../ui/NumberStepper.tsx';

/** The colour of a speed, as on the ports in the drawing. */
export const SpeedMark = ({ speed }: { speed: NicSpeed }) => (
  <span
    aria-hidden
    className="h-3 w-3 shrink-0 rounded-xs bg-(--speed) dark:bg-(--speed-dark)"
    style={{ '--speed': SPEED_COLOR[speed].light, '--speed-dark': SPEED_COLOR[speed].dark } as CSSProperties} // prettier-ignore
  />
);

/** How many ports of which speed a switch has: counted here, drawn below. */
export function SwitchPorts({ face }: { face: SwitchFace }) {
  const t = useT();
  const s = t.wizard.faces;
  const set = useProject((x) => x.setSwitchFaces);
  const { groups } = face;
  const all = () => withDrawn(projectStore.getState().config.switchFaces, face);
  const change = (i: number, patch: Partial<SwitchPortGroup>) =>
    set(withGroups(all(), face, groups.map((x, k) => (k === i ? { ...x, ...patch } : x)))); // prettier-ignore
  return (
    <div
      data-field="network.switch.portsPerSwitch"
      className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm"
    >
      <span className="font-medium">{s.count}</span>
      {groups.map((group, i) => (
        <span key={i} className="inline-flex items-center gap-2">
          <SpeedMark speed={group.speed} />
          <NumberStepper
            value={group.count}
            min={1}
            max={128}
            ariaLabel={s.countAria(face.title, i + 1)}
            onChange={(count) => change(i, { count })}
          />
          <span className="text-slate-600 dark:text-slate-400">×</span>
          <select
            aria-label={s.speedAria(face.title, i + 1)}
            value={group.speed}
            onChange={(e) => change(i, { speed: e.target.value as NicSpeed })}
            className={`${inputClass} w-auto!`}
          >
            {NIC_SPEEDS.map((x) => (
              <option key={x} value={x}>
                {t.common.num(NIC_SPEED_LABEL[x])}
              </option>
            ))}
          </select>
        </span>
      ))}
      {groups.length < MAX_SWITCH_GROUPS && (
        <Button
          variant="ghost"
          className="px-2!"
          aria-label={s.addGroup}
          title={s.addGroup}
          icon={<Plus className="h-4 w-4" aria-hidden />}
          onClick={() =>
            set(
              withGroups(
                all(),
                face,
                [...groups, { count: 4, speed: '10G', name: '' }],
                [...groups.map((_, k) => k), null],
              ),
            )
          }
        />
      )}
    </div>
  );
}
