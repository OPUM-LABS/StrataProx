// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { EthernetPort, SlidersHorizontal, Undo2 } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import {
  CEPH_MON_MGR_GB,
  computeSizing,
  formatGb,
  suggestedServer,
} from '../../engine/computeSizing.ts';
import { allNodes } from '../../engine/networkRenderer.ts';
import { useT } from '../../i18n/index.ts';
import { goToField } from '../../lib/focusField.ts';
import { integerParser, zodParser } from '../../lib/parsers.ts';
import { nodeCompute } from '../../model/derive.ts';
import {
  differs,
  modelOf,
  ownModel,
  passthroughServers,
  serverLine,
  usualHardware,
  withCardOn,
  withCardsInAll,
  withHardwareOn,
  withUsualHardware,
  type Hardware,
} from '../../model/hardware.ts';
import { MAX_SOCKETS, OrderModelSchema, type ProjectConfig } from '../../model/schema.ts';
import { useProject } from '../../store/projectStore.ts';
import { Button } from '../ui/Button.tsx';
import { FormSection } from '../ui/FormSection.tsx';
import { Info } from '../ui/Info.tsx';
import { NumberStepper } from '../ui/NumberStepper.tsx';
import { ServerMark } from '../ui/ServerMark.tsx';
import { ValidatedInput } from '../ui/ValidatedInput.tsx';
import { Unfold } from '../ui/Unfold.tsx';

const parseCores = integerParser(0, 1024, { emptyAs: 0 });
const parseRam = integerParser(0, 65_536, { emptyAs: 0 });
const parseModel = zodParser(OrderModelSchema);
const optional = (n: number) => (n === 0 ? '' : String(n));
const selectClass =
  'h-8 rounded-sm border border-slate-300 bg-white px-2 text-sm dark:border-slate-700 dark:bg-slate-950';
const box = 'rounded-sm border border-slate-300 bg-white dark:border-slate-700 dark:bg-slate-900';
/** Up to this many servers, each is drawn by itself. */
const DRAWN_ALONE = 4;

/** What is in the servers: one line for all of them, and each with what its RAM is used for. */
export function HardwareSection() {
  const config = useProject((s) => s.config);
  const change = useProject((s) => s.changeHardware);
  const setModel = useProject((s) => s.setOrderModel);
  const t = useT();
  const h = t.wizard.hardware;
  const c = t.wizard.compute;
  /** The server whose own hardware is being entered. */
  const [open, setOpen] = useState<number | null>(null);
  const nodes = allNodes(config);
  const several = nodes.length > 1;
  const usual = usualHardware(config);
  const cards = passthroughServers(config);
  const set = (patch: Partial<Hardware>) => change((x) => withUsualHardware(x, patch));
  const { hosts } = computeSizing(config);
  const first = nodes.find((n) => !differs(config, n.index));
  /** More or fewer Ceph disks take more or less RAM; a monitor makes no difference worth a line. */
  const sameRoom = (node: number) =>
    first !== undefined &&
    Math.abs(hosts[node - 1]!.guestGb - hosts[first.index - 1]!.guestGb) <= CEPH_MON_MGR_GB;
  /** Many alike are drawn once. */
  const alike = nodes.filter(
    (n) =>
      n.index !== open &&
      !differs(config, n.index) &&
      sameRoom(n.index) &&
      cards.includes(n.index) === (cards.length === nodes.length),
  );
  const together = nodes.length > DRAWN_ALONE && alike.length > 1 ? alike : [];
  const all = h.every;
  const offer = suggestedServer(config);

  return (
    <FormSection id="compute" title={t.wizard.guide.titles.compute}>
      <div className="flex flex-col gap-2">
        <h3 className="flex flex-wrap items-center gap-2 text-sm font-semibold">
          {several ? h.every : h.one}
          <Info of={h.every}>{`${several ? `${h.everyHint} ` : ''}${c.description}`}</Info>
        </h3>
        {offer && (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm">
            <p>{h.offer(offer.cores, offer.ramGb)}</p>
            <Button
              onClick={() =>
                set({
                  socketsPerNode: 1,
                  coresPerSocket: offer.cores,
                  ramPerNodeGb: offer.ramGb,
                })
              }
            >
              {h.takeOffer}
            </Button>
          </div>
        )}
        <div className={`${box} flex flex-wrap items-center gap-x-5 gap-y-3 px-3 py-3`}>
          <span data-field="cluster.compute.socketsPerNode">
            <Cell after="CPU">
              <NumberStepper
                value={usual.socketsPerNode}
                min={1}
                max={MAX_SOCKETS}
                onChange={(socketsPerNode) => set({ socketsPerNode })}
                ariaLabel={`${c.sockets}, ${all}`}
              />
            </Cell>
          </span>
          <span data-field="cluster.compute.coresPerSocket">
            <Cell after={h.coresEach} info={c.coresHint} of={c.cores}>
              <ValidatedInput
                value={usual.coresPerSocket}
                parse={parseCores}
                format={optional}
                onCommit={(coresPerSocket) => set({ coresPerSocket })}
                ariaLabel={`${c.cores}, ${all}`}
                className="w-20"
                mono
              />
            </Cell>
            <ServerMark field="cluster.compute.coresPerSocket" />
          </span>
          <span data-field="cluster.compute.ramPerNodeGb">
            <Cell after="GB RAM">
              <ValidatedInput
                value={usual.ramPerNodeGb}
                parse={parseRam}
                format={optional}
                onCommit={(ramPerNodeGb) => set({ ramPerNodeGb })}
                ariaLabel={`${c.ram}, ${all}`}
                className="w-24"
                mono
              />
            </Cell>
            <ServerMark field="cluster.compute.ramPerNodeGb" />
          </span>
          <span data-field="order.models.servers" className="min-w-52 flex-1">
            <Cell info={c.modelHint} of={c.model} wide>
              <ValidatedInput
                value={config.order?.models?.servers ?? ''}
                parse={parseModel}
                onCommit={(model) => setModel('servers', model)}
                ariaLabel={`${c.model}, ${all}`}
                placeholder={h.model}
                className="w-full"
              />
            </Cell>
          </span>
          <span data-field="backup.features.gpuPassthrough">
            <CardBox
              checked={cards.length === nodes.length && cards.length > 0}
              some={cards.length > 0}
              label={h.card}
              onChange={(yes) => change((x) => withCardsInAll(x, yes))}
            />
          </span>
        </div>
      </div>

      <div data-field="cluster.compute.nodes" className="flex flex-col gap-2">
        {several && <h3 className="text-sm font-semibold">{h.perServer}</h3>}
        {together.length > 0 && (
          <div className={box}>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2">
              <span className="min-w-0 text-sm font-semibold">
                {t.storage.disks.same(together.length)}{' '}
                <span translate="no" className="font-mono font-normal wrap-anywhere">
                  {together.map((n) => n.hostname).join(', ')}
                </span>
              </span>
              <select
                aria-label={h.otherIn}
                value=""
                onChange={(e) => setOpen(Number(e.target.value))}
                className={`${selectClass} ml-auto`}
              >
                <option value="">{h.otherIn}</option>
                {together.map((n) => (
                  <option key={n.index} value={n.index}>
                    {n.hostname}
                  </option>
                ))}
              </select>
            </div>
            <div className="px-3 pb-3">
              <RamBar node={together[0]!.index} />
            </div>
          </div>
        )}
        {nodes
          .filter((n) => !together.includes(n))
          .map((n) => (
            <OneServer
              key={n.index}
              node={n.index}
              hostname={n.hostname}
              open={open === n.index}
              onOpen={several ? (yes) => setOpen(yes ? n.index : null) : null}
            />
          ))}
        <Legend config={config} />
      </div>
    </FormSection>
  );
}

/** One figure with its unit behind it. */
function Cell({
  after,
  info,
  of = '',
  wide = false,
  children,
}: {
  after?: string;
  info?: string;
  of?: string;
  wide?: boolean;
  children: ReactNode;
}) {
  return (
    <span className={`${wide ? 'flex' : 'inline-flex'} items-center gap-1.5 text-sm`}>
      {children}
      {after && <span className="text-slate-600 dark:text-slate-400">{after}</span>}
      {info && <Info of={of}>{info}</Info>}
    </span>
  );
}

function CardBox({
  checked,
  some,
  label,
  onChange,
}: {
  checked: boolean;
  /** Only in some of the servers. */
  some: boolean;
  label: string;
  onChange: (yes: boolean) => void;
}) {
  const b = useT().wizard.backup;
  return (
    <span className="inline-flex items-center gap-1.5 text-sm">
      <label className="inline-flex items-center gap-1.5">
        <input
          type="checkbox"
          checked={checked}
          ref={(el) => {
            if (el) el.indeterminate = some && !checked;
          }}
          onChange={(e) => onChange(e.target.checked)}
          className="h-4 w-4 accent-accent-500"
        />
        {label}
      </label>
      <Info of={label}>{b.gpuDescription}</Info>
    </span>
  );
}

function OneServer({
  node,
  hostname,
  open,
  onOpen,
}: {
  node: number;
  hostname: string;
  open: boolean;
  /** null = it is the only one. */
  onOpen: ((open: boolean) => void) | null;
}) {
  const config = useProject((s) => s.config);
  const change = useProject((s) => s.changeHardware);
  const setModel = useProject((s) => s.setOrderModel);
  const t = useT();
  const h = t.wizard.hardware;
  const c = t.wizard.compute;
  const own = differs(config, node);
  const hw = nodeCompute(config, node);
  const set = (patch: Partial<Hardware>) => change((x) => withHardwareOn(x, node, patch));
  return (
    <div className={box}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2">
        <span translate="no" className="font-mono text-sm font-semibold">
          {hostname}
        </span>
        {own && (
          <span className="rounded-sm bg-slate-200 px-1.5 py-0.5 text-xs dark:bg-slate-800">
            {h.differs}
          </span>
        )}
        {onOpen && (
          <Button
            className="ml-auto px-2! py-1!"
            icon={<SlidersHorizontal className="h-3.5 w-3.5" aria-hidden />}
            aria-expanded={open}
            aria-label={h.otherOn(hostname)}
            onClick={() => onOpen(!open)}
          >
            {open ? t.storage.disks.close : own ? h.edit : h.other}
          </Button>
        )}
      </div>
      <div className="px-3 pb-3">
        <RamBar node={node} />
      </div>
      <Unfold open={open}>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-3 border-t border-slate-200 px-3 py-3 dark:border-slate-800">
          <Cell after="CPU">
            <NumberStepper
              value={hw.socketsPerNode}
              min={1}
              max={MAX_SOCKETS}
              onChange={(socketsPerNode) => set({ socketsPerNode })}
              ariaLabel={`${c.sockets}, ${hostname}`}
            />
          </Cell>
          <Cell after={h.coresEach}>
            <ValidatedInput
              value={hw.coresPerSocket}
              parse={parseCores}
              format={optional}
              onCommit={(coresPerSocket) => set({ coresPerSocket })}
              ariaLabel={`${c.cores}, ${hostname}`}
              className="w-20"
              mono
            />
          </Cell>
          <Cell after="GB RAM">
            <ValidatedInput
              value={hw.ramPerNodeGb}
              parse={parseRam}
              format={optional}
              onCommit={(ramPerNodeGb) => set({ ramPerNodeGb })}
              ariaLabel={`${c.ram}, ${hostname}`}
              className="w-24"
              mono
            />
          </Cell>
          <span className="min-w-52 flex-1">
            <ValidatedInput
              value={ownModel(config, node)}
              parse={parseModel}
              onCommit={(model) => setModel(serverLine(node), model)}
              ariaLabel={`${c.model}, ${hostname}`}
              placeholder={config.order?.models?.servers || h.model}
              className="w-full"
            />
          </span>
          <CardBox
            checked={passthroughServers(config).includes(node)}
            some={false}
            label={h.card}
            onChange={(yes) => change((x) => withCardOn(x, node, yes))}
          />
          <Button
            variant="ghost"
            className="px-2! py-1!"
            icon={<EthernetPort className="h-3.5 w-3.5" aria-hidden />}
            onClick={() => goToField('network', 'network.nodePorts')}
          >
            {h.ports}
          </Button>
          {own && (
            <Button
              variant="ghost"
              className="px-2! py-1!"
              icon={<Undo2 className="h-3.5 w-3.5" aria-hidden />}
              onClick={() => {
                if (ownModel(config, node)) setModel(serverLine(node), '');
                change((x) => withHardwareOn(x, node, null));
              }}
            >
              {t.storage.disks.asOthers}
            </Button>
          )}
        </div>
      </Unfold>
    </div>
  );
}

const PARTS = [
  { key: 'pve', tone: 'bg-slate-500' },
  { key: 'zfs', tone: 'bg-sky-600' },
  { key: 'ceph', tone: 'bg-violet-600' },
  { key: 'guests', tone: 'bg-emerald-600' },
] as const;

/** The RAM of a server: what the system takes, and what is left for VMs. */
function RamBar({ node }: { node: number }) {
  const config = useProject((s) => s.config);
  const facts = useProject((s) => s.servers[String(node)]);
  const t = useT();
  const h = t.wizard.hardware;
  const gb = (n: number) => t.common.num(formatGb(n));
  const hw = nodeCompute(config, node);
  const host = computeSizing(config).hosts[node - 1];
  const ram = hw.ramPerNodeGb;
  const parts = host && {
    pve: host.pveGb,
    zfs: host.zfsGb,
    ceph: host.cephGb,
    guests: host.guestGb,
  };
  /** What a read found in it. */
  const found = (facts?.devices?.pci ?? [])
    .filter((d) => d.kind === 'gpu' || d.kind === 'accelerator')
    .map((d) => d.name);
  const model = modelOf(config, node);
  return (
    <div className="flex flex-col gap-1.5 rounded-sm bg-slate-100 px-3 py-2.5 dark:bg-slate-950">
      <p className="flex flex-wrap justify-between gap-x-4 gap-y-1 text-[13px]">
        <span>
          {[
            hw.coresPerSocket ? h.cpu(hw.socketsPerNode, hw.coresPerSocket) : h.cpuOpen,
            ram ? `${gb(ram)} RAM` : h.ramOpen,
            model,
            passthroughServers(config).includes(node) && h.card,
          ]
            .filter(Boolean)
            .join(' · ')}
        </span>
        {ram > 0 && parts && <span className="font-medium">{h.forGuests(gb(parts.guests))}</span>}
      </p>
      {ram > 0 && parts && (
        <div
          role="img"
          aria-label={PARTS.filter((p) => parts[p.key] > 0)
            .map((p) => `${h.parts[p.key]} ${gb(parts[p.key])}`)
            .join(', ')}
          title={PARTS.filter((p) => parts[p.key] > 0)
            .map((p) => `${h.parts[p.key]} ${gb(parts[p.key])}`)
            .join(' · ')}
          className="flex h-3 gap-px overflow-hidden rounded-xs bg-slate-300 dark:bg-slate-700"
        >
          {PARTS.map(
            (p) =>
              parts[p.key] > 0 && (
                <span
                  key={p.key}
                  className={`min-w-1 ${p.tone}`}
                  style={{ width: `${Math.min(100, (parts[p.key] / ram) * 100)}%` }}
                />
              ),
          )}
        </div>
      )}
      {found.length > 0 && (
        <p className="text-xs text-slate-600 dark:text-slate-400">{h.found(found.join(', '))}</p>
      )}
    </div>
  );
}

/** What the colours mean, once for all servers, with how much it is at most. */
function Legend({ config }: { config: ProjectConfig }) {
  const h = useT().wizard.hardware;
  const { hosts } = computeSizing(config);
  const has = {
    pve: true,
    zfs: hosts.some((x) => x.zfsGb > 0),
    ceph: hosts.some((x) => x.cephGb > 0),
    guests: true,
  };
  if (allNodes(config).every((n) => nodeCompute(config, n.index).ramPerNodeGb === 0)) return null;
  return (
    <ul className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px]">
      {PARTS.filter((p) => has[p.key]).map((p) => (
        <li key={p.key} className="inline-flex items-center gap-1.5">
          <span aria-hidden className={`h-3 w-3 rounded-xs ${p.tone}`} />
          {h.parts[p.key]}
        </li>
      ))}
      <li>
        <Info of={h.parts.pve}>{h.partsHint}</Info>
      </li>
    </ul>
  );
}
