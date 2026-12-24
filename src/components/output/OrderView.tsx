import { ArrowDown, ArrowRight, Plus, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  BOM_GROUPS,
  billOfMaterials,
  isThereAlready,
  toOrder,
  type BomGroup,
  type BomLine,
  ownPartText,
} from '../../engine/billOfMaterials.ts';
import { cableRuns, fibreChannel, type Cable } from '../../engine/cables.ts';
import { useNetworkPlan } from '../../engine/useNetworkPlan.ts';
import { useLocale, useT } from '../../i18n/index.ts';
import { goToField } from '../../lib/focusField.ts';
import { integerParser, zodParser } from '../../lib/parsers.ts';
import { goToSection } from '../../lib/sections.ts';
import { isHomelab, NIC_SPEED_LABEL } from '../../model/derive.ts';
import {
  MAX_OWN_PARTS,
  NIC_SPEEDS,
  OrderItemSchema,
  OrderModelSchema,
  OwnPartSchema,
  type CableChoice,
  type CableKind,
  type NicSpeed,
} from '../../model/schema.ts';
import { useProject } from '../../store/projectStore.ts';
import { Banner } from '../ui/Banner.tsx';
import { Button } from '../ui/Button.tsx';
import { Fold } from '../ui/Fold.tsx';
import { FormSection } from '../ui/FormSection.tsx';
import { ValidatedInput } from '../ui/ValidatedInput.tsx';
import { CableField } from '../wizard/CableField.tsx';
import { OrderDocumentSection } from './OrderDocumentSection.tsx';

const parseModel = zodParser(OrderModelSchema);
const parseItem = zodParser(OrderItemSchema);
const parseReason = zodParser(OwnPartSchema.shape.reason);
const parseCount = integerParser(1, 100_000);
const muted = 'text-xs text-slate-600 dark:text-slate-400';

/** What to buy for this design: from it, and what the user adds or already has. */
export function OrderView() {
  const locale = useLocale();
  const config = useProject((s) => s.config);
  const plan = useNetworkPlan();
  const t = useT();
  const b = t.engine.bom;
  const o = t.output.order;
  const lines = useMemo(() => billOfMaterials(config, plan, locale), [config, plan, locale]);
  const wanted = toOrder(lines);
  const there = lines.filter((l) => l.there);
  const open = wanted.filter((l) => l.open);
  const of = (g: BomGroup) => wanted.filter((l) => l.group === g);
  /** The servers with everything in them are one thing to buy. */
  const servers = [...of('servers'), ...of('disks')];
  const rest = BOM_GROUPS.filter(
    (g) => !['servers', 'disks', 'network', 'cables', 'own'].includes(g),
  );
  const groups = (list: readonly BomGroup[]) =>
    list.map(
      (g) =>
        of(g).length > 0 && (
          <FormSection key={g} id={`order-${g}`} title={b.groups[g]}>
            <Lines lines={of(g)} />
          </FormSection>
        ),
    );

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="min-w-0 flex-1 basis-72 text-sm">
          {o.count(wanted.length)}
          {config.meta.running && ` ${o.running}`}
        </p>
        {wanted.length > 0 && (
          <Button
            icon={<ArrowDown className="h-4 w-4" aria-hidden />}
            onClick={() => goToSection('order-document')}
          >
            {o.document}
          </Button>
        )}
      </div>

      {config.racks === undefined && !config.meta.running && !isHomelab(config) && (
        <Banner tone="info" title={t.wizard.racks.orderHint}>
          <Button
            icon={<ArrowRight className="h-4 w-4" aria-hidden />}
            onClick={() => goToField('rooms', 'racks.use')}
          >
            {t.wizard.racks.orderGo}
          </Button>
        </Banner>
      )}

      {open.length > 0 && (
        <FormSection id="order-open" title={o.open(open.length)} description={o.openText}>
          <ul className="flex flex-col divide-y divide-slate-200 dark:divide-slate-800">
            {open.map((l) => (
              <li key={l.id} className="flex flex-wrap items-center justify-between gap-3 py-1.5">
                <span className="min-w-0 text-sm">{t.common.num(l.item)}</span>
                <GoTo line={l} />
              </li>
            ))}
          </ul>
        </FormSection>
      )}

      {servers.length > 0 && (
        <FormSection id="order-servers" title={b.groups.servers}>
          <Lines lines={servers} perServer />
        </FormSection>
      )}
      {groups(['network'])}
      {of('cables').length > 0 && (
        <FormSection id="order-cables" title={b.groups.cables} description={o.cablesText}>
          <Lines lines={of('cables')} />
          <DeviceCables />
        </FormSection>
      )}
      {groups(rest)}
      <OwnParts />
      {wanted.length > 0 && <OrderDocumentSection lines={lines} />}
      {there.length > 0 && (
        <Fold title={o.there(there.length)} text={o.thereText}>
          <Lines lines={there} />
        </Fold>
      )}
    </>
  );
}

/** Where something open is decided. */
function GoTo({ line: { open, item } }: { line: BomLine }) {
  const o = useT().output.order;
  if (!open) return null;
  return (
    <Button
      icon={<ArrowRight className="h-4 w-4" aria-hidden />}
      onClick={() =>
        open === 'cable' ? goToSection('order-cables') : goToField(open.step, open.field)
      }
    >
      {o.decide}
      <span className="sr-only">: {item}</span>
    </Button>
  );
}

function Lines({ lines, perServer = false }: { lines: BomLine[]; perServer?: boolean }) {
  return (
    <ul className="flex flex-col divide-y divide-slate-200 dark:divide-slate-800">
      {lines.map((l) => (
        <Line key={l.id} line={l} perServer={perServer} />
      ))}
    </ul>
  );
}

function Line({ line: l, perServer }: { line: BomLine; perServer: boolean }) {
  const t = useT();
  const o = t.output.order;
  const config = useProject((s) => s.config);
  const setModel = useProject((s) => s.setOrderModel);
  const setThere = useProject((s) => s.setOrderThere);
  const item = t.common.num(l.item);
  /** A part of each server, under the servers themselves. */
  const part = perServer && l.each !== undefined;
  return (
    <li
      data-line={l.id}
      className={`@container py-2 ${part ? 'pl-4' : ''} ${l.there ? 'opacity-70' : ''}`}
    >
      <div className="grid grid-cols-[3.5rem_minmax(0,1fr)] items-start gap-x-3 gap-y-1.5 @lg:grid-cols-[3.5rem_minmax(0,1fr)_minmax(0,13rem)_auto]">
        <span className="pt-1 text-right font-mono text-sm tabular-nums">
          {part ? l.each : l.count} ×
        </span>
        <div className="min-w-0 pt-1">
          <p className={`text-sm ${part ? '' : 'font-medium'}`}>{item}</p>
          <p className={muted}>{part ? o.inEach(l.count) : t.common.num(l.reason)}</p>
        </div>
        <div className="col-start-2 @lg:col-start-auto">
          {l.group !== 'own' && (
            <ValidatedInput
              value={l.model ?? ''}
              parse={parseModel}
              onCommit={(model) => setModel(l.id, model)}
              placeholder={o.model}
              ariaLabel={o.modelAria(item)}
              className="text-xs"
            />
          )}
          {l.model && l.group !== 'licences' && <Exact line={l.id} item={item} />}
        </div>
        <Button
          variant="ghost"
          className="col-start-2 w-fit text-xs! @lg:col-start-auto"
          onClick={() => setThere(l.id, !l.there, isThereAlready(config, l.group))}
        >
          {l.there ? o.orderIt : o.have}
          <span className="sr-only">: {item}</span>
        </Button>
      </div>
    </li>
  );
}

/** Whether an equivalent will do; asked once a line names something. */
function Exact({ line, item }: { line: string; item: string }) {
  const o = useT().output.order;
  const exact = useProject((s) => s.config.order?.exact?.[line] === true);
  const set = useProject((s) => s.setOrderExact);
  return (
    <label className={`mt-1.5 flex items-center gap-1.5 ${muted}`}>
      <input
        type="checkbox"
        checked={exact}
        onChange={(e) => set(line, e.target.checked)}
        className="h-3.5 w-3.5 accent-accent-500"
      />
      {o.exact}
      <span className="sr-only">: {item}</span>
    </label>
  );
}

/** Cables to what stands beside the servers; those of the servers are in the port picture. */
function DeviceCables() {
  const t = useT();
  const b = t.engine.bom;
  const o = t.output.order;
  const config = useProject((s) => s.config);
  const set = useProject((s) => s.setDeviceCable);
  const plan = useNetworkPlan();
  const rows: {
    key: string;
    name: string;
    count: number;
    cable: Cable;
    speed: NicSpeed | null;
    kinds?: readonly CableKind[];
  }[] = [
    ...cableRuns(config, plan).flatMap((r) =>
      r.key
        ? [
            {
              ...{ key: r.key, count: r.count, cable: r.cable, speed: r.speed },
              ...(r.key === 'oob' ? { kinds: ['copper'] as const } : {}),
              name: r.use === 'device' ? b.device[r.device!](r.storage ?? '') : b.use[r.use as 'oob' | 'peer'], // prettier-ignore
            },
          ]
        : [],
    ),
    ...fibreChannel(config).map((f) => ({
      ...{ key: `fc-${f.id}`, name: b.fcCableReason, count: f.cables, cable: f.cable },
      ...{ speed: null, kinds: ['multimode', 'singlemode'] as const },
    })),
  ];
  return (
    <>
      <Button
        className="w-fit"
        icon={<ArrowRight className="h-4 w-4" aria-hidden />}
        onClick={() => goToField('network', 'network.portLayout')}
      >
        {o.serverCables}
      </Button>
      {rows.length > 0 && (
        <Fold title={o.deviceCables} text={o.deviceCablesText}>
          <ul className="flex flex-col divide-y divide-slate-200 dark:divide-slate-800">
            {rows.map((r) => (
              <li
                key={r.key}
                data-cable={r.key}
                className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2 py-2.5"
              >
                <span className="min-w-0 flex-1 basis-56 pt-1 text-sm">
                  {r.count} × {r.name}
                </span>
                <div className="flex flex-wrap items-start gap-2">
                  {r.speed && r.key !== 'oob' && (
                    <select
                      aria-label={o.speedAria(r.name)}
                      value={r.speed}
                      onChange={(e) => set(r.key, { speed: e.target.value as NicSpeed })}
                      className="rounded-md border border-slate-300 bg-white px-2 py-1 font-mono text-xs focus:border-accent-500 focus:ring-1 focus:ring-accent-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950"
                    >
                      {NIC_SPEEDS.map((x) => (
                        <option key={x} value={x}>
                          {t.common.num(NIC_SPEED_LABEL[x])}
                        </option>
                      ))}
                    </select>
                  )}
                  <CableField
                    name={r.name}
                    cable={r.cable}
                    speeds={[r.speed ?? '10G']}
                    {...(r.kinds ? { kinds: r.kinds } : {})}
                    onChange={(patch: CableChoice) => set(r.key, patch)}
                  />
                </div>
              </li>
            ))}
          </ul>
        </Fold>
      )}
    </>
  );
}

/** Whatever the design does not know: a warranty, spare disks, installation. */
function OwnParts() {
  const t = useT();
  const b = t.engine.bom;
  const o = t.output.order;
  const saved = useProject((s) => s.config.order?.own) ?? [];
  const locale = useLocale();
  const own = saved.map((p) => ({ ...p, ...ownPartText(p, locale) }));
  const save = useProject((s) => s.saveOwnPart);
  const remove = useProject((s) => s.removeOwnPart);
  const [added, setAdded] = useState<string | null>(null);
  const add = (item: string, reason: string) => {
    save({ count: 1, item, reason });
    setAdded(item || o.newItem);
  };
  const missing = o.suggestions.filter((s) => !own.some((p) => p.item === s.item));
  return (
    <FormSection id="order-own" title={b.groups.own} description={o.ownText}>
      {own.length > 0 && (
        <ul className="flex flex-col divide-y divide-slate-200 dark:divide-slate-800">
          {own.map((p) => (
            <li key={p.id} data-line={p.id} className="@container py-2">
              <div className="grid grid-cols-[4.5rem_minmax(0,1fr)_2.25rem] items-start gap-2 @lg:grid-cols-[4.5rem_minmax(0,1.2fr)_minmax(0,1fr)_2.25rem]">
                <ValidatedInput
                  value={p.count}
                  parse={parseCount}
                  onCommit={(count) => save({ ...p, count }, p.id)}
                  ariaLabel={o.countAria(p.item || o.newItem)}
                  mono
                />
                <ValidatedInput
                  value={p.item}
                  parse={parseItem}
                  placeholder={o.newItem}
                  onCommit={(item) => save({ ...p, item }, p.id)}
                  ariaLabel={b.colItem}
                />
                <div className="order-last col-span-2 col-start-2 @lg:order-none @lg:col-span-1 @lg:col-start-auto">
                  <ValidatedInput
                    value={p.reason}
                    parse={parseReason}
                    onCommit={(reason) => save({ ...p, reason }, p.id)}
                    placeholder={o.reason}
                    ariaLabel={o.reasonAria(p.item || o.newItem)}
                  />
                  <Exact line={p.id} item={p.item || o.newItem} />
                </div>
                <Button
                  variant="ghost"
                  aria-label={o.removeAria(p.item || o.newItem)}
                  icon={<Trash2 className="h-4 w-4" aria-hidden />}
                  onClick={() => remove(p.id)}
                />
              </div>
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap gap-2">
        <Button
          icon={<Plus className="h-4 w-4" aria-hidden />}
          disabled={own.length >= MAX_OWN_PARTS}
          onClick={() => add('', '')}
        >
          {o.add}
        </Button>
        {missing.map((s) => (
          <Button
            key={s.item}
            variant="ghost"
            icon={<Plus className="h-4 w-4" aria-hidden />}
            disabled={own.length >= MAX_OWN_PARTS}
            onClick={() => add(s.item, s.reason)}
          >
            {s.item}
          </Button>
        ))}
      </div>
      <p aria-live="polite" className="sr-only">
        {added && o.added(added)}
      </p>
    </FormSection>
  );
}
