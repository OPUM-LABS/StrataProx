import { Copy } from 'lucide-react';
import type { CSSProperties } from 'react';
import { SPEED_COLOR } from '../../engine/speedColors.ts';
import {
  mostPorts,
  samePorts,
  speedsOf,
  withDrawn,
  withPortCount,
  withPortsLike,
  type SwitchFace,
} from '../../engine/switchFaces.ts';
import { useT } from '../../i18n/index.ts';
import { NIC_SPEED_LABEL } from '../../model/derive.ts';
import type { NicSpeed } from '../../model/schema.ts';
import { projectStore, useProject } from '../../store/projectStore.ts';
import { Button } from '../ui/Button.tsx';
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
  like,
  marked,
  onChoose,
}: {
  face: SwitchFace;
  /** Others whose ports somebody has said, to take over. */
  like: readonly SwitchFace[];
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
          value={face.ports.length}
          min={1}
          max={mostPorts(face)}
          ariaLabel={s.portsOf(face.title)}
          onChange={(count) => set(withPortCount(all(), face, count))}
        />
      </span>
      <ul aria-label={s.speeds} className="flex flex-wrap gap-1.5">
        {speedsOf(face).map(({ speed, count }) => (
          <li key={speed}>
            <button
              type="button"
              title={s.selectSpeed}
              onClick={() =>
                onChoose(face.ports.filter((p) => p.speed === speed).map((p) => p.number))
              }
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-slate-300 px-2 py-1 text-[13px] hover:border-accent-500 focus-visible:outline-2 focus-visible:outline-accent-500 dark:border-slate-700"
            >
              <SpeedMark speed={speed} />
              {count} × {t.common.num(NIC_SPEED_LABEL[speed])}
              <span className="sr-only">: {s.selectSpeed}</span>
            </button>
          </li>
        ))}
      </ul>
      {/* Two of one model are entered once. */}
      {like
        // Each kind of switch once.
        .filter((o, i) => !samePorts(o, face) && like.findIndex((x) => samePorts(x, o)) === i)
        .slice(0, 2)
        .map((o) => (
          <Button
            key={o.id}
            className="px-2! py-1! text-xs!"
            icon={<Copy className="h-3.5 w-3.5" aria-hidden />}
            onClick={() => set(withPortsLike(all(), face, o))}
          >
            {s.sameAs(o.title)}
          </Button>
        ))}
    </div>
  );
}
