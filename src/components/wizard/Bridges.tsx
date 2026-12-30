import { Plus, Trash2 } from 'lucide-react';
import { useCallback, useMemo, useState } from 'react';
import { mainBridge } from '../../engine/mainBridge.ts';
import { bridgeNameTaken, moreBridges } from '../../engine/moreBridges.ts';
import { portViews } from '../../engine/perServer.ts';
import { useNetworkPlan } from '../../engine/useNetworkPlan.ts';
import { useT } from '../../i18n/index.ts';
import { zodParser, type ParseResult } from '../../lib/parsers.ts';
import { BridgeNameSchema, MAX_MORE_BRIDGES, MoreBridgeSchema, type MoreBridge } from '../../model/schema.ts'; // prettier-ignore
import { projectStore, useProject } from '../../store/projectStore.ts';
import { AssumedMark } from '../ui/AssumedMark.tsx';
import { Button } from '../ui/Button.tsx';
import { Field } from '../ui/Field.tsx';
import { FloatingCard } from '../ui/FloatingCard.tsx';
import { Info } from '../ui/Info.tsx';
import { ValidatedInput } from '../ui/ValidatedInput.tsx';

const parseMain = zodParser(BridgeNameSchema);
const parseName = zodParser(MoreBridgeSchema.shape.name);
const parseNote = zodParser(MoreBridgeSchema.shape.note);
const parseSubnet = zodParser(MoreBridgeSchema.shape.subnet);

/**
 * Every bridge guests can be on, with the port it has: a click opens its name, subnet and VLANs.
 * Which port it is on is said at the port.
 */
export function Bridges() {
  const config = useProject((s) => s.config);
  const add = useProject((s) => s.addBridge);
  const T = useT();
  const t = T.wizard.bridges;
  const s = T.wizard.serverPorts;
  const plan = useNetworkPlan();
  const views = useMemo(() => portViews(config, plan), [config, plan]);
  /** Its place in the list, as its name can be changed; the one of the VMs is the first. */
  const [open, setOpen] = useState<number | null>(null);
  const close = useCallback(() => setOpen(null), []);
  const more = moreBridges(config);
  const portsOf = (name: string) =>
    [
      ...new Set(views.map((v) => v.plan.bridges.find((b) => b.name === name)?.port || t.noPort)),
    ].join(', ');
  const all = [{ name: mainBridge(config), note: t.main }, ...more];
  const shown = open === null ? undefined : all[open];
  return (
    <div data-field="network.bridges" className="relative flex flex-wrap items-center gap-2">
      <span className="flex items-center gap-1 text-sm font-medium">
        {s.bridges} <Info of={s.bridges}>{t.text}</Info>
      </span>
      {all.map((b, i) => (
        <button
          key={i}
          type="button"
          data-bridge={i}
          aria-haspopup="dialog"
          aria-expanded={open === i}
          aria-label={s.bridgeAt(b.name, portsOf(b.name))}
          onClick={() => setOpen(open === i ? null : i)}
          className={`flex cursor-pointer items-center gap-2 rounded-sm border px-2.5 py-1.5 text-left text-[13px] hover:border-accent-500 focus-visible:outline-2 focus-visible:outline-accent-500 ${open === i ? 'border-accent-500 bg-accent-500/14' : 'border-slate-300 bg-white dark:border-slate-700 dark:bg-slate-900'}`}
        >
          <span translate="no" className="font-mono font-medium">
            {b.name}
          </span>
          <span className="font-mono text-slate-600 dark:text-slate-400">{portsOf(b.name)}</span>
          {b.note && <span>{b.note}</span>}
        </button>
      ))}
      <span data-field="network.bridge" className="empty:hidden">
        <AssumedMark field="network.bridge" />
      </span>
      <span data-field="backup.features.vlanAwareBridges" className="empty:hidden">
        <AssumedMark field="backup.features.vlanAwareBridges" />
      </span>
      <Button
        icon={<Plus className="h-4 w-4" aria-hidden />}
        disabled={more.length >= MAX_MORE_BRIDGES}
        onClick={() => {
          add();
          const now = moreBridges(projectStore.getState().config).length;
          if (now > more.length) setOpen(now);
        }}
      >
        {t.add}
      </Button>
      {shown && (
        <FloatingCard
          title={s.details(shown.name)}
          anchor={`[data-bridge="${open}"]`}
          spot={String(open)}
          within="[data-bridge]"
          width={340}
          onClose={close}
        >
          {open === 0 ? <Main /> : <Further bridge={more[open! - 1]!} onClose={close} />}
        </FloatingCard>
      )}
    </div>
  );
}

function Aware({ checked, onChange }: { checked: boolean; onChange: (on: boolean) => void }) {
  const T = useT();
  return (
    <span className="flex items-center gap-1.5 text-sm">
      <label className="flex cursor-pointer items-center gap-2">
        <input
          type="checkbox"
          checked={checked}
          onChange={(e) => onChange(e.target.checked)}
          className="h-4 w-4 accent-accent-500"
        />
        {T.wizard.bridges.aware}
      </label>
      <Info of={T.wizard.backup.vlanAwareLabel}>{T.wizard.backup.vlanAwareDescription}</Info>
    </span>
  );
}

/** The one that carries the networks of the VMs. */
function Main() {
  const T = useT();
  const config = useProject((s) => s.config);
  const setBridge = useProject((s) => s.setBridge);
  const updateFeatures = useProject((s) => s.updateFeatures);
  return (
    <>
      <Field label={T.wizard.bridges.name} hint={T.wizard.network.bridgeHint}>
        {(id, hint) => (
          <ValidatedInput
            id={id}
            describedBy={hint}
            value={mainBridge(config)}
            parse={parseMain}
            onCommit={setBridge}
            mono
          />
        )}
      </Field>
      <Aware
        checked={config.backup.features.vlanAwareBridges}
        onChange={(vlanAwareBridges) => updateFeatures({ vlanAwareBridges })}
      />
    </>
  );
}

function Further({ bridge: b, onClose }: { bridge: MoreBridge; onClose: () => void }) {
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
    <>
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
            placeholder={t.notePlaceholder}
            onCommit={(note) => change(b.name, { note })}
          />
        )}
      </Field>
      <Field label={t.subnet} hint={t.subnetHint}>
        {(id, hint) => (
          <ValidatedInput
            id={id}
            describedBy={hint}
            value={b.subnet}
            parse={parseSubnet}
            placeholder={t.noSubnet}
            onCommit={(subnet) => change(b.name, { subnet })}
            mono
          />
        )}
      </Field>
      <Aware checked={b.vlanAware} onChange={(vlanAware) => change(b.name, { vlanAware })} />
      <Button
        variant="danger"
        className="w-fit px-2! py-1! text-xs!"
        icon={<Trash2 className="h-3.5 w-3.5" aria-hidden />}
        onClick={() => {
          const names = on.map((g) => g.name || String(g.id)).join(', ');
          if (on.length > 0 && !window.confirm(t.inUse(b.name, names))) return;
          onClose();
          remove(b.name);
        }}
      >
        {t.remove(b.name)}
      </Button>
    </>
  );
}
