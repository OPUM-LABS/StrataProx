import { Plus, Trash2 } from 'lucide-react';
import { wasThere } from '../../engine/guestCompare.ts';
import { guestsIn, guestVlans, takenVlans } from '../../engine/guestVlans.ts';
import { useT } from '../../i18n/index.ts';
import { parseVlanId, zodParser, type ParseResult } from '../../lib/parsers.ts';
import { GuestVlanSchema, MAX_GUEST_VLANS, type GuestVlan } from '../../model/schema.ts';
import { useProject } from '../../store/projectStore.ts';
import { Button } from '../ui/Button.tsx';
import { Field } from '../ui/Field.tsx';
import { SubPanel } from '../ui/SubPanel.tsx';
import { ValidatedInput } from '../ui/ValidatedInput.tsx';

const parseName = zodParser(GuestVlanSchema.shape.name);
const parseSubnet = zodParser(GuestVlanSchema.shape.subnet);

/** Further networks for guests without SDN: name, VLAN and subnet, like a port group. */
export function GuestVlans() {
  const config = useProject((s) => s.config);
  const add = useProject((s) => s.addGuestVlan);
  const t = useT().wizard.guestVlans;
  const list = guestVlans(config);
  return (
    <SubPanel
      title={t.title}
      field="network.guestVlans"
      meta={
        <Button
          icon={<Plus className="h-4 w-4" aria-hidden />}
          onClick={add}
          disabled={list.length >= MAX_GUEST_VLANS}
        >
          {t.add}
        </Button>
      }
    >
      <div className="flex flex-col gap-3 px-4 py-3.5">
        <p className="text-sm text-slate-600 dark:text-slate-400">{t.text}</p>
        {list.length > 0 && (
          <ul className="flex flex-col divide-y divide-slate-200 dark:divide-slate-800">
            {list.map((v, i) => (
              // By its place: the number is what somebody may be typing.
              <Row key={i} network={v} />
            ))}
          </ul>
        )}
      </div>
    </SubPanel>
  );
}

function Row({ network: v }: { network: GuestVlan }) {
  const config = useProject((s) => s.config);
  const guests = useProject((s) => s.guests);
  const change = useProject((s) => s.changeGuestVlan);
  const remove = useProject((s) => s.removeGuestVlan);
  const t = useT().wizard.guestVlans;
  const on = guestsIn(config, v.vlan, guests);
  const there = on.filter(wasThere);
  const parse = (text: string): ParseResult<number> => {
    const r = parseVlanId(text);
    if (!r.ok) return r;
    // Without a number it would be the network of the bridge itself.
    if (r.value === null) return { ok: false, error: t.vlanNeeded };
    // Another number for a network with VMs in it would only be true on paper.
    if (r.value !== v.vlan && there.length > 0)
      return { ok: false, error: t.guestsInIt(there.map((g) => g.name || String(g.id)).join(', ')) }; // prettier-ignore
    return takenVlans(config, v.vlan).has(r.value)
      ? { ok: false, error: t.taken }
      : { ok: true, value: r.value };
  };
  const name = v.name || `VLAN ${v.vlan}`;
  return (
    <li className="grid items-end gap-4 py-3 first:pt-0 last:pb-0 sm:grid-cols-[minmax(0,2fr)_7rem_minmax(0,2fr)_auto]">
      <Field label={t.name}>
        {(fid) => (
          <ValidatedInput
            id={fid}
            value={v.name}
            parse={parseName}
            onCommit={(next) => change(v.vlan, { name: next })}
            placeholder={t.namePlaceholder}
          />
        )}
      </Field>
      <Field label={t.vlan}>
        {(fid) => (
          <ValidatedInput
            id={fid}
            value={v.vlan}
            format={String}
            parse={parse}
            onCommit={(vlan) => change(v.vlan, { vlan })}
            mono
          />
        )}
      </Field>
      <Field label={t.subnet}>
        {(fid) => (
          <ValidatedInput
            id={fid}
            value={v.subnet}
            parse={parseSubnet}
            onCommit={(subnet) => change(v.vlan, { subnet })}
            mono
          />
        )}
      </Field>
      <Button
        variant="ghost"
        icon={<Trash2 className="h-4 w-4" aria-hidden />}
        aria-label={t.remove(name)}
        title={t.remove(name)}
        onClick={() => {
          const names = on.map((g) => g.name || String(g.id)).join(', ');
          if (on.length === 0 || window.confirm(t.inUse(name, names))) remove(v.vlan);
        }}
      />
    </li>
  );
}
