import { InventoryButton } from './InventoryDialog.tsx';
import { ChevronRight } from 'lucide-react';
import { useMemo } from 'react';
import {
  CEPH_FULL,
  CEPH_NEARFULL,
  cephCapacity,
  describeLayout,
  formatTb,
  formatTib,
  limitExplanation,
  pct,
  type CephCapacity,
} from '../../engine/cephCapacity.ts';
import { useLocale, useT } from '../../i18n/index.ts';
import { decimalParser } from '../../lib/parsers.ts';
import {
  CEPH_MEDIA,
  MAX_OSDS_PER_NODE,
  type CephMedia,
  type OsdLayout,
} from '../../model/schema.ts';
import { useProject } from '../../store/projectStore.ts';
import { Button } from '../ui/Button.tsx';
import { Field } from '../ui/Field.tsx';
import { FormSection } from '../ui/FormSection.tsx';
import { NumberStepper } from '../ui/NumberStepper.tsx';
import { Segmented } from '../ui/Segmented.tsx';
import { ValidatedInput } from '../ui/ValidatedInput.tsx';

const parseOsdSize = decimalParser(0.1, 100, { unit: 'TB' });
const parsePlanned = decimalParser(0, 100_000, { unit: 'TB', emptyAs: 0 });
const formatPlanned = (n: number) => (n === 0 ? '' : String(n));

export function CephCapacitySection() {
  const config = useProject((s) => s.config);
  const update = useProject((s) => s.updateCeph);
  const ceph = config.storage.ceph;
  const cap = useMemo(() => cephCapacity(config), [config]);
  const t = useT();
  const c = t.storage.ceph;

  return (
    <FormSection title={c.title} description={c.description}>
      <div className="grid gap-5 sm:grid-cols-2">
        <Field
          field="storage.ceph.osdsPerNode"
          label={ceph.nodes ? c.osdsPerNodeDefault : c.osdsPerNode}
          hint={c.osdsHint}
        >
          {(id, hint) => (
            <NumberStepper
              id={id}
              describedBy={hint}
              value={ceph.osdsPerNode}
              min={1}
              max={MAX_OSDS_PER_NODE}
              onChange={(osdsPerNode) => update({ osdsPerNode })}
            />
          )}
        </Field>
        <Field field="storage.ceph.osdSizeTb" label={c.diskSize} hint={c.diskSizeHint}>
          {(id, hint) => (
            <ValidatedInput
              id={id}
              describedBy={hint}
              value={ceph.osdSizeTb}
              parse={parseOsdSize}
              onCommit={(osdSizeTb) => update({ osdSizeTb })}
              className="max-w-40"
              mono
            />
          )}
        </Field>
      </div>

      <div className="grid gap-5 sm:grid-cols-2">
        <Segmented
          field="storage.ceph.media"
          label={c.diskType}
          value={ceph.media}
          onChange={(media) => update({ media })}
          options={(['nvme', 'ssd', 'hdd'] as const).map((m) => ({
            value: m,
            label: t.common.labels.cephMedia[m],
          }))}
        />
        <Segmented
          field="storage.ceph.replicas"
          label={c.replicas}
          value={String(ceph.replicas) as '2' | '3'}
          onChange={(v) => update({ replicas: v === '2' ? 2 : 3 })}
          options={[
            { value: '3', label: c.replicas3 },
            { value: '2', label: c.replicas2 },
          ]}
        />
      </div>

      <Field field="storage.ceph.plannedDataTb" label={c.plannedLabel} hint={c.plannedHint}>
        {(id, hint) => (
          <ValidatedInput
            id={id}
            describedBy={hint}
            value={ceph.plannedDataTb}
            parse={parsePlanned}
            format={formatPlanned}
            onCommit={(plannedDataTb) => update({ plannedDataTb })}
            placeholder={c.plannedPlaceholder}
            className="max-w-40"
            mono
          />
        )}
      </Field>

      <div>
        <InventoryButton />
      </div>

      {cap.nodes > 1 && <PerNodeDisks cap={cap} />}

      <CapacityCard cap={cap} />
    </FormSection>
  );
}

function Stat({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <div className="flex flex-col">
      <dt className="text-xs text-slate-600 dark:text-slate-400">{label}</dt>
      <dd className="font-mono text-lg font-semibold tabular-nums">{value}</dd>
      <dd className="text-xs text-slate-600 dark:text-slate-400">{sub}</dd>
    </div>
  );
}

function CapacityCard({ cap }: { cap: CephCapacity }) {
  const locale = useLocale();
  const planned = cap.plannedTb;
  const plannedPos = cap.plannedFill === null ? null : Math.min(cap.plannedFill, 1);
  const plannedTone =
    cap.plannedFill === null
      ? ''
      : cap.plannedFill >= CEPH_NEARFULL
        ? 'text-red-700 dark:text-red-400'
        : planned !== null && planned > cap.recommendedTb
          ? 'text-amber-700 dark:text-amber-400'
          : 'text-emerald-700 dark:text-emerald-400';
  const t = useT();
  const c = t.storage.ceph;
  const num = t.common.num;

  return (
    <div className="rounded-lg border border-slate-200 p-4 dark:border-slate-800">
      <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <Stat
          label={c.raw}
          value={num(formatTb(cap.rawTb))}
          sub={
            cap.uniform
              ? c.rawUniform(cap.osdCount, num(formatTb(cap.osdSizeTb)))
              : c.rawMixed(cap.osdCount, cap.nodes)
          }
        />
        <Stat
          label={c.usable}
          value={num(formatTb(cap.usableTb))}
          sub={c.usableSub(cap.size, num(formatTib(cap.usableTb)))}
        />
        <Stat
          label={c.planAtMost}
          value={num(formatTb(cap.recommendedTb))}
          sub={c.planAtMostSub(pct(cap.safeRatio), num(formatTib(cap.recommendedTb)))}
        />
        <div className="flex flex-col">
          <dt className="text-xs text-slate-600 dark:text-slate-400">{c.plannedData}</dt>
          <dd className={`font-mono text-lg font-semibold tabular-nums ${plannedTone}`}>
            {planned === null ? '—' : num(formatTb(planned))}
          </dd>
          <dd className="text-xs text-slate-600 dark:text-slate-400">
            {cap.plannedFill === null ? c.notSpecified : c.ofUsable(pct(cap.plannedFill))}
          </dd>
        </div>
      </dl>

      {/* Fill bar: 0 … usable capacity. The numbers above carry the same information. */}
      <div className="mt-4" aria-hidden>
        <div className="relative h-3 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
          <div
            className="absolute inset-y-0 left-0 bg-emerald-500/70"
            style={{ width: pct(cap.safeRatio).replace(' ', '') }}
          />
          <div
            className="absolute inset-y-0 bg-amber-400/70"
            style={{
              left: pct(cap.safeRatio).replace(' ', ''),
              width: `${Math.round((CEPH_NEARFULL - cap.safeRatio) * 100)}%`,
            }}
          />
          <div
            className="absolute inset-y-0 right-0 bg-red-500/70"
            style={{ width: `${Math.round((1 - CEPH_NEARFULL) * 100)}%` }}
          />
          {plannedPos !== null && (
            <div
              className="absolute inset-y-0 w-0.5 bg-slate-900 dark:bg-white"
              style={{ left: `calc(${(plannedPos * 100).toFixed(1)}% - 1px)` }}
            />
          )}
        </div>
        <div className="mt-1 flex justify-between font-mono text-[10px] text-slate-600 dark:text-slate-400">
          <span>0</span>
          <span>{c.barScale(pct(cap.safeRatio), pct(CEPH_NEARFULL), pct(CEPH_FULL))}</span>
          <span>{num(formatTb(cap.usableTb))}</span>
        </div>
      </div>

      <p className="mt-3 text-xs text-slate-600 dark:text-slate-400">
        {limitExplanation(cap, locale)}{' '}
        {!cap.selfHealing && cap.nodes >= cap.size && c.noSelfHealing(cap.nodes, cap.size)}
        {cap.strandedTb > 0.01 && ` ${c.stranded(num(formatTb(cap.strandedTb)))}`}
      </p>
    </div>
  );
}

function PerNodeDisks({ cap }: { cap: CephCapacity }) {
  const locale = useLocale();
  const setCephNode = useProject((s) => s.setCephNode);
  const custom = cap.hosts.filter((h) => h.custom).length;
  const t = useT();
  const c = t.storage.ceph;
  const num = t.common.num;
  return (
    <details
      data-field="storage.ceph.nodes"
      open={custom > 0 || undefined}
      className="group rounded-lg border border-slate-200 dark:border-slate-800"
    >
      <summary className="flex cursor-pointer list-none items-center gap-2 px-3 py-2.5 text-sm font-medium">
        <ChevronRight className="h-4 w-4 transition-transform group-open:rotate-90" aria-hidden />
        {c.perNodeTitle}
        <span className="ml-auto text-xs font-normal text-slate-600 dark:text-slate-400">
          {custom ? c.customisedCount(custom, cap.nodes) : c.allDefault}
        </span>
      </summary>
      <div className="overflow-x-auto border-t border-slate-200 px-3 py-2 dark:border-slate-800">
        <table className="w-full min-w-[36rem] text-sm">
          <thead>
            <tr className="text-left text-xs text-slate-600 dark:text-slate-400">
              <th scope="col" className="py-1.5 pr-3 font-medium">
                {c.colNode}
              </th>
              <th scope="col" className="py-1.5 pr-3 font-medium">
                {c.colOsds}
              </th>
              <th scope="col" className="py-1.5 pr-3 font-medium">
                {c.colSize}
              </th>
              <th scope="col" className="py-1.5 pr-3 font-medium">
                {c.colType}
              </th>
              <th scope="col" className="py-1.5 pr-3 text-right font-medium">
                {c.colRaw}
              </th>
              <th scope="col" className="py-1.5 font-medium">
                <span className="sr-only">{c.colActions}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {cap.hosts.map((h) => {
              const set = (patch: Partial<OsdLayout>) =>
                setCephNode(h.node, {
                  osdsPerNode: h.osdsPerNode,
                  osdSizeTb: h.osdSizeTb,
                  media: h.media,
                  ...patch,
                });
              return (
                <tr
                  key={h.node}
                  className="border-t border-slate-100 align-middle dark:border-slate-800/60"
                >
                  <td className="py-1.5 pr-3 font-mono" translate="no">
                    {h.hostname}
                  </td>
                  {h.custom ? (
                    <>
                      <td className="py-1.5 pr-3">
                        <NumberStepper
                          value={h.osdsPerNode}
                          min={1}
                          max={MAX_OSDS_PER_NODE}
                          onChange={(osdsPerNode) => set({ osdsPerNode })}
                          ariaLabel={c.osdsOn(h.hostname)}
                        />
                      </td>
                      <td className="py-1.5 pr-3">
                        <ValidatedInput
                          value={h.osdSizeTb}
                          parse={parseOsdSize}
                          onCommit={(osdSizeTb) => set({ osdSizeTb })}
                          ariaLabel={c.sizeOn(h.hostname)}
                          className="w-24"
                          mono
                        />
                      </td>
                      <td className="py-1.5 pr-3">
                        <select
                          aria-label={c.typeOn(h.hostname)}
                          value={h.media}
                          onChange={(e) => set({ media: e.target.value as CephMedia })}
                          className="rounded-md border border-slate-300 bg-white px-2 py-1.5 text-sm focus:border-accent-500 focus:ring-1 focus:ring-accent-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950"
                        >
                          {CEPH_MEDIA.map((m) => (
                            <option key={m} value={m}>
                              {t.common.labels.cephMedia[m]}
                            </option>
                          ))}
                        </select>
                      </td>
                    </>
                  ) : (
                    <td colSpan={3} className="py-1.5 pr-3 text-slate-600 dark:text-slate-400">
                      {c.defaultLayout(num(describeLayout(h, locale)))}
                    </td>
                  )}
                  <td className="py-1.5 pr-3 text-right font-mono tabular-nums">
                    {num(formatTb(h.rawTb))}
                  </td>
                  <td className="py-1.5 text-right">
                    <Button
                      variant="ghost"
                      onClick={() => (h.custom ? setCephNode(h.node, null) : set({}))}
                      aria-label={
                        h.custom ? c.useDefaultFor(h.hostname) : c.customiseFor(h.hostname)
                      }
                    >
                      {h.custom ? c.useDefault : c.customise}
                    </Button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </details>
  );
}
