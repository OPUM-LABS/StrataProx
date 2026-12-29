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
import { inputClass } from '../ui/Field.tsx';
import { Info } from '../ui/Info.tsx';
import { PanelRow, SubPanel } from '../ui/SubPanel.tsx';
import { ValidatedInput } from '../ui/ValidatedInput.tsx';

const parseMain = zodParser(BridgeNameSchema);
const parseName = zodParser(MoreBridgeSchema.shape.name);
const parseNote = zodParser(MoreBridgeSchema.shape.note);
const parseSubnet = zodParser(MoreBridgeSchema.shape.subnet);

/** Names, ports and addresses are seen as a whole. */
const TIGHT = '[&_input]:px-2 [&_input]:text-[13px]';
const muted = 'text-xs text-slate-600 dark:text-slate-400';

/**
 * Name, purpose, a port for each server, subnet, VLANs, and a button. By the number of columns for
 * servers: from so wide a panel on, all of it is one line; before, the ports stand below it.
 */
const WIDE: Record<number, { grid: string; ports: string; head: string; label: string }> = {
  1: {
    grid: '@min-[40rem]:grid-cols-[6rem_minmax(7rem,1.5fr)_minmax(6.5rem,1fr)_8.25rem_4.5rem_1.75rem]',
    ports: '@min-[40rem]:contents',
    head: '@min-[40rem]:block',
    label: '@min-[40rem]:sr-only',
  },
  2: {
    grid: '@min-[46rem]:grid-cols-[6rem_minmax(7rem,1.4fr)_repeat(2,minmax(6.5rem,1fr))_8.25rem_4.5rem_1.75rem]',
    ports: '@min-[46rem]:contents',
    head: '@min-[46rem]:block',
    label: '@min-[46rem]:sr-only',
  },
  3: {
    grid: '@min-[51rem]:grid-cols-[6rem_minmax(7rem,1.3fr)_repeat(3,minmax(6.25rem,1fr))_8.25rem_4.5rem_1.75rem]',
    ports: '@min-[51rem]:contents',
    head: '@min-[51rem]:block',
    label: '@min-[51rem]:sr-only',
  },
};
/** More servers that differ: their ports always stand below. */
const BELOW = { grid: '', ports: '', head: '', label: '' };
const ROW =
  'grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_1.75rem] items-center gap-x-2.5 gap-y-2 @min-[30rem]:grid-cols-[6rem_minmax(0,1fr)_8.25rem_4.5rem_1.75rem]';
const layout = (servers: number) => WIDE[servers] ?? BELOW;

/** Every bridge guests can be on, one line each: the one of all networks first. */
export function Bridges() {
  const config = useProject((s) => s.config);
  const add = useProject((s) => s.addBridge);
  const T = useT();
  const t = T.wizard.bridges;
  const bridges = moreBridges(config);
  const plan = useNetworkPlan();
  const views = useMemo(() => portViews(config, plan), [config, plan]);
  const { grid, head } = layout(views.length);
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
          <div className={`font-medium @max-[30rem]:hidden ${ROW} ${grid} ${muted}`}>
            <span aria-hidden>{t.name}</span>
            <span aria-hidden>{t.note}</span>
            {views.map((v) => (
              <span
                key={v.node}
                aria-hidden
                title={v.hosts}
                className={`hidden truncate ${views.length > 1 ? 'font-mono' : ''} ${head}`}
              >
                {views.length > 1 ? v.hosts : t.port}
              </span>
            ))}
            <span className="flex items-center gap-1">
              <span aria-hidden>{t.subnet}</span>
              <Info of={t.subnet}>{t.subnetHint}</Info>
            </span>
            <span className="flex items-center gap-1 whitespace-nowrap">
              <span aria-hidden>{t.aware}</span>
              <Info of={T.wizard.backup.vlanAwareLabel}>
                {T.wizard.backup.vlanAwareDescription}
              </Info>
            </span>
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

/** One bridge. In the order of a wide panel; on a narrow one the ports go below the rest. */
function Line({
  views,
  name,
  note,
  portOn,
  subnet,
  aware,
  action,
}: {
  views: PortView[];
  name: ReactNode;
  note: ReactNode;
  portOn: (view: PortView) => ReactNode;
  subnet: ReactNode;
  aware: ReactNode;
  action?: ReactNode;
}) {
  const { port } = useT().wizard.bridges;
  const { grid, ports, label } = layout(views.length);
  return (
    <li className={`py-2 ${ROW} ${grid}`}>
      <div className="order-1 min-w-0">{name}</div>
      <div className="order-1 min-w-0 text-sm @max-[30rem]:col-span-2">{note}</div>
      <div
        className={`order-3 col-span-full grid grid-cols-[repeat(auto-fill,minmax(9.5rem,1fr))] gap-x-4 gap-y-1.5 ${ports}`}
      >
        {views.map((v) => (
          // The server stands before its port, or above the column.
          <div key={v.node} className="order-1 flex min-w-0 items-center gap-2">
            <span
              title={v.hosts}
              className={`max-w-1/2 shrink-0 truncate ${muted} ${views.length > 1 ? 'font-mono' : ''} ${label}`}
            >
              {views.length > 1 ? v.hosts : port}
            </span>
            <div className="min-w-0 flex-1">{portOn(v)}</div>
          </div>
        ))}
      </div>
      <div className="order-2 min-w-0">{subnet}</div>
      <div className="order-2 min-w-0">{aware}</div>
      <div className="order-2 justify-self-end">{action}</div>
    </li>
  );
}

function Aware({
  of,
  checked,
  onChange,
}: {
  of: string;
  checked: boolean;
  onChange: (on: boolean) => void;
}) {
  const t = useT().wizard.bridges;
  return (
    <label className="flex w-fit cursor-pointer items-center gap-1.5 py-1 text-xs">
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        aria-label={t.awareOf(of)}
        className="h-4 w-4 accent-accent-500"
      />
      {/* On a wider panel it stands above the column. */}
      <span className="@min-[30rem]:hidden">{t.aware}</span>
    </label>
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
  return (
    <Line
      views={views}
      name={
        <div data-field="network.bridge">
          <ValidatedInput
            value={name}
            parse={parseMain}
            onCommit={setBridge}
            ariaLabel={t.nameOf(name)}
            className={TIGHT}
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
      portOn={(v) => (
        <span translate="no" className="block truncate px-2 font-mono text-[13px]">
          {v.plan.bridges[0]?.port ?? '–'}
        </span>
      )}
      subnet={null}
      aware={
        <div data-field="backup.features.vlanAwareBridges">
          <Aware
            of={name}
            checked={config.backup.features.vlanAwareBridges}
            onChange={(vlanAwareBridges) => updateFeatures({ vlanAwareBridges })}
          />
          <AssumedMark field="backup.features.vlanAwareBridges" />
        </div>
      }
    />
  );
}

/** The port the bridge is on, of the servers that call their ports alike. */
function PortSelect({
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
  const speeds = [...new Set(free.map((c) => c.ports[0]!.speed))];
  return (
    <select
      aria-label={several ? `${t.portOf(b.name)}, ${hosts}` : t.portOf(b.name)}
      className={`${inputClass} px-1.5! font-mono text-[13px] ${at ? '' : 'text-slate-600! dark:text-slate-400!'}`}
      value={at?.ref ?? ''}
      onChange={(e) => move(b.name, e.target.value || null, node)}
    >
      <option value="">{t.noPort}</option>
      {/* The speed stands above them: the name of the port needs the room. */}
      {speeds.map((speed) => (
        <optgroup key={speed} label={T.common.num(NIC_SPEED_LABEL[speed])}>
          {free
            .filter((c) => c.ports[0]!.speed === speed)
            .map((c) => (
              <option key={c.ref} value={c.ref}>
                {c.link!.name}
              </option>
            ))}
        </optgroup>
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
  const parse = (text: string): ParseResult<string> => {
    const r = parseName(text);
    return r.ok && bridgeNameTaken(config, r.value, b.name) ? { ok: false, error: t.taken } : r;
  };
  const uses = (id: string) => id === b.name || id.startsWith(`${b.name} VLAN `);
  const on = guests.filter((g) => uses(g.network) || g.nets.some((n) => uses(n.network)));
  return (
    <Line
      views={views}
      name={
        <ValidatedInput
          value={b.name}
          parse={parse}
          onCommit={(name) => change(b.name, { name })}
          ariaLabel={t.nameOf(b.name)}
          className={TIGHT}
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
          className="[&_input]:px-2"
        />
      }
      portOn={(v) => <PortSelect bridge={b} view={v} several={views.length > 1} />}
      subnet={
        <ValidatedInput
          value={b.subnet}
          parse={parseSubnet}
          onCommit={(subnet) => change(b.name, { subnet })}
          placeholder={t.noSubnet}
          ariaLabel={t.subnetOf(b.name)}
          className={TIGHT}
          mono
        />
      }
      aware={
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
    />
  );
}
