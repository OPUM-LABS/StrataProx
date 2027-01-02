// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { Plus, Trash2, TriangleAlert } from 'lucide-react';
import {
  portList,
  sharedItemName,
  withItemNames,
  withItems,
  withoutItems,
  withDrawn,
  type FacePort,
  type SwitchFace,
} from '../../engine/switchFaces.ts';
import { useT } from '../../i18n/index.ts';
import { zodParser } from '../../lib/parsers.ts';
import { MAX_SWITCH_ITEMS, SwitchItemSchema } from '../../model/schema.ts';
import { useProject } from '../../store/projectStore.ts';
import { Button } from '../ui/Button.tsx';
import { Field } from '../ui/Field.tsx';
import { FloatingCard } from '../ui/FloatingCard.tsx';
import { ValidatedInput } from '../ui/ValidatedInput.tsx';
import { CableVlans } from './CableVlans.tsx';
import { PortSpeed } from './PortSpeed.tsx';

const parseName = zodParser(SwitchItemSchema.shape.name);
const parseNote = zodParser(SwitchItemSchema.shape.note.unwrap());
const muted = 'text-xs text-slate-600 dark:text-slate-400';

/** What can be changed for several ports at once. */
export function SwitchPortsCard({
  face,
  faces,
  ports,
  onClose,
}: {
  face: SwitchFace;
  faces: readonly SwitchFace[];
  ports: readonly FacePort[];
  onClose: () => void;
}) {
  const T = useT();
  const s = T.wizard.faces;
  const stored = useProject((x) => x.config.switchFaces);
  const all = withDrawn(stored, face);
  const set = useProject((x) => x.setSwitchFaces);
  const free = ports.filter((p) => !p.cable);
  const cables = ports.length - free.length;
  const slow = ports.filter((p) => p.slow).length;
  const ids = ports.flatMap((p) => (p.cable?.of === 'own' ? [p.cable.key] : []));
  // In the order of the ports, so that the numbers of their names go along.
  const own = ids.flatMap((id) => all.own?.find((o) => o.id === id) ?? []);
  const name = sharedItemName(own.map((o) => o.name));
  const note = own.every((o) => o.note === own[0]!.note) ? (own[0]?.note ?? '') : null;
  return (
    <FloatingCard
      title={s.portsTitle(ports.length)}
      anchor="[data-front]"
      side="underRight"
      width={360}
      quiet
      onClose={onClose}
    >
      <p className={`break-words ${muted}`}>
        {portList(ports)}
        {cables > 1 && <span className="mt-1 block">{s.dragTogether}</span>}
      </p>
      {slow > 0 && (
        <p className="flex items-start gap-1 text-xs text-amber-800 dark:text-amber-300">
          <TriangleAlert className="mt-px h-3.5 w-3.5 shrink-0" aria-hidden />
          {s.slowSome(slow)}
        </p>
      )}
      <CableVlans face={face} faces={faces} ports={ports} />
      <PortSpeed face={face} ports={ports} />
      {own.length > 0 && (
        <>
          <Field
            label={s.itemsName(own.length)}
            hint={own.length > 1 ? s.itemsNumbered : undefined}
            always
          >
            {(id, hint) => (
              <ValidatedInput
                key={ids.join()}
                id={id}
                describedBy={hint}
                value={name ?? ''}
                parse={parseName}
                placeholder={name === null ? s.different : T.engine.switchFaces.other}
                onCommit={(next) => set(withItemNames(all, ids, next))}
              />
            )}
          </Field>
          <Field label={s.itemNote}>
            {(id) => (
              <ValidatedInput
                key={ids.join()}
                id={id}
                value={note ?? ''}
                parse={parseNote}
                placeholder={note === null ? s.different : undefined}
                onCommit={(next) =>
                  set({
                    ...all,
                    own: all.own!.map((o) => (ids.includes(o.id) ? { ...o, note: next } : o)),
                  })
                }
              />
            )}
          </Field>
        </>
      )}
      <div className="flex flex-wrap gap-2">
        {free.length > 0 && (
          <Button
            icon={<Plus className="h-4 w-4" aria-hidden />}
            disabled={(all.own?.length ?? 0) + free.length > MAX_SWITCH_ITEMS}
            onClick={() => set(withItems(all, face, free))}
          >
            {s.addItems(free.length)}
          </Button>
        )}
        {own.length > 0 && (
          <Button
            variant="danger"
            icon={<Trash2 className="h-4 w-4" aria-hidden />}
            onClick={() => set(withoutItems(all, ids))}
          >
            {s.removeItems(own.length)}
          </Button>
        )}
      </div>
    </FloatingCard>
  );
}
