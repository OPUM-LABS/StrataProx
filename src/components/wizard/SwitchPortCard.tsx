// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { toHash } from '../../lib/hashNav.ts';
import { goToElement } from '../../lib/focusField.ts';
import { usePortToOpen } from '../../store/portToOpen.ts';
import { ArrowRight, Plus, Trash2, TriangleAlert } from 'lucide-react';
import {
  cableName,
  withItem,
  withoutItems,
  withDrawn,
  withPortPlug,
  type FacePort,
  type Plugged,
  type SwitchFace,
} from '../../engine/switchFaces.ts';
import { staysHere, withPairCables } from '../../engine/plugIn.ts';
import { switchLags } from '../../engine/switchLags.ts';
import { useNetworkPlan } from '../../engine/useNetworkPlan.ts';
import { takesModule, cableKinds } from '../../engine/cables.ts';
import { isBlocked, misfitOf, onlySlots, plugName, plugOf } from '../../engine/plugs.ts';
import { deviceOfItem } from '../../engine/switchItems.ts';
import { useLocale, useT } from '../../i18n/index.ts';
import { zodParser } from '../../lib/parsers.ts';
import { NIC_SPEED_LABEL } from '../../model/derive.ts';
import {
  MAX_SWITCH_ITEMS,
  SwitchItemSchema,
  type CableKind,
  type SwitchId,
} from '../../model/schema.ts';
import { useProject } from '../../store/projectStore.ts';
import { Button } from '../ui/Button.tsx';
import { Field, inputClass } from '../ui/Field.tsx';
import { FloatingCard } from '../ui/FloatingCard.tsx';
import { ValidatedInput } from '../ui/ValidatedInput.tsx';
import { CableVlans } from './CableVlans.tsx';
import { PlugIn } from './PlugIn.tsx';
import { PortSpeed } from './PortSpeed.tsx';

const MODULE_CHOICE = 'module';

const parseName = zodParser(SwitchItemSchema.shape.name);
const parseNote = zodParser(SwitchItemSchema.shape.note.unwrap());
const muted = 'text-xs text-slate-600 dark:text-slate-400';

/** What is in a port, or what could go there. */
export function SwitchPortCard({
  face,
  faces,
  port,
  onMove,
  onAway,
  onClose,
}: {
  face: SwitchFace;
  /** Every switch, as something can come from there or lead there. */
  faces: readonly SwitchFace[];
  port: FacePort;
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
  const setCable = useProject((x) => x.setDeviceCable);
  const changeSwitches = useProject((x) => x.changeSwitches);
  const oneLeft = config.network.switch.pairCables === 1;
  const speed = (x: FacePort['speed']) => T.common.num(NIC_SPEED_LABEL[x]);
  const c = port.cable;
  const own = c && all.own?.find((o) => o.id === c.key);
  /** Its name is its own: a device of the project has it from there. */
  const named = own && deviceOfItem(config, own, locale) === null;
  const change = (patch: Partial<NonNullable<typeof own>>) =>
    set({ ...all, own: all.own!.map((o) => (o === own ? { ...o, ...patch } : o)) });
  const row = c?.row;
  const lag = c && switchLags(config, faces).get(face.id)?.get(c.key);
  const plan = useNetworkPlan();
  const elsewhere = c
    ? faces
        .filter((f) => f.id !== face.id)
        .map((f) => ({ f, stays: staysHere(config, plan, c, f.id) }))
    : [];
  const [reason] = elsewhere;
  return (
    <FloatingCard
      title={s.portTitle(port.label)}
      anchor={`[data-port="${port.number}"]`}
      spot={String(port.number)}
      within="[data-front]"
      width={360}
      onClose={onClose}
    >
      {c ? (
        <>
          {!named && (
            <div className="text-sm">
              <p className="font-medium break-words">{cableName(c)}</p>
              <p className={muted}>
                {[
                  c.speed && speed(c.speed),
                  c.plug && plugName(c.plug, c.speed ?? port.speed),
                  row?.lag && `LACP ${row.lag}`,
                  lag && `LAG ${lag}`,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
              {c.far && <p className={muted}>{s.otherEnd}</p>}
            </div>
          )}
          <CableVlans face={face} faces={faces} ports={[port]} />
          {port.slow && (
            <p className="flex items-start gap-1 text-xs text-amber-800 dark:text-amber-300">
              <TriangleAlert className="mt-px h-3.5 w-3.5 shrink-0" aria-hidden />
              {s.slow(speed(port.speed), speed(c.speed!))}
            </p>
          )}
          {port.misfit && (
            <div className="flex flex-col items-start gap-2">
              <p
                className={`flex items-start gap-1 text-xs ${isBlocked(port.misfit) ? 'text-red-700 dark:text-red-400' : 'text-amber-800 dark:text-amber-300'}`}
              >
                <TriangleAlert className="mt-px h-3.5 w-3.5 shrink-0" aria-hidden />
                {s.misfit[port.misfit](
                  plugName(c.plug!, c.speed ?? port.speed),
                  plugName(port.plug, port.speed),
                )}
              </p>
              {!onlySlots(port.speed) && c.plug !== port.plug && (
                <Button
                  className="px-2! py-1! text-xs!"
                  onClick={() => set(withPortPlug(all, face, [port], c.plug!))}
                >
                  {s.portIs(plugName(c.plug!, port.speed))}
                </Button>
              )}
            </div>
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
          {c.of === 'server' && c.row && (
            <Button
              className="w-fit"
              icon={<ArrowRight className="h-4 w-4" aria-hidden />}
              onClick={() => {
                const { node } = c.row!;
                onClose();
                usePortToOpen.getState().ask({ node, ref: c.key.split('/')[1]! });
                goToElement(toHash({ view: 'wizard', step: 'network' }), [`[data-servers~="${node}"]`]); // prettier-ignore
              }}
            >
              {s.itsCable}: {s.atServer}
            </Button>
          )}
          {c.order && c.speed && (
            <Field label={c.of === 'peer' ? s.theirCables : s.itsCable}>
              {(id) => (
                <select
                  id={id}
                  value={c.order!.module ? MODULE_CHOICE : c.order!.kind}
                  onChange={(e) => setCable(c.order!.key, e.target.value === MODULE_CHOICE ? { kind: 'copper', module: true } : { kind: e.target.value as CableKind })} // prettier-ignore
                  className={inputClass}
                >
                  {cableKinds(c.speed!).map((k) => (
                    <option key={k} value={k}>
                      {plugName(plugOf(k), c.speed!)}, {T.wizard.cable.row[k]}
                    </option>
                  ))}
                  {/* Its own port is a slot, and the switch has a jack. */}
                  {c.of === 'device' && takesModule(c.speed!) && (
                    <option value={MODULE_CHOICE}>
                      {plugName('sfp', c.speed!)}, {T.wizard.cable.withModule}
                    </option>
                  )}
                </select>
              )}
            </Field>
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
                  <option
                    key={p.number}
                    value={p.number}
                    disabled={p !== port && isBlocked(misfitOf(c, p))}
                  >
                    {p.label} · {speed(p.speed)} {plugName(p.plug, p.speed)} ·{' '}
                    {p.cable ? cableName(p.cable) : s.free}
                  </option>
                ))}
              </select>
            )}
          </Field>
          {elsewhere.some((e) => e.stays === null) ? (
            <Field label={s.onSwitch}>
              {(id) => (
                <select
                  id={id}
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
          {!own && c.of === 'peer' && (
            <>
              <p className={muted}>{oneLeft ? s.peerOne : s.peerTwo}</p>
              <Button
                variant={oneLeft ? 'secondary' : 'danger'}
                className="w-fit"
                icon={
                  oneLeft ? (
                    <Plus className="h-4 w-4" aria-hidden />
                  ) : (
                    <Trash2 className="h-4 w-4" aria-hidden />
                  )
                }
                onClick={() => {
                  onClose();
                  changeSwitches((x) => withPairCables(x, face, oneLeft ? null : c.key), true);
                }}
              >
                {oneLeft ? s.peerSecond : s.removeCable}
              </Button>
            </>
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
          <CableVlans face={face} faces={faces} ports={[port]} />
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
