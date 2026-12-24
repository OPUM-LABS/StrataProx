import { Plus, Trash2 } from 'lucide-react';
import { useMemo } from 'react';
import { bridgeNameTaken, moreBridges } from '../../engine/moreBridges.ts';
import { portViews, type PortView } from '../../engine/perServer.ts';
import { portCards } from '../../engine/portPlan.ts';
import { useNetworkPlan } from '../../engine/useNetworkPlan.ts';
import { useT } from '../../i18n/index.ts';
import { zodParser, type ParseResult } from '../../lib/parsers.ts';
import { NIC_SPEED_LABEL } from '../../model/derive.ts';
import { MAX_MORE_BRIDGES, MoreBridgeSchema, type MoreBridge } from '../../model/schema.ts';
import { useProject } from '../../store/projectStore.ts';
import { Button } from '../ui/Button.tsx';
import { Field, inputClass } from '../ui/Field.tsx';
import { SubPanel } from '../ui/SubPanel.tsx';
import { Toggle } from '../ui/Toggle.tsx';
import { ValidatedInput } from '../ui/ValidatedInput.tsx';

const parseName = zodParser(MoreBridgeSchema.shape.name);
const parseNote = zodParser(MoreBridgeSchema.shape.note);
const parseSubnet = zodParser(MoreBridgeSchema.shape.subnet);

/** Bridges for guests beside the main one, each with the port it is on. */
export function MoreBridges() {
  const config = useProject((s) => s.config);
  const add = useProject((s) => s.addBridge);
  const t = useT().wizard.bridges;
  const bridges = moreBridges(config);
  const plan = useNetworkPlan();
  const views = useMemo(() => portViews(config, plan), [config, plan]);
  return (
    <SubPanel
      title={t.title}
      field="network.bridges"
      meta={
        <Button
          icon={<Plus className="h-4 w-4" aria-hidden />}
          onClick={add}
          disabled={bridges.length >= MAX_MORE_BRIDGES}
        >
          {t.add}
        </Button>
      }
    >
      <div className="flex flex-col gap-4 px-4 py-3.5">
        <p className="text-sm text-slate-600 dark:text-slate-400">{t.text}</p>
        {bridges.length > 0 && (
          <ul className="flex flex-col divide-y divide-slate-200 dark:divide-slate-800">
            {bridges.map((b) => (
              <Row key={b.name} bridge={b} views={views} />
            ))}
          </ul>
        )}
      </div>
    </SubPanel>
  );
}

/** The port the bridge is on, of the servers that call their ports alike. */
function PortField({
  bridge: b,
  view: { config, plan, node, hosts },
  several,
}: {
  bridge: MoreBridge;
  view: PortView;
  several: boolean;
}) {
  const move = useProject((s) => s.moveBridge);
  const T = useT();
  const t = T.wizard.bridges;
  const cards = portCards(config, plan).filter((c) => c.link);
  const at = cards.find((c) => c.link!.bridge === b.name);
  // The main bridge has its ports, and a port has one bridge.
  const free = cards.filter((c) => c === at || !c.link!.bridge);
  return (
    <Field label={several ? t.portOn(hosts) : t.port}>
      {(id) => (
        <select
          id={id}
          className={inputClass}
          value={at?.ref ?? ''}
          onChange={(e) => move(b.name, e.target.value || null, node)}
        >
          <option value="">{several ? t.noPortHere : t.noPort}</option>
          {free.map((c) => (
            <option key={c.ref} value={c.ref}>
              {c.link!.name} · {T.common.num(NIC_SPEED_LABEL[c.ports[0]!.speed])}
            </option>
          ))}
        </select>
      )}
    </Field>
  );
}

function Row({ bridge: b, views }: { bridge: MoreBridge; views: PortView[] }) {
  const config = useProject((s) => s.config);
  const guests = useProject((s) => s.guests);
  const change = useProject((s) => s.changeBridge);
  const remove = useProject((s) => s.removeBridge);
  const t = useT().wizard.bridges;
  const several = views.length > 1;
  const parse = (text: string): ParseResult<string> => {
    const r = parseName(text);
    return r.ok && bridgeNameTaken(config, r.value, b.name) ? { ok: false, error: t.taken } : r;
  };
  const uses = (id: string) => id === b.name || id.startsWith(`${b.name} VLAN `);
  const on = guests.filter((g) => uses(g.network) || g.nets.some((n) => uses(n.network)));
  return (
    <li className="flex flex-col gap-3 py-4 first:pt-0 last:pb-0">
      <div className={`grid gap-4 sm:grid-cols-2 ${several ? 'xl:grid-cols-3' : 'xl:grid-cols-4'}`}>
        <Field label={t.name}>
          {(id) => (
            <ValidatedInput
              id={id}
              value={b.name}
              parse={parse}
              onCommit={(name) => change(b.name, { name })}
              mono
            />
          )}
        </Field>
        <Field label={t.note}>
          {(id) => (
            <ValidatedInput
              id={id}
              value={b.note}
              parse={parseNote}
              onCommit={(note) => change(b.name, { note })}
              placeholder={t.notePlaceholder}
            />
          )}
        </Field>
        {!several && <PortField bridge={b} view={views[0]!} several={false} />}
        <Field label={t.subnet} hint={t.subnetHint}>
          {(id, hint) => (
            <ValidatedInput
              id={id}
              describedBy={hint}
              value={b.subnet}
              parse={parseSubnet}
              onCommit={(subnet) => change(b.name, { subnet })}
              mono
            />
          )}
        </Field>
      </div>
      {several && (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {views.map((v) => (
            <PortField key={v.node} bridge={b} view={v} several />
          ))}
        </div>
      )}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Toggle
          label={t.vlans}
          checked={b.vlanAware}
          onChange={(vlanAware) => change(b.name, { vlanAware })}
        />
        <Button
          variant="ghost"
          icon={<Trash2 className="h-4 w-4" aria-hidden />}
          aria-label={t.remove(b.name)}
          title={t.remove(b.name)}
          onClick={() => {
            const names = on.map((g) => g.name || String(g.id)).join(', ');
            if (on.length === 0 || window.confirm(t.inUse(b.name, names))) remove(b.name);
          }}
        />
      </div>
    </li>
  );
}
