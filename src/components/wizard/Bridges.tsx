import { Plus, Trash2 } from 'lucide-react';
import { useMemo, type ReactNode } from 'react';
import { mainBridge } from '../../engine/mainBridge.ts';
import { bridgeNameTaken, moreBridges } from '../../engine/moreBridges.ts';
import { portViews, type PortView } from '../../engine/perServer.ts';
import { portCards } from '../../engine/portPlan.ts';
import { useNetworkPlan } from '../../engine/useNetworkPlan.ts';
import { useT } from '../../i18n/index.ts';
import { zodParser, type ParseResult } from '../../lib/parsers.ts';
import { NIC_SPEED_LABEL } from '../../model/derive.ts';
import {
  BridgeNameSchema,
  MAX_MORE_BRIDGES,
  MoreBridgeSchema,
  type MoreBridge,
} from '../../model/schema.ts';
import { useProject } from '../../store/projectStore.ts';
import { AssumedMark } from '../ui/AssumedMark.tsx';
import { Button } from '../ui/Button.tsx';
import { Field, inputClass } from '../ui/Field.tsx';
import { Info } from '../ui/Info.tsx';
import { PanelRow, SubPanel } from '../ui/SubPanel.tsx';
import { ValidatedInput } from '../ui/ValidatedInput.tsx';

const parseMain = zodParser(BridgeNameSchema);
const parseName = zodParser(MoreBridgeSchema.shape.name);
const parseNote = zodParser(MoreBridgeSchema.shape.note);
const parseSubnet = zodParser(MoreBridgeSchema.shape.subnet);

const COLS = '@lg:grid-cols-[7rem_minmax(0,1fr)_minmax(0,1.1fr)_7.5rem_2rem]';
const muted = 'text-xs text-slate-600 dark:text-slate-400';

/** Every bridge guests can be on, with its port: the one of all networks first. */
export function Bridges() {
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
      <PanelRow cols={1} note={t.text}>
        <div>
          <div aria-hidden className={`hidden gap-x-3 pb-1 font-medium @lg:grid ${muted} ${COLS}`}>
            <span>{t.name}</span>
            <span>{t.note}</span>
            <span>{t.port}</span>
          </div>
          <ul className="divide-y divide-slate-200 dark:divide-slate-800">
            <Main views={views} />
            {bridges.map((b) => (
              <Further key={b.name} bridge={b} views={views} />
            ))}
          </ul>
        </div>
      </PanelRow>
    </SubPanel>
  );
}

/** One bridge: a line on a wide panel, two columns on a narrow one. */
function Line({
  name,
  note,
  port,
  vlans,
  action,
  children,
}: {
  name: ReactNode;
  note: ReactNode;
  port: ReactNode;
  vlans: ReactNode;
  action?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <li className="flex flex-col gap-3 py-2">
      <div className={`grid grid-cols-2 items-center gap-x-3 gap-y-2 ${COLS}`}>
        <div className="min-w-0">{name}</div>
        <div className="min-w-0 text-sm">{note}</div>
        <div className="min-w-0 text-sm">{port}</div>
        <div className="min-w-0">{vlans}</div>
        <div className="justify-self-end @max-lg:col-span-2 @max-lg:empty:hidden">{action}</div>
      </div>
      {children}
    </li>
  );
}

function Aware({
  of,
  checked,
  onChange,
  children,
}: {
  of: string;
  checked: boolean;
  onChange: (on: boolean) => void;
  children?: ReactNode;
}) {
  const t = useT().wizard.bridges;
  return (
    <span className="flex items-center gap-1 text-xs whitespace-nowrap">
      <label className="flex cursor-pointer items-center gap-1.5">
        <input
          type="checkbox"
          checked={checked}
          onChange={(e) => onChange(e.target.checked)}
          aria-label={t.awareOf(of)}
          className="accent-accent-500"
        />
        {t.aware}
      </label>
      {children}
    </span>
  );
}

/** The one that carries the networks of the VMs; its port is moved in the picture. */
function Main({ views }: { views: PortView[] }) {
  const T = useT();
  const t = T.wizard.bridges;
  const config = useProject((s) => s.config);
  const setBridge = useProject((s) => s.setBridge);
  const updateFeatures = useProject((s) => s.updateFeatures);
  const name = mainBridge(config);
  const ports = [...new Set(views.map((v) => v.plan.bridges[0]?.port ?? ''))].filter(Boolean);
  return (
    <Line
      name={
        <div data-field="network.bridge">
          <ValidatedInput
            value={name}
            parse={parseMain}
            onCommit={setBridge}
            ariaLabel={t.nameOf(name)}
            mono
          />
          <AssumedMark field="network.bridge" />
        </div>
      }
      note={
        <>
          {t.main} <Info of={T.wizard.network.bridge}>{T.wizard.network.bridgeHint}</Info>
        </>
      }
      port={
        <span translate="no" className="font-mono text-[13px]">
          {ports.join(' / ')}
        </span>
      }
      vlans={
        <div data-field="backup.features.vlanAwareBridges">
          <Aware
            of={name}
            checked={config.backup.features.vlanAwareBridges}
            onChange={(vlanAwareBridges) => updateFeatures({ vlanAwareBridges })}
          >
            <Info of={T.wizard.backup.vlanAwareLabel}>{T.wizard.backup.vlanAwareDescription}</Info>
          </Aware>
          <AssumedMark field="backup.features.vlanAwareBridges" />
        </div>
      }
    />
  );
}

/** The port the bridge is on, of the servers that call their ports alike. */
function PortSelect({
  id,
  bridge: b,
  view: { config, plan, node },
  several,
}: {
  id?: string;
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
    <select
      id={id}
      aria-label={id ? undefined : t.portOf(b.name)}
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
  );
}

function Further({ bridge: b, views }: { bridge: MoreBridge; views: PortView[] }) {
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
    <Line
      name={
        <ValidatedInput
          value={b.name}
          parse={parse}
          onCommit={(name) => change(b.name, { name })}
          ariaLabel={t.nameOf(b.name)}
          mono
        />
      }
      note={
        <ValidatedInput
          value={b.note}
          parse={parseNote}
          onCommit={(note) => change(b.name, { note })}
          placeholder={t.notePlaceholder}
          ariaLabel={t.noteOf(b.name)}
        />
      }
      port={
        several ? (
          <span className={muted}>{t.perServer}</span>
        ) : (
          <PortSelect bridge={b} view={views[0]!} several={false} />
        )
      }
      vlans={
        <Aware
          of={b.name}
          checked={b.vlanAware}
          onChange={(vlanAware) => change(b.name, { vlanAware })}
        />
      }
      action={
        <Button
          variant="ghost"
          className="px-1.5!"
          icon={<Trash2 className="h-4 w-4" aria-hidden />}
          aria-label={t.remove(b.name)}
          title={t.remove(b.name)}
          onClick={() => {
            const names = on.map((g) => g.name || String(g.id)).join(', ');
            if (on.length === 0 || window.confirm(t.inUse(b.name, names))) remove(b.name);
          }}
        />
      }
    >
      <div className="grid items-start gap-x-6 gap-y-3 border-l-2 border-slate-300 pl-3 @lg:grid-cols-2 dark:border-slate-700">
        {several &&
          views.map((v) => (
            <Field key={v.node} label={t.portOn(v.hosts)}>
              {(id) => <PortSelect id={id} bridge={b} view={v} several />}
            </Field>
          ))}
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
    </Line>
  );
}
