import { Plus, Trash2, TriangleAlert } from 'lucide-react';
import {
  cableName,
  withItem,
  withoutItem,
  withPortSpeed,
  type FacePort,
  type Plugged,
  type SwitchFace,
} from '../../engine/switchFaces.ts';
import { useT } from '../../i18n/index.ts';
import { zodParser } from '../../lib/parsers.ts';
import { NIC_SPEED_LABEL } from '../../model/derive.ts';
import {
  MAX_SWITCH_ITEMS,
  NIC_SPEEDS,
  SwitchItemSchema,
  type NicSpeed,
} from '../../model/schema.ts';
import { useProject } from '../../store/projectStore.ts';
import { Button } from '../ui/Button.tsx';
import { Field, inputClass } from '../ui/Field.tsx';
import { FloatingCard } from '../ui/FloatingCard.tsx';
import { ValidatedInput } from '../ui/ValidatedInput.tsx';

const parseName = zodParser(SwitchItemSchema.shape.name);
const parseNote = zodParser(SwitchItemSchema.shape.note.unwrap());
const muted = 'text-xs text-slate-600 dark:text-slate-400';

/** What is in a port, or what could go there. */
export function SwitchPortCard({
  face,
  port,
  onMove,
  onClose,
}: {
  face: SwitchFace;
  port: FacePort;
  onMove: (cable: Plugged, to: FacePort) => void;
  onClose: () => void;
}) {
  const T = useT();
  const s = T.wizard.faces;
  const all = useProject((x) => x.config.switchFaces);
  const set = useProject((x) => x.setSwitchFaces);
  const speed = (x: FacePort['speed']) => T.common.num(NIC_SPEED_LABEL[x]);
  const c = port.cable;
  const own = c && all?.own?.find((o) => o.id === c.key);
  const change = (patch: Partial<NonNullable<typeof own>>) =>
    set({ ...all!, own: all!.own!.map((o) => (o === own ? { ...o, ...patch } : o)) });
  const row = c?.row;
  const vlans = row && [
    row.untagged !== null &&
      s.untagged(
        row.untagged === 'native'
          ? T.engine.checklist['prep.switches'].ports.native
          : String(row.untagged),
      ),
    row.tagged.length > 0 && s.tagged(row.tagged.join(', ')),
    row.lag && `LACP ${row.lag}`,
  ];
  const others = face.cables.filter((x) => x.key !== c?.key);
  const at = (x: Plugged) => face.ports.find((p) => p.cable?.key === x.key)?.label ?? s.noPort;
  return (
    <FloatingCard
      title={s.portTitle(port.label)}
      anchor={`[data-port="${port.number}"]`}
      spot={String(port.number)}
      width={300}
      onClose={onClose}
    >
      {c ? (
        <>
          {!own && (
            <div className="text-sm">
              <p className="font-medium break-words">{cableName(c)}</p>
              <p className={muted}>
                {[c.speed && speed(c.speed), ...(vlans || [])].filter(Boolean).join(' · ')}
              </p>
            </div>
          )}
          {port.slow && (
            <p className="flex items-start gap-1 text-xs text-amber-800 dark:text-amber-300">
              <TriangleAlert className="mt-px h-3.5 w-3.5 shrink-0" aria-hidden />
              {s.slow(speed(port.speed), speed(c.speed!))}
            </p>
          )}
          {own && (
            <>
              <Field label={s.itemName}>
                {(id) => (
                  <ValidatedInput
                    key={own.id}
                    id={id}
                    value={own.name}
                    parse={parseName}
                    placeholder={T.engine.switchFaces.other}
                    onCommit={(name) => change({ name })}
                  />
                )}
              </Field>
              <Field label={s.itemNote} hint={s.itemNoteHint}>
                {(id, hint) => (
                  <ValidatedInput
                    key={own.id}
                    id={id}
                    describedBy={hint}
                    value={own.note}
                    parse={parseNote}
                    onCommit={(note) => change({ note })}
                  />
                )}
              </Field>
            </>
          )}
          <Speed face={face} port={port} />
          <Field label={s.goesTo}>
            {(id) => (
              <select
                id={id}
                value={port.number}
                onChange={(e) => onMove(c, face.ports[Number(e.target.value) - 1]!)}
                className={inputClass}
              >
                {face.ports.map((p) => (
                  <option key={p.number} value={p.number}>
                    {p.label} · {speed(p.speed)} · {p.cable ? cableName(p.cable) : s.free}
                  </option>
                ))}
              </select>
            )}
          </Field>
          {own && (
            <Button
              variant="danger"
              className="w-fit"
              icon={<Trash2 className="h-4 w-4" aria-hidden />}
              onClick={() => {
                onClose();
                set(withoutItem(all!, own.id));
              }}
            >
              {s.removeItem(c.device)}
            </Button>
          )}
        </>
      ) : (
        <>
          <Speed face={face} port={port} />
          {others.length > 0 && (
            <Field label={s.putHere}>
              {(id) => (
                <select
                  id={id}
                  value=""
                  onChange={(e) =>
                    onMove(
                      others.find((x) => x.key === e.target.value)!,
                      port,
                    )
                  }
                  className={inputClass}
                >
                  <option value="">{s.choose}</option>
                  {others.map((x) => (
                    <option key={x.key} value={x.key}>
                      {cableName(x)} ({at(x)})
                    </option>
                  ))}
                </select>
              )}
            </Field>
          )}
          <Button
            className="w-fit"
            icon={<Plus className="h-4 w-4" aria-hidden />}
            disabled={(all?.own?.length ?? 0) >= MAX_SWITCH_ITEMS}
            onClick={() => set(withItem(all, face, port.number).next)}
          >
            {s.addItem}
          </Button>
        </>
      )}
    </FloatingCard>
  );
}

/** What this one port can do; the others of its kind keep theirs. */
function Speed({ face, port }: { face: SwitchFace; port: FacePort }) {
  const t = useT();
  const all = useProject((x) => x.config.switchFaces);
  const set = useProject((x) => x.setSwitchFaces);
  return (
    <Field label={t.wizard.faces.portSpeed}>
      {(id) => (
        <select
          id={id}
          value={port.speed}
          onChange={(e) => set(withPortSpeed(all, face, port, e.target.value as NicSpeed))}
          className={inputClass}
        >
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
