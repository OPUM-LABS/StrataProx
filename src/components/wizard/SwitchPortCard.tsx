import { Plus, Trash2, TriangleAlert } from 'lucide-react';
import {
  cableName,
  withItem,
  withoutItems,
  withDrawn,
  type FacePort,
  type Plugged,
  type SwitchFace,
} from '../../engine/switchFaces.ts';
import { goAlong, staysHere } from '../../engine/plugIn.ts';
import type { PortVlans } from '../../engine/portVlans.ts';
import { useNetworkPlan } from '../../engine/useNetworkPlan.ts';
import { deviceOfItem } from '../../engine/switchItems.ts';
import { useLocale, useT } from '../../i18n/index.ts';
import { zodParser } from '../../lib/parsers.ts';
import { NIC_SPEED_LABEL } from '../../model/derive.ts';
import { MAX_SWITCH_ITEMS, SwitchItemSchema, type SwitchId } from '../../model/schema.ts';
import { useProject } from '../../store/projectStore.ts';
import { Button } from '../ui/Button.tsx';
import { Field, inputClass } from '../ui/Field.tsx';
import { FloatingCard } from '../ui/FloatingCard.tsx';
import { ValidatedInput } from '../ui/ValidatedInput.tsx';
import { PlugIn } from './PlugIn.tsx';
import { PortSpeed } from './PortSpeed.tsx';
import { vlanWord } from './vlanWords.ts';

const parseName = zodParser(SwitchItemSchema.shape.name);
const parseNote = zodParser(SwitchItemSchema.shape.note.unwrap());
const muted = 'text-xs text-slate-600 dark:text-slate-400';

/** What is in a port, or what could go there. */
export function SwitchPortCard({
  face,
  faces,
  port,
  vlans,
  colorOf,
  onMove,
  onAway,
  onClose,
}: {
  face: SwitchFace;
  /** Every switch, as something can come from there or lead there. */
  faces: readonly SwitchFace[];
  port: FacePort;
  /** By cable. */
  vlans: ReadonlyMap<string, PortVlans>;
  colorOf: (vlan: string) => string;
  onMove: (cable: Plugged, to: FacePort) => void;
  /** To another switch, into a port StrataProx finds. */
  onAway: (cable: Plugged, to: SwitchId) => void;
  onClose: () => void;
}) {
  const T = useT();
  const s = T.wizard.faces;
  const config = useProject((x) => x.config);
  const locale = useLocale();
  const all = withDrawn(config.switchFaces, face);
  const set = useProject((x) => x.setSwitchFaces);
  const speed = (x: FacePort['speed']) => T.common.num(NIC_SPEED_LABEL[x]);
  const c = port.cable;
  const own = c && all.own?.find((o) => o.id === c.key);
  /** Its name is its own: a device of the project has it from there. */
  const named = own && deviceOfItem(config, own, locale) === null;
  const change = (patch: Partial<NonNullable<typeof own>>) =>
    set({ ...all, own: all.own!.map((o) => (o === own ? { ...o, ...patch } : o)) });
  const row = c?.row;
  const v = c ? vlans.get(c.key) : undefined;
  const plan = useNetworkPlan();
  const elsewhere = c
    ? faces
        .filter((f) => f.id !== face.id)
        .map((f) => ({ f, stays: staysHere(config, plan, c, f.id) }))
    : [];
  const [reason] = elsewhere;
  const others = c ? goAlong(face, c).length : 0;
  return (
    <FloatingCard
      title={s.portTitle(port.label)}
      anchor={`[data-port="${port.number}"]`}
      spot={String(port.number)}
      within="[data-front]"
      width={300}
      onClose={onClose}
    >
      {c ? (
        <>
          {!named && (
            <div className="text-sm">
              <p className="font-medium break-words">{cableName(c)}</p>
              <p className={muted}>
                {[c.speed && speed(c.speed), row?.lag && `LACP ${row.lag}`]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
              {c.far && <p className={muted}>{s.otherEnd}</p>}
            </div>
          )}
          {v && (
            <ul className="flex flex-wrap gap-x-3 gap-y-1 text-xs">
              {[...(v.untagged === null ? [] : [v.untagged]), ...v.tagged].map((x, i) => (
                <li key={x} className="flex items-center gap-1.5">
                  <span
                    aria-hidden
                    className={`shrink-0 ${i === 0 && v.untagged !== null ? 'h-1 w-3.5' : 'h-2 w-2 rounded-[1px]'}`}
                    style={{ background: colorOf(String(x)) }}
                  />
                  {vlanWord(x, i === 0 && v.untagged !== null, T)}
                </li>
              ))}
            </ul>
          )}
          {port.slow && (
            <p className="flex items-start gap-1 text-xs text-amber-800 dark:text-amber-300">
              <TriangleAlert className="mt-px h-3.5 w-3.5 shrink-0" aria-hidden />
              {s.slow(speed(port.speed), speed(c.speed!))}
            </p>
          )}
          {own && (
            <>
              {named && (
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
              )}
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
          <PortSpeed face={face} ports={[port]} />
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
          {elsewhere.some((e) => e.stays === null) ? (
            <Field label={s.onSwitch} hint={others > 0 ? s.allServers(others + 1) : undefined}>
              {(id, hint) => (
                <select
                  id={id}
                  aria-describedby={hint}
                  value={face.id}
                  onChange={(e) => {
                    onClose();
                    onAway(c, e.target.value as SwitchId);
                  }}
                  className={inputClass}
                >
                  <option value={face.id}>{face.title}</option>
                  {elsewhere.map(({ f, stays }) => (
                    <option key={f.id} value={f.id} disabled={stays !== null}>
                      {stays ? `${f.title} (${s.stays[stays]})` : f.title}
                    </option>
                  ))}
                </select>
              )}
            </Field>
          ) : (
            reason?.stays && <p className={muted}>{s.stays[reason.stays]}</p>
          )}
          {own && (
            <Button
              variant="danger"
              className="w-fit"
              icon={<Trash2 className="h-4 w-4" aria-hidden />}
              onClick={() => {
                onClose();
                set(withoutItems(all, [own.id]));
              }}
            >
              {named ? s.removeItem(c.device) : s.removeCable}
            </Button>
          )}
        </>
      ) : (
        <>
          <PortSpeed face={face} ports={[port]} />
          <PlugIn face={face} faces={faces} port={port} onMove={onMove} />
          <Button
            className="w-fit"
            icon={<Plus className="h-4 w-4" aria-hidden />}
            disabled={(all.own?.length ?? 0) >= MAX_SWITCH_ITEMS}
            onClick={() => set(withItem(all, face, port.number).next)}
          >
            {s.addItem}
          </Button>
        </>
      )}
    </FloatingCard>
  );
}
