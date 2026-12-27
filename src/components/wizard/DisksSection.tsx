import { SlidersHorizontal, Undo2 } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { allNodes } from '../../engine/networkRenderer.ts';
import { asksBootSsd, onOwnSsds } from '../../engine/ssdWear.ts';
import { formatTb } from '../../engine/cephCapacity.ts';
import { useT } from '../../i18n/index.ts';
import { decimalParser, integerParser } from '../../lib/parsers.ts';
import {
  bootDiskGb,
  disksOn,
  isLocal,
  planStorages,
  storageDetails,
  storageNodes,
  type PlanStorage,
} from '../../model/extraStorage.ts';
import {
  CEPH_MEDIA,
  MAX_OSDS_PER_NODE,
  type CephMedia,
  type DiskSet,
  type SsdClass,
} from '../../model/schema.ts';
import {
  fewestDisks,
  oneDisk,
  withDisks,
  withDisksOn,
  withSize,
  withSsd,
} from '../../model/storageEdit.ts';
import { useProject } from '../../store/projectStore.ts';
import { AssumedMark } from '../ui/AssumedMark.tsx';
import { Button } from '../ui/Button.tsx';
import { FormSection } from '../ui/FormSection.tsx';
import { Info } from '../ui/Info.tsx';
import { NumberStepper } from '../ui/NumberStepper.tsx';
import { Outcomes } from '../ui/Outcomes.tsx';
import { Segmented } from '../ui/Segmented.tsx';
import { ServerMark } from '../ui/ServerMark.tsx';
import { ValidatedInput } from '../ui/ValidatedInput.tsx';
import { InventoryButton } from './InventoryDialog.tsx';
import { ServerDisks } from './ServerDisks.tsx';
import { BOOT_TONE, storageTone } from './storageTone.ts';
import { useOutcomes } from './useOutcomes.ts';

const parseDisk = decimalParser(0.1, 300, { unit: 'TB' });
const parseVolume = decimalParser(0.1, 10_000, { unit: 'TB' });
const parseBootGb = integerParser(0, 100_000, { emptyAs: 0 });
const selectClass =
  'h-8 rounded-sm border border-slate-300 bg-white px-2 text-sm dark:border-slate-700 dark:bg-slate-950';
/** A disk to begin with where nobody has said yet what is there. */
const EXAMPLE: DiskSet = { disks: 2, sizeTb: 1.92, media: 'ssd' };

/** Up to this many servers, each is drawn by itself. */
const DRAWN_ALONE = 4;

/** What is in the servers: the disks of the system and those of every storage on them. */
export function DisksSection() {
  const config = useProject((s) => s.config);
  const t = useT();
  const d = t.storage.disks;
  const { outcomes } = useOutcomes();
  /** The server whose own disks are being entered. */
  const [open, setOpen] = useState<number | null>(null);
  const storages = planStorages(config);
  const inServers: InServer[] = storages.flatMap((p, at) =>
    p.kind === 'ceph' || p.kind === 'zfs-replication' || isLocal(p)
      ? storageDetails(config, p).place === 'own'
        ? [{ p, at }]
        : []
      : [],
  );
  const nodes = allNodes(config);
  /** Many servers with the same disks are drawn once. */
  const alike = nodes.filter(
    (n) =>
      n.index !== open &&
      inServers.every(
        ({ p }) => !p.nodes && storageDetails(config, p).diskNodes[String(n.index)] === undefined,
      ),
  );
  const together = nodes.length > DRAWN_ALONE && alike.length > 1 ? alike : [];
  const firstSsd = inServers.find(({ p }) => onOwnSsds(config, p))?.p.id;

  return (
    <FormSection id="disks" title={t.wizard.guide.titles.disks} terms={['osd']}>
      <div className="flex flex-col gap-2">
        <h3 className="flex flex-wrap items-center gap-2 text-sm font-semibold">
          {nodes.length > 1 ? d.every : d.one}
          <Info of={d.every}>{d.everyHint}</Info>
        </h3>
        <ul className="divide-y divide-slate-200 rounded-sm border border-slate-300 bg-white dark:divide-slate-800 dark:border-slate-700 dark:bg-slate-900">
          <BootRow />
          {inServers.map(({ p, at }) => (
            <SetRow key={p.id} p={p} at={at} asksFirst={p.id === firstSsd} />
          ))}
        </ul>
        <Outcomes items={outcomes.boot} />
      </div>

      <div data-field="storage.ceph.nodes" className="flex flex-col gap-2">
        {nodes.length > 1 && <h3 className="text-sm font-semibold">{d.perServer}</h3>}
        {together.length > 0 && (
          <div className="rounded-sm border border-slate-300 bg-white dark:border-slate-700 dark:bg-slate-900">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2">
              <span className="min-w-0 text-sm font-semibold">
                {d.same(together.length)}{' '}
                <span translate="no" className="font-mono font-normal wrap-anywhere">
                  {together.map((n) => n.hostname).join(', ')}
                </span>
              </span>
              {inServers.length > 0 && (
                <select
                  aria-label={d.otherIn}
                  value=""
                  onChange={(e) => setOpen(Number(e.target.value))}
                  className={`${selectClass} ml-auto`}
                >
                  <option value="">{d.otherIn}</option>
                  {together.map((n) => (
                    <option key={n.index} value={n.index}>
                      {n.hostname}
                    </option>
                  ))}
                </select>
              )}
            </div>
            <div className="px-3 pb-3">
              <ServerDisks node={together[0]!.index} />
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
              inServers={inServers}
              open={open === n.index}
              onOpen={nodes.length > 1 ? (yes) => setOpen(yes ? n.index : null) : null}
            />
          ))}
      </div>

      <div>
        <InventoryButton />
      </div>
    </FormSection>
  );
}

interface InServer {
  p: PlanStorage;
  /** Its place in the list of storages, which gives the colour. */
  at: number;
}

/** One server: its disks, and what differs from the others. */
function OneServer({
  node,
  hostname,
  inServers,
  open,
  onOpen,
}: {
  node: number;
  hostname: string;
  inServers: readonly InServer[];
  open: boolean;
  /** null = it is the only one. */
  onOpen: ((open: boolean) => void) | null;
}) {
  const config = useProject((s) => s.config);
  const change = useProject((s) => s.changeStorages);
  const d = useT().storage.disks;
  const here = inServers.filter(({ p }) => storageNodes(config, p).includes(node));
  const differs = (p: PlanStorage) =>
    storageDetails(config, p).diskNodes[String(node)] !== undefined;
  return (
    <div className="rounded-sm border border-slate-300 bg-white dark:border-slate-700 dark:bg-slate-900">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2">
        <span translate="no" className="font-mono text-sm font-semibold">
          {hostname}
        </span>
        {here.some(({ p }) => differs(p)) && (
          <span className="rounded-sm bg-slate-200 px-1.5 py-0.5 text-xs dark:bg-slate-800">
            {d.differs}
          </span>
        )}
        {onOpen && here.length > 0 && (
          <Button
            variant="ghost"
            className="ml-auto px-2! py-1!"
            icon={<SlidersHorizontal className="h-3.5 w-3.5" aria-hidden />}
            aria-expanded={open}
            aria-label={d.otherOn(hostname)}
            onClick={() => onOpen(!open)}
          >
            {open ? d.close : d.other}
          </Button>
        )}
      </div>
      <div className="px-3 pb-3">
        <ServerDisks node={node} />
      </div>
      {open && (
        <ul className="divide-y divide-slate-200 border-t border-slate-200 dark:divide-slate-800 dark:border-slate-800">
          {here.map(({ p, at }) => (
            <Row key={p.id} tone={storageTone(at)} name={p.id} mono>
              <SetCells
                p={p}
                set={disksOn(config, p, node) ?? EXAMPLE}
                where={hostname}
                onChange={(next) => change((c) => withDisksOn(c, p, node, next))}
              />
              {differs(p) && (
                <Button
                  variant="ghost"
                  className="px-2! py-1!"
                  icon={<Undo2 className="h-3.5 w-3.5" aria-hidden />}
                  onClick={() => change((c) => withDisksOn(c, p, node, null))}
                >
                  {d.asOthers}
                </Button>
              )}
            </Row>
          ))}
        </ul>
      )}
    </div>
  );
}

function Row({
  tone,
  name,
  mono = false,
  children,
}: {
  tone: string;
  name: string;
  mono?: boolean;
  children: ReactNode;
}) {
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-2.5 px-3 py-2.5">
      <span className="flex w-24 min-w-0 items-center gap-2 text-sm font-medium">
        <span aria-hidden className={`h-4 w-4 shrink-0 rounded-xs border-2 ${tone}`} />
        <span className={`min-w-0 wrap-anywhere ${mono ? 'font-mono' : ''}`}>{name}</span>
      </span>
      {children}
    </li>
  );
}

/** One figure with its unit behind it. */
const Cell = ({ after, children }: { after?: string; children: ReactNode }) => (
  <span className="inline-flex items-center gap-1.5 text-sm">
    {children}
    {after && <span className="text-slate-600 dark:text-slate-400">{after}</span>}
  </span>
);

function SetCells({
  p,
  set,
  where,
  onChange,
}: {
  p: PlanStorage;
  set: DiskSet;
  /** Said to those who cannot see in which row it stands. */
  where: string;
  onChange: (set: DiskSet) => void;
}) {
  const config = useProject((s) => s.config);
  const t = useT();
  const d = t.storage.disks;
  const { layout } = storageDetails(config, p);
  const zfs = p.kind === 'zfs-replication' || p.kind === 'local-zfs';
  const count = (
    <NumberStepper
      value={set.disks}
      min={fewestDisks(config, p)}
      max={MAX_OSDS_PER_NODE}
      onChange={(disks) => onChange({ ...set, disks })}
      ariaLabel={d.countAria(p.id, where)}
    />
  );
  const size = (
    <ValidatedInput
      value={set.sizeTb}
      parse={oneDisk(p) ? parseVolume : parseDisk}
      onCommit={(sizeTb) => onChange({ ...set, sizeTb })}
      ariaLabel={d.sizeAria(p.id, where)}
      className="w-[4.5rem]"
      mono
    />
  );
  const media = (
    <Segmented
      label={d.mediaAria(p.id, where)}
      hideLabel
      value={set.media}
      options={CEPH_MEDIA.map((m) => ({ value: m, label: d.media[m] }))}
      onChange={(m: CephMedia) => onChange({ ...set, media: m })}
    />
  );
  return (
    <>
      {p.kind === 'ceph' ? (
        <>
          <span data-field="storage.ceph.osdsPerNode">
            <Cell after="×">{count}</Cell>
          </span>
          <span data-field="storage.ceph.osdSizeTb">
            <Cell after="TB">{size}</Cell>
          </span>
          <span data-field="storage.ceph.media">{media}</span>
        </>
      ) : zfs ? (
        <>
          <span data-field="storage.zfs.disksPerNode">
            <Cell after="×">{count}</Cell>
          </span>
          <span data-field="storage.zfs.diskSizeTb">
            <Cell after="TB">{size}</Cell>
          </span>
          <span data-field="storage.zfs.media">{media}</span>
        </>
      ) : (
        <>
          <Cell after="TB">{size}</Cell>
          {media}
        </>
      )}
      {zfs && layout === 'mirror' && set.disks % 2 === 1 && (
        <span className="text-xs font-medium text-amber-800 dark:text-amber-300">
          {t.storage.capacity.oddDisks}
        </span>
      )}
    </>
  );
}

/** The disks every server has for one storage. */
function SetRow({ p, at, asksFirst }: { p: PlanStorage; at: number; asksFirst: boolean }) {
  const config = useProject((s) => s.config);
  const change = useProject((s) => s.changeStorages);
  const d = useT().storage.disks;
  const { disks, ssd } = storageDetails(config, p);
  const start: DiskSet = { ...EXAMPLE, disks: oneDisk(p) ? 1 : EXAMPLE.disks };
  return (
    <Row tone={storageTone(at)} name={p.id} mono>
      {disks ? (
        <>
          <SetCells
            p={p}
            set={disks}
            where={d.every}
            onChange={(next) => change((c) => withDisks(c, p, next))}
          />
          {p.kind === 'ceph' && (
            <>
              <ServerMark field="storage.ceph.osdsPerNode" />
              <ServerMark field="storage.ceph.osdSizeTb" />
              <ServerMark field="storage.ceph.media" />
            </>
          )}
          {onOwnSsds(config, p) &&
            (asksFirst ? (
              <span data-field="storage.dataSsd">
                <Grade value={ssd} of={p.id} onChange={(v) => change((c) => withSsd(c, p, v))} />
              </span>
            ) : (
              <Grade value={ssd} of={p.id} onChange={(v) => change((c) => withSsd(c, p, v))} />
            ))}
        </>
      ) : (
        <Button className="px-2! py-1!" onClick={() => change((c) => withDisks(c, p, start))}>
          {d.enter}
        </Button>
      )}
    </Row>
  );
}

/** Consumer or enterprise: what the wear and the speed of small writes depend on. */
function Grade({
  value,
  of,
  onChange,
}: {
  value: SsdClass | undefined;
  of: string;
  onChange: (value: SsdClass | undefined) => void;
}) {
  const t = useT().storage;
  const s = t.step.ssd;
  return (
    <span className="inline-flex flex-wrap items-center gap-x-1.5 gap-y-1">
      <select
        aria-label={t.disks.gradeAria(of)}
        value={value ?? 'unknown'}
        onChange={(e) =>
          onChange(e.target.value === 'unknown' ? undefined : (e.target.value as SsdClass))
        }
        className={selectClass}
      >
        {(['enterprise', 'consumer', 'unknown'] as const).map((v) => (
          <option key={v} value={v}>
            {t.disks.grade[v]}
          </option>
        ))}
      </select>
      <Info of={t.disks.gradeAria(of)}>{s.description}</Info>
      {value === 'consumer' && (
        <span className="basis-full text-xs text-amber-800 dark:text-amber-300">
          {t.disks.consumerNote}
          <Info of={t.disks.gradeAria(of)}>{s.consumerHint}</Info>
        </span>
      )}
    </span>
  );
}

/** The disks Proxmox VE itself is on. */
function BootRow() {
  const config = useProject((s) => s.config);
  const update = useProject((s) => s.updateStorage);
  const change = useProject((s) => s.changeStorages);
  const t = useT().storage;
  const s = t.step;
  const { gb, on } = bootDiskGb(config);
  const { bootDisk, bootSsd } = config.storage;
  const size = (
    <Cell after="GB">
      <ValidatedInput
        value={gb}
        parse={parseBootGb}
        format={(n) => (n === 0 ? '' : String(n))}
        onCommit={(n) =>
          on ? change((c) => withSize(c, on, n / 1000)) : update({ bootDiskGb: n })
        }
        ariaLabel={s.bootSize}
        className="w-[4.5rem]"
        mono
      />
    </Cell>
  );
  return (
    <Row tone={BOOT_TONE} name={t.disks.system}>
      <span data-field="storage.bootDisk" className="inline-flex flex-wrap items-center gap-1.5">
        <select
          aria-label={s.bootLabel}
          value={bootDisk}
          onChange={(e) => update({ bootDisk: e.target.value as typeof bootDisk })}
          className={selectClass}
        >
          <option value="zfs-mirror">{t.disks.boot['zfs-mirror']}</option>
          <option value="hw-raid">{t.disks.boot['hw-raid']}</option>
          <option value="single">{t.disks.boot.single}</option>
        </select>
        <Info of={s.bootLabel}>
          <span className="block">{`${s.bootMirror}: ${s.bootMirrorDesc}`}</span>
          <span className="mt-1.5 block">{`${s.bootHwRaid}: ${s.bootHwRaidDesc}`}</span>
          <span className="mt-1.5 block">{`${s.bootSingle}: ${s.bootSingleDesc}`}</span>
        </Info>
        <ServerMark field="storage.bootDisk" />
        <AssumedMark field="storage.bootDisk" />
      </span>
      <span className="inline-flex items-center gap-1.5">
        {on ? (
          <span data-field="storage.zfs.systemDiskTb">{size}</span>
        ) : (
          <span data-field="storage.bootDiskGb">{size}</span>
        )}
        <Info of={s.bootSize}>{on ? t.disks.sizeShared(on.id) : s.bootSizeHint}</Info>
      </span>
      {asksBootSsd(config) && (
        <span data-field="storage.bootSsd">
          <Grade value={bootSsd} of={t.disks.system} onChange={(v) => update({ bootSsd: v })} />
        </span>
      )}
      {on && (
        <span className="text-[13px] text-slate-600 dark:text-slate-400">
          {t.disks.alsoHolds(on.id)}
        </span>
      )}
      {gb >= 1000 && <span className="sr-only">{formatTb(gb / 1000)}</span>}
    </Row>
  );
}
