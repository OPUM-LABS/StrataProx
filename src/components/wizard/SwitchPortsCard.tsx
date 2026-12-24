import { Plus, Trash2, TriangleAlert } from 'lucide-react';
import {
  portList,
  withItems,
  withoutItems,
  type FacePort,
  type SwitchFace,
} from '../../engine/switchFaces.ts';
import { useT } from '../../i18n/index.ts';
import { zodParser } from '../../lib/parsers.ts';
import { MAX_SWITCH_ITEMS, SwitchItemSchema, type SwitchItem } from '../../model/schema.ts';
import { useProject } from '../../store/projectStore.ts';
import { Button } from '../ui/Button.tsx';
import { Field } from '../ui/Field.tsx';
import { FloatingCard } from '../ui/FloatingCard.tsx';
import { ValidatedInput } from '../ui/ValidatedInput.tsx';
import { PortSpeed } from './PortSpeed.tsx';

const parse = {
  name: zodParser(SwitchItemSchema.shape.name),
  note: zodParser(SwitchItemSchema.shape.note.unwrap()),
};
const muted = 'text-xs text-slate-600 dark:text-slate-400';

/** What can be changed for several ports at once. */
export function SwitchPortsCard({
  face,
  ports,
  onClose,
}: {
  face: SwitchFace;
  ports: readonly FacePort[];
  onClose: () => void;
}) {
  const T = useT();
  const s = T.wizard.faces;
  const all = useProject((x) => x.config.switchFaces);
  const set = useProject((x) => x.setSwitchFaces);
  const free = ports.filter((p) => !p.cable);
  const cables = ports.length - free.length;
  const slow = ports.filter((p) => p.slow).length;
  const ids = ports.flatMap((p) => (p.cable?.of === 'own' ? [p.cable.key] : []));
  const own = (all?.own ?? []).filter((o) => ids.includes(o.id));
  const same = (key: 'name' | 'note') => own.every((o) => o[key] === own[0]![key]);
  const change = (patch: Partial<SwitchItem>) =>
    set({ ...all!, own: all!.own!.map((o) => (ids.includes(o.id) ? { ...o, ...patch } : o)) });
  const field = (key: 'name' | 'note', label: string, placeholder?: string) => (
    <Field label={label}>
      {(id) => (
        <ValidatedInput
          key={ids.join()}
          id={id}
          value={same(key) ? own[0]![key] : ''}
          parse={parse[key]}
          placeholder={same(key) ? placeholder : s.different}
          onCommit={(value) => change({ [key]: value })}
        />
      )}
    </Field>
  );
  return (
    <FloatingCard
      title={s.portsTitle(ports.length)}
      anchor="[data-front]"
      side="underRight"
      width={300}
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
      <PortSpeed face={face} ports={ports} />
      {own.length > 0 && (
        <>
          {field('name', s.itemsName(own.length), T.engine.switchFaces.other)}
          {field('note', s.itemNote)}
        </>
      )}
      <div className="flex flex-wrap gap-2">
        {free.length > 0 && (
          <Button
            icon={<Plus className="h-4 w-4" aria-hidden />}
            disabled={(all?.own?.length ?? 0) + free.length > MAX_SWITCH_ITEMS}
            onClick={() => set(withItems(all, face, free))}
          >
            {s.addItems(free.length)}
          </Button>
        )}
        {own.length > 0 && (
          <Button
            variant="danger"
            icon={<Trash2 className="h-4 w-4" aria-hidden />}
            onClick={() => set(withoutItems(all!, ids))}
          >
            {s.removeItems(own.length)}
          </Button>
        )}
      </div>
    </FloatingCard>
  );
}
