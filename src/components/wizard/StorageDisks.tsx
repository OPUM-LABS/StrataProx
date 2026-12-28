import type { ReactNode } from 'react';
import { formatTb } from '../../engine/cephCapacity.ts';
import { allNodes } from '../../engine/networkRenderer.ts';
import { asksBootSsd, onOwnSsds } from '../../engine/ssdWear.ts';
import { useT } from '../../i18n/index.ts';
import { integerParser } from '../../lib/parsers.ts';
import { derive } from '../../model/derive.ts';
import {
  bootDiskGb,
  planStorages,
  storageDetails,
  storageNodes,
  type PlanStorage,
} from '../../model/extraStorage.ts';
import type { DiskSet } from '../../model/schema.ts';
import {
  kindOf,
  oneDisk,
  withDisks,
  withPlace,
  withSize,
  withSsd,
} from '../../model/storageEdit.ts';
import { useProject } from '../../store/projectStore.ts';
import { AssumedMark } from '../ui/AssumedMark.tsx';
import { Button } from '../ui/Button.tsx';
import { Info } from '../ui/Info.tsx';
import { Outcomes } from '../ui/Outcomes.tsx';
import { Segmented } from '../ui/Segmented.tsx';
import { ServerMark } from '../ui/ServerMark.tsx';
import { ValidatedInput } from '../ui/ValidatedInput.tsx';
import { Cell, Grade, SetCells } from './DiskCells.tsx';
import { EXAMPLE, selectClass } from './diskSets.ts';
import { RealRow } from './RealRow.tsx';
import { useReal } from './useReal.ts';
import { BOOT_TONE } from './storageTone.ts';
import { useOutcomes } from './useOutcomes.ts';

const parseBootGb = integerParser(0, 100_000, { emptyAs: 0 });

/** What stands for every server, with its explanation behind the label. */
function Line({ more, children }: { more?: ReactNode; children: ReactNode }) {
  const several = useProject((s) => derive(s.config).nodeCount > 1);
  const d = useT().storage.disks;
  const label = several ? d.every : d.one;
  return (
    <div className="flex flex-col gap-1.5 px-4 py-3">
      <span className="flex items-center gap-1 text-sm font-medium text-slate-700 dark:text-slate-200">
        {label}
        {(several || more) && (
          <Info of={label}>
            {several && <span className="block">{d.everyHint}</span>}
            {more}
          </Info>
        )}
      </span>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2.5">{children}</div>
    </div>
  );
}

/** The disks of one storage, the same in every server; on its card. */
export function StorageDisks({ p }: { p: PlanStorage }) {
  const config = useProject((s) => s.config);
  const change = useProject((s) => s.changeStorages);
  const t = useT().storage;
  const d = t.disks;
  const c = t.capacity;
  const { disks, ssd, place, diskNodes } = storageDetails(config, p);
  const has = storageNodes(config, p);
  const others = allNodes(config)
    .filter((n) => has.includes(n.index) && diskNodes[String(n.index)] !== undefined)
    .map((n) => n.hostname);
  const zfs = kindOf(p) === 'local-zfs';
  const own = p.kind === 'ceph' || place === 'own';
  const start: DiskSet = { ...EXAMPLE, disks: oneDisk(p) ? 1 : EXAMPLE.disks };
  const setPlace = (next: 'own' | 'system') => change((x) => withPlace(x, p, next));
  const places = [
    { value: 'own' as const, label: c.placeOwn },
    { value: 'system' as const, label: c.placeSystem },
  ];
  const grade = <Grade value={ssd} of={p.id} onChange={(v) => change((x) => withSsd(x, p, v))} />;
  const asksFirst = planStorages(config).find((x) => onOwnSsds(config, x))?.id === p.id;
  return (
    <Line
      more={
        p.kind !== 'ceph' && (
          <>
            <span className="mt-1.5 block">{`${c.placeOwn}: ${c.placeOwnDesc}`}</span>
            <span className="mt-1.5 block">{`${c.placeSystem}: ${c.placeSystemDesc}`}</span>
          </>
        )
      }
    >
      {p.kind !== 'ceph' &&
        (zfs ? (
          <Segmented
            field="storage.zfs.place"
            label={c.place}
            hideLabel
            value={place}
            onChange={setPlace}
            options={places}
          />
        ) : (
          <Segmented
            field="storage.local.place"
            label={c.place}
            hideLabel
            value={place}
            onChange={setPlace}
            options={places}
          />
        ))}
      {!own ? (
        zfs && <span className="text-[13px] text-slate-600 dark:text-slate-400">{d.asSystem}</span>
      ) : disks ? (
        <>
          <SetCells
            p={p}
            set={disks}
            where={d.every}
            onChange={(next) => change((x) => withDisks(x, p, next))}
          />
          {p.kind === 'ceph' && (
            <>
              <ServerMark field="storage.ceph.osdsPerNode" />
              <ServerMark field="storage.ceph.osdSizeTb" />
              <ServerMark field="storage.ceph.media" />
            </>
          )}
          {onOwnSsds(config, p) &&
            (asksFirst ? <span data-field="storage.dataSsd">{grade}</span> : grade)}
          {others.length > 0 && (
            <span className="basis-full text-[13px]">
              {d.except(others.join(', '), others.length)}
            </span>
          )}
        </>
      ) : (
        <Button className="px-2! py-1!" onClick={() => change((x) => withDisks(x, p, start))}>
          {d.enter}
        </Button>
      )}
    </Line>
  );
}

/** The boot disks of each server, as last read: old and new servers seldom have the same. */
function SystemOnServers() {
  const { uses } = useReal();
  const mine = [...uses.values()].flat().filter((u) => u.kind === 'system');
  if (mine.length === 0) return null;
  return (
    <ul className="@container divide-y divide-slate-200 border-t border-slate-200 px-4 dark:divide-slate-800 dark:border-slate-800">
      {mine.map((u) => (
        <RealRow
          key={u.node}
          use={u}
          name={
            <span translate="no" className="font-mono">
              {u.host}
            </span>
          }
        />
      ))}
    </ul>
  );
}

/** The disks Proxmox VE itself is on: no storage of its own, but disks all the same. */
export function SystemCard() {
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
  const { outcomes } = useOutcomes();
  return (
    <article
      aria-label={t.disks.system}
      className="rounded-sm border border-slate-300 bg-white dark:border-slate-700 dark:bg-slate-900"
    >
      <header className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 pt-3">
        <span aria-hidden className={`h-4 w-4 shrink-0 rounded-xs border-2 ${BOOT_TONE}`} />
        <h3 className="text-sm font-semibold">{t.disks.system}</h3>
        <span className="text-sm">{t.disks.systemIs}</span>
      </header>
      <Line>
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
      </Line>
      <SystemOnServers />
      <div className="px-4 pb-3 empty:hidden">
        <Outcomes items={outcomes.boot} />
      </div>
    </article>
  );
}
