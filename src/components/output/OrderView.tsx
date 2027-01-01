import { designOnly } from '../../engine/designOnly.ts';
import { orderGaps } from '../../engine/orderDocument.ts';
import { orderOfChange, failedDisks } from '../../lib/orderOfChange.ts';
import { Info } from '../ui/Info.tsx';
import { withSwitchOwned } from '../../model/order.ts';
import { formatTb } from '../../engine/cephCapacity.ts';
import type { Locale } from '../../i18n/types.ts';
import { allNodes } from '../../engine/networkRenderer.ts';
import { rackOpen } from '../../engine/openItems.ts';
import { priceOf } from '../../lib/price.ts';
import { ArrowDown, ArrowRight, Check, Plus, ShoppingCart, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  lineText,
  BOM_GROUPS,
  billOfMaterials,
  isThereAlready,
  toOrder,
  type BomGroup,
  type BomLine,
  ownPartText,
} from '../../engine/billOfMaterials.ts';
import { cableRuns, fibreChannel, type Cable } from '../../engine/cables.ts';
import { boughtCables } from '../../engine/orderCables.ts';
import { planNetwork } from '../../engine/networkGenerator.ts';
import { useNetworkPlan } from '../../engine/useNetworkPlan.ts';
import { useLocale, useT } from '../../i18n/index.ts';
import { goToField } from '../../lib/focusField.ts';
import { integerParser, zodParser, type ParseResult } from '../../lib/parsers.ts';
import { openPage } from '../../lib/hashNav.ts';
import { budget, isYearly, money } from '../../engine/budget.ts';
import { Segmented } from '../ui/Segmented.tsx';
import { goToSection } from '../../lib/sections.ts';
import { NIC_SPEED_LABEL } from '../../model/derive.ts';
import {
  CURRENCIES,
  MAX_OWN_PARTS,
  MAX_PRICE,
  NIC_SPEEDS,
  OrderItemSchema,
  OrderModelSchema,
  OwnPartSchema,
  type Change,
  type CableChoice,
  type CableKind,
  type NicSpeed,
} from '../../model/schema.ts';
import { beyondOrder, isOrdered, orderedNow, orderKey } from '../../lib/ordered.ts';
import { useProject } from '../../store/projectStore.ts';
import { Banner } from '../ui/Banner.tsx';
import { Button } from '../ui/Button.tsx';
import { Fold } from '../ui/Fold.tsx';
import { FormSection } from '../ui/FormSection.tsx';
import { ValidatedInput } from '../ui/ValidatedInput.tsx';
import { CableField } from '../wizard/CableField.tsx';
import { ORDER_PLACE } from '../../lib/filePlace.ts';
import { FilesAt } from '../files/FilesAt.tsx';
import { waitingChanges } from '../../lib/pausedChange.ts';
import { useProjectFiles } from '../files/useProjectFiles.ts';
import { OrderDownloads } from './OrderDownloads.tsx';
import { OrderDocumentSection } from './OrderDocumentSection.tsx';

const parseModel = zodParser(OrderModelSchema);
const parseItem = zodParser(OrderItemSchema);
const parseReason = zodParser(OwnPartSchema.shape.reason);
const parseCount = integerParser(1, 100_000);
/** Empty = nobody has said; 0 is a price. */
const parsePrice = (text: string): ParseResult<number | null> =>
  text.trim() === '' ? { ok: true, value: null } : priceOf(text, MAX_PRICE);
const muted = 'text-xs text-slate-600 dark:text-slate-400';

/** What to buy for this design: from it, and what the user adds or already has. */
export function OrderView() {
  const locale = useLocale();
  const target = useProject((s) => s.config);
  const change = useProject((s) => s.change);
  // With a change open, what it needs has a list of its own; the rest is about the cluster that runs.
  const config = useMemo(
    () => (change ? { ...change.before, order: target.order } : target),
    [change, target],
  );
  const plan = useMemo(() => planNetwork(config), [config]);
  const t = useT();
  const b = t.engine.bom;
  const o = t.output.order;
  const lines = useMemo(() => billOfMaterials(config, plan, locale), [config, plan, locale]);
  const reads = useProject((s) => s.servers);
  const guests = useProject((s) => s.guests);
  /** What is counted here though the servers were read otherwise. */
  const onlyPlanned = designOnly(config, plan, reads, locale);
  /** The files of a change stand beside its list, where it has one. */
  const ofChange = useMemo(() => change !== undefined && orderOfChange(change, { config: target, servers: reads, guests }, locale).length > 0, [change, target, reads, guests, locale]); // prettier-ignore
  /** Most people first want to know what it takes; the fields for prices come when asked for. */
  const [asked, setAsked] = useState(false);
  const prices = asked || config.order?.prices !== undefined;
  const wanted = toOrder(lines);
  const ticks = useProject((s) => s.checklistState);
  const setStep = useProject((s) => s.setChecklistStep);
  const setOrdered = useProject((s) => s.setOrdered);
  const ordered = isOrdered(wanted, ticks, config.order?.ordered);
  const say = (yes: boolean) => {
    setOrdered(yes ? orderedNow(wanted) : null);
    // As it was kept before.
    if (!yes && ticks[orderKey(wanted)]) setStep(orderKey(wanted), false);
  };
  const more = ordered ? [] : beyondOrder(wanted, config.order?.ordered);
  const there = lines.filter((l) => l.there);
  const open = wanted.filter((l) => l.open || l.ask);
  /** Of no single line; the rack has a banner of its own. */
  const gaps = orderGaps(config, locale).filter((x) => x !== t.engine.bom.document.gaps.rack);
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
            {g === 'network' && <Words />}
            <Lines lines={of(g)} prices={prices} />
          </FormSection>
        ),
    );

  return (
    <>
      {change && <OrderOfChange change={change} />}
      {change && <h2 className="text-lg font-semibold tracking-tight">{o.ofCluster}</h2>}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="min-w-0 flex-1 basis-72 text-sm">
          {wanted.length > 0 && ordered ? o.isOrdered : o.count(wanted.length)}
          {config.meta.running && ` ${o.running}${change ? '' : ` ${o.runningChange}`}`}
          {onlyPlanned && ` ${onlyPlanned}`}
        </p>
        {config.meta.mode === 'existing' && wanted.length > 0 && !ordered && (
          <Button icon={<Check className="h-4 w-4" aria-hidden />} onClick={() => say(true)}>
            {o.allThere}
          </Button>
        )}
        {wanted.length > 0 && !prices && (
          <Button variant="ghost" onClick={() => setAsked(true)}>
            {o.enterPrices}
          </Button>
        )}
        {wanted.length > 0 && (
          <Button
            icon={<ArrowDown className="h-4 w-4" aria-hidden />}
            onClick={() => goToSection('order-document')}
          >
            {o.document}
          </Button>
        )}
      </div>

      {rackOpen(config) && (
        <Banner tone="info" title={t.wizard.racks.orderHint}>
          <Button
            icon={<ArrowRight className="h-4 w-4" aria-hidden />}
            onClick={() => goToField('rooms', 'racks.use')}
          >
            {t.wizard.racks.orderGo}
          </Button>
        </Banner>
      )}

      {more.length > 0 && (
        <Banner tone="warning" title={o.more(more.length)}>
          <ul className="list-disc pl-5">
            {more.map((l) => (
              <li key={l.id}>
                {l.count} × {t.common.num(lineText(l))}
              </li>
            ))}
          </ul>
        </Banner>
      )}

      {open.length + gaps.length > 0 && (
        <FormSection
          id="order-open"
          title={o.open(open.length + gaps.length)}
          description={o.openText}
        >
          <ul className="flex flex-col divide-y divide-slate-200 dark:divide-slate-800">
            {gaps.map((x) => (
              <li key={x} className="py-1.5 text-sm">
                {x}
              </li>
            ))}
            {open.map((l) => (
              <li key={l.id} className="flex flex-wrap items-center justify-between gap-3 py-1.5">
                <span className="min-w-0 flex-1 text-sm">
                  {t.common.num(l.item)}
                  {l.ask && <span className={`block ${muted}`}>{l.ask}</span>}
                </span>
                <GoTo line={l} />
              </li>
            ))}
          </ul>
        </FormSection>
      )}

      {servers.length > 0 && (
        <FormSection id="order-servers" title={b.groups.servers}>
          <ServersThere />
          {prices && <p className={muted}>{o.wholeServer}</p>}
          <Lines lines={servers} perServer prices={prices} />
        </FormSection>
      )}
      {groups(['network'])}
      {of('cables').length > 0 && (
        <FormSection id="order-cables" title={b.groups.cables} description={o.cablesText}>
          <Words />
          <Lines lines={of('cables')} prices={prices} />
          <DeviceCables />
        </FormSection>
      )}
      {groups(rest)}
      <OwnParts prices={prices} />
      {wanted.length > 0 && prices && <Costs lines={lines} />}
      {(wanted.length > 0 || change) && <OrderDocumentSection lines={lines} above={ofChange} />}
      <OrderFiles />
      {wanted.length > 0 && !config.meta.running && (
        <label className="flex w-fit cursor-pointer items-center gap-3 text-sm font-medium">
          <input
            type="checkbox"
            checked={ordered}
            onChange={(e) => say(e.target.checked)}
            className="h-5 w-5 shrink-0 cursor-pointer accent-accent-500"
          />
          {o.allOrdered}
        </label>
      )}
      {there.length > 0 && (
        <Fold title={o.there(there.length)} text={o.thereText}>
          <Lines lines={there} />
        </Fold>
      )}
    </>
  );
}

/** What the open change needs beyond the cluster that runs, ready to be sent. */
function OrderOfChange({ change }: { change: Change }) {
  const locale = useLocale();
  const t = useT();
  const o = t.output.order;
  const target = useProject((s) => s.config);
  const servers = useProject((s) => s.servers);
  const guests = useProject((s) => s.guests);
  const of = (l: Locale, forSales = false) =>
    orderOfChange(change, { config: target, servers, guests }, l, forSales);
  /** To order the same: nobody read which one of a mirror failed, so both are named. */
  const failed = useMemo(() => failedDisks(change, servers), [change, servers]);
  // Lines of one's own stand below, where they are written.
  const lines = of(locale).filter((l) => l.group !== 'own');
  return (
    <FormSection
      id="order-change"
      title={o.inChange(change.name)}
      description={!change.repair && lines.length > 0 ? o.inChangeText : undefined}
    >
      {change.repair ? (
        <>
          <p className="text-sm">{o.repair[change.repair.kind === 'server' ? 'server' : 'disk']}</p>
          {waitingChanges(change).map((w) => (
            <p key={w.change.name} className="text-sm">
              {t.projects.change.paused.order(w.change.name)}
            </p>
          ))}
          {failed.length > 0 && (
            <ul className="list-disc pl-5 text-sm">
              {failed.map((d) => (
                <li key={d.name}>{o.like(d.model, formatTb(d.sizeBytes / 1e12), d.name)}</li>
              ))}
            </ul>
          )}
          {/* What was edited meanwhile needs its parts, too. */}
          {lines.length > 0 && (
            <ul className="list-disc pl-5 text-sm">
              {lines.map((l) => (
                <li
                  key={l.id}
                  className={/^(boot-new|failed-disk)/.test(l.id) ? 'font-medium' : ''}
                >
                  {l.count} × {t.common.num(lineText(l))}
                </li>
              ))}
            </ul>
          )}
          {lines.length > 0 && <OrderDownloads lines={(l) => of(l, true)} />}
        </>
      ) : lines.length === 0 ? (
        <p className="text-sm">{o.inChangeNone(change.name)}</p>
      ) : (
        <>
          <ul className="flex flex-col divide-y divide-slate-200 dark:divide-slate-800">
            {lines.map((l) => (
              <li key={l.id} className="flex flex-wrap items-center justify-between gap-3 py-2">
                <span className="min-w-0 flex-1 basis-64 text-sm">
                  <span className="font-medium">
                    {l.count} × {t.common.num(lineText(l))}
                  </span>
                  {l.reason && <span className={`block ${muted}`}>{t.common.num(l.reason)}</span>}
                </span>
                {l.open && l.open !== 'cable' && <GoTo line={l} />}
              </li>
            ))}
          </ul>
          <OrderDownloads lines={(l) => of(l, true)} />
        </>
      )}
    </FormSection>
  );
}

/** Offers, invoices and delivery notes: self-hosted only. */
function OrderFiles() {
  const t = useT().files;
  const files = useProjectFiles();
  if (!files.list) return null;
  return (
    <FormSection id="order-files" title={t.title} question={t.ofOrder}>
      <FilesAt place={ORDER_PLACE} of={files} />
    </FormSection>
  );
}

/** The sum of the prices entered, and what it does not know yet. */
function Costs({ lines }: { lines: BomLine[] }) {
  const t = useT();
  const locale = useLocale();
  const c = t.output.order.cost;
  const names = t.engine.report.page.groups;
  const config = useProject((s) => s.config);
  const setCurrency = useProject((s) => s.setCurrency);
  const setVat = useProject((s) => s.setVat);
  const updateReport = useProject((s) => s.updateReport);
  const b = budget(config, lines);
  const sum = (n: number) => money(n, b.currency, locale);
  const without = config.order?.vat === 'with' ? c.listWithout : c.listPrice;
  const rows: [string, string][] = [
    ...b.once.map((g): [string, string] => [names[g.group], sum(g.sum)]),
    ...(b.once.length ? [[c.once, sum(b.onceTotal)] as [string, string]] : []),
    ...(b.perYear > 0 ? [[c.perYear, sum(b.perYear)] as [string, string]] : []),
  ];
  return (
    <FormSection id="order-cost" title={c.title} description={c.text}>
      <Segmented
        label={c.currency}
        value={b.currency}
        onChange={setCurrency}
        options={CURRENCIES.map((x) => ({ value: x, label: x }))}
      />
      <Segmented
        label={c.vat}
        value={config.order?.vat ?? ''}
        onChange={(vat) => setVat(vat === '' ? undefined : vat)}
        options={(['', 'without', 'with'] as const).map((x) => ({
          value: x,
          label: c.vatIs[x || 'open'],
        }))}
      />
      {b.double && (
        <Banner tone="warning" title={c.double}>
          <p>{c.doubleText}</p>
        </Banner>
      )}
      {rows.length > 0 && (
        <dl className="grid max-w-md grid-cols-[minmax(0,1fr)_auto] gap-x-6 gap-y-1 text-sm">
          {rows.map(([name, value]) => (
            <div key={name} className="contents">
              <dt className={name === c.once ? 'font-semibold' : ''}>{name}</dt>
              <dd
                className={`text-right font-mono tabular-nums ${name === c.once ? 'font-semibold' : ''}`}
              >
                {value}
              </dd>
            </div>
          ))}
        </dl>
      )}
      <p className={muted}>
        {[
          b.once.length === 0
            ? c.none
            : b.missing.length
              ? c.missing(
                  b.missing.length,
                  b.lines,
                  b.missing.length <= 4 ? b.missing.map((l) => l.item).join('; ') : '',
                )
              : '',
          b.listEuro > 0 ? without(money(b.listEuro, 'EUR', locale)) : b.netList ? c.netIn : '',
        ]
          .filter(Boolean)
          .join(' · ')}
      </p>
      <Button
        className="w-fit"
        icon={<ArrowRight className="h-4 w-4" aria-hidden />}
        onClick={() => {
          updateReport({ level: 'page' });
          openPage({ view: 'docs' });
        }}
      >
        {c.page}
      </Button>
    </FormSection>
  );
}

/** The words a dealer uses, for whoever orders and does not know them. */
function Words() {
  const o = useT().output.order;
  return (
    <p className={`flex items-center gap-1 ${muted}`}>
      {o.words}
      <Info of={o.words}>
        <dl className="flex flex-col gap-1.5">
          {o.wordList.map(([word, text]) => (
            <div key={word}>
              <dt className="font-medium">{word}</dt>
              <dd>{text}</dd>
            </div>
          ))}
        </dl>
      </Info>
    </p>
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

function Lines({
  lines,
  perServer = false,
  prices = false,
}: {
  lines: BomLine[];
  perServer?: boolean;
  prices?: boolean;
}) {
  return (
    <ul className="flex flex-col divide-y divide-slate-200 dark:divide-slate-800">
      {lines.map((l) => (
        <Line key={l.id} line={l} perServer={perServer} prices={prices} />
      ))}
    </ul>
  );
}

function Line({
  line: l,
  perServer,
  prices,
}: {
  line: BomLine;
  perServer: boolean;
  prices: boolean;
}) {
  const t = useT();
  const o = t.output.order;
  const config = useProject((s) => s.config);
  const setModel = useProject((s) => s.setOrderModel);
  const setThere = useProject((s) => s.setOrderThere);
  const setSwitches = useProject((s) => s.changeSwitches);
  const item = t.common.num(l.item);
  /** A part of each server, under the servers themselves. */
  const part = perServer && l.each !== undefined;
  return (
    <li
      data-line={l.id}
      className={`@container py-2 ${part ? 'pl-4' : ''} ${l.there ? 'opacity-70' : ''}`}
    >
      <div className="grid grid-cols-[3.5rem_minmax(0,1fr)] items-start gap-x-3 gap-y-1.5 @lg:grid-cols-[3.5rem_minmax(0,1fr)_minmax(0,13rem)_auto]">
        <span className="pt-1 text-right font-mono text-sm tabular-nums">{l.count} ×</span>
        <div className="min-w-0 pt-1">
          <p className={`text-sm ${part ? '' : 'font-medium'}`}>{item}</p>
          <p className={muted}>
            {part
              ? [o.inEach(l.each!), l.needs].filter(Boolean).join('; ')
              : t.common.num(l.reason)}
          </p>
        </div>
        <div className="col-start-2 @lg:col-start-auto">
          {l.group !== 'own' && (
            <ValidatedInput
              value={l.model ?? ''}
              parse={parseModel}
              onCommit={(model) => setModel(l.key ?? l.id, model)}
              placeholder={o.model}
              ariaLabel={o.modelAria(item)}
              className="text-xs"
            />
          )}
          {!l.there && prices && (
            <Price
              line={l.key ?? l.id}
              id={l.id}
              item={item}
              yearly={isYearly(l)}
              count={l.count}
            />
          )}
          {l.model && l.group !== 'licences' && <Exact line={l.key ?? l.id} item={item} />}
        </div>
        <Button
          icon={
            l.there ? (
              <ShoppingCart className="h-3.5 w-3.5" aria-hidden />
            ) : (
              <Check className="h-3.5 w-3.5" aria-hidden />
            )
          }
          className="col-start-2 w-fit text-xs! @lg:col-start-auto"
          onClick={() =>
            l.switch === undefined || config.meta.running
              ? setThere(l.id, !l.there, isThereAlready(config, l.group))
              : setSwitches((c) => withSwitchOwned(c, l.switch!, !l.there), true)
          }
        >
          {l.there ? o.orderIt : o.have}
          <span className="sr-only">: {item}</span>
        </Button>
      </div>
    </li>
  );
}

/** Which of the servers are there already: nothing in those is ordered. */
function ServersThere() {
  const o = useT().output.order;
  const config = useProject((s) => s.config);
  const set = useProject((s) => s.setServerThere);
  const nodes = allNodes(config);
  // With all of them there or bought, this is said in the first step of the design.
  if (nodes.length < 2 || config.meta.running || config.meta.mode === 'existing') return null;
  const there = config.order?.serversThere ?? [];
  return (
    <fieldset className="mb-2 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-sm">
      <legend className="float-left mr-4 font-medium">{o.serversThere}</legend>
      {nodes.map((n) => (
        <label key={n.index} className="flex cursor-pointer items-center gap-2">
          <input
            type="checkbox"
            checked={there.includes(n.index)}
            onChange={(e) => set(n.index, e.target.checked)}
            className="h-4 w-4 accent-accent-500"
          />
          <span translate="no" className="font-mono text-[13px]">
            {n.hostname}
          </span>
        </label>
      ))}
    </fieldset>
  );
}

/** What one costs, as the user was told. */
function Price({
  line,
  id = line,
  item,
  yearly = false,
  count,
}: {
  line: string;
  /** The line whatever its size. */
  id?: string;
  item: string;
  yearly?: boolean;
  count: number;
}) {
  const locale = useLocale();
  const currency = useProject((s) => s.config.order?.currency ?? 'EUR');
  const o = useT().output.order;
  const price = useProject((s) => s.config.order?.prices?.[line]);
  const set = useProject((s) => s.setOrderPrice);
  /** Entered before its size or kind was another one: gone without a word it is missing in the sum. */
  const was = useProject((s) => (price === undefined ? Object.entries(s.config.order?.prices ?? {}).find(([k]) => k !== line && (k === id || k.startsWith(`${id}|`)))?.[1] : undefined)); // prettier-ignore
  return (
    <>
      <ValidatedInput
        value={price ?? null}
        parse={parsePrice}
        format={(n) => (n === null ? '' : String(n))}
        onCommit={(n) => set(line, n)}
        placeholder={yearly ? o.pricePerYear : o.price}
        ariaLabel={o.priceAria(item)}
        className="mt-1.5 text-xs"
      />
      {was !== undefined && (
        <Button className="mt-1 px-2! py-1! text-xs!" onClick={() => set(line, was)}>
          {o.priceWas(money(was, currency, locale))}
        </Button>
      )}
      {price !== undefined && count > 1 && (
        <p className={`mt-0.5 ${muted}`}>{o.lineTotal(money(price * count, currency, locale))}</p>
      )}
    </>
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
  const bought = boughtCables(config, plan);
  const rows: {
    key: string;
    name: string;
    count: number;
    cable: Cable;
    speed: NicSpeed | null;
    kinds?: readonly CableKind[];
  }[] = [
    ...cableRuns(config, plan).flatMap((run) => {
      // In a slower port, all of them are bought for that one: the list says the same.
      const [one, more] = bought.filter((b) => b.key === run.key);
      const r = one && !more ? one : run;
      return r.key
        ? [
            {
              ...{ key: r.key, count: r.count, cable: r.cable, speed: r.speed },
              ...(r.key === 'oob' ? { kinds: ['copper'] as const } : {}),
              name: r.use === 'device' ? b.device[r.device!](r.storage ?? '') : b.use[r.use as 'oob' | 'peer' | 'link'], // prettier-ignore
            },
          ]
        : [];
    }),
    ...fibreChannel(config).map((f) => ({
      ...{ key: `fc-${f.id}`, name: b.fcCableReason, count: f.cables, cable: f.cable },
      ...{ speed: null, kinds: ['multimode', 'singlemode'] as const },
    })),
  ];
  // Some can stay in the room while others leave it: it is one device all the same, and one row.
  const each = rows.flatMap((r) => {
    const same = rows.filter((x) => x.key === r.key);
    if (same[0] !== r) return [];
    const far = same.reduce((a, b) => (b.cable.lengthM > a.cable.lengthM ? b : a));
    return [{ ...far, count: same.reduce((n, x) => n + x.count, 0) }];
  });
  return (
    <>
      <Button
        className="w-fit"
        icon={<ArrowRight className="h-4 w-4" aria-hidden />}
        onClick={() => goToField('network', 'network.portLayout')}
      >
        {o.serverCables}
      </Button>
      {each.length > 0 && (
        <Fold title={o.deviceCables} text={o.deviceCablesText}>
          <ul className="flex flex-col divide-y divide-slate-200 dark:divide-slate-800">
            {each.map((r) => (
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
function OwnParts({ prices }: { prices: boolean }) {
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
                  {prices && <Price line={p.id} item={p.item || o.newItem} count={p.count} />}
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
