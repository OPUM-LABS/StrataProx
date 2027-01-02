// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { CSSProperties } from 'react';
import { SPEED_COLOR } from '../../engine/speedColors.ts';
import {
  mostPorts,
  portKinds,
  withDrawn,
  withPortCount,
  type SwitchFace,
} from '../../engine/switchFaces.ts';
import { plugName } from '../../engine/plugs.ts';
import { useT } from '../../i18n/index.ts';
import { NIC_SPEED_LABEL } from '../../model/derive.ts';
import type { NicSpeed } from '../../model/schema.ts';
import { projectStore, useProject } from '../../store/projectStore.ts';
import { PlugMark } from '../ui/PlugMark.tsx';
import { NumberStepper } from '../ui/NumberStepper.tsx';

/** The colour of a speed, as on the ports in the drawing. */
const SpeedMark = ({ speed }: { speed: NicSpeed }) => (
  <span
    aria-hidden
    className="h-3 w-3 shrink-0 rounded-xs bg-(--speed) dark:bg-(--speed-dark)"
    style={{ '--speed': SPEED_COLOR[speed].light, '--speed-dark': SPEED_COLOR[speed].dark } as CSSProperties} // prettier-ignore
  />
);

/** How many ports a switch has, and of which speeds: those are set in the picture below. */
export function SwitchPorts({
  face,
  marked,
  onChoose,
}: {
  face: SwitchFace;
  marked: boolean;
  /** Selects these ports in the picture. */
  onChoose: (ports: number[]) => void;
}) {
  const t = useT();
  const s = t.wizard.faces;
  const set = useProject((x) => x.setSwitchFaces);
  const all = () => withDrawn(projectStore.getState().config.switchFaces, face);
  return (
    <div
      data-field={marked ? 'network.switch.portsPerSwitch' : undefined}
      className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm"
    >
      <span className="inline-flex items-center gap-2">
        <span className="font-medium">{s.count}</span>
        <NumberStepper
          late
          value={face.ports.length}
          min={1}
          max={mostPorts(face)}
          ariaLabel={s.portsOf(face.title)}
          onChange={(count) => set(withPortCount(all(), face, count))}
        />
      </span>
      <ul aria-label={s.speeds} className="flex flex-wrap gap-1.5">
        {portKinds(face).map(({ speed, plug, count }) => (
          <li key={`${speed} ${plug}`}>
            <button
              type="button"
              title={s.selectSpeed}
              onClick={() =>
                onChoose(
                  face.ports
                    .filter((p) => p.speed === speed && p.plug === plug)
                    .map((p) => p.number),
                )
              }
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-slate-300 px-2 py-1 text-[13px] hover:border-accent-500 focus-visible:outline-2 focus-visible:outline-accent-500 dark:border-slate-700"
            >
              <SpeedMark speed={speed} />
              {count} × {t.common.num(NIC_SPEED_LABEL[speed])}
              <span className="flex items-center gap-1 text-slate-600 dark:text-slate-400">
                <PlugMark plug={plug} /> {plugName(plug, speed)}
              </span>
              <span className="sr-only">: {s.selectSpeed}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
