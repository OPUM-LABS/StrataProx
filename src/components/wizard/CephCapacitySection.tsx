import { GuestData } from './GuestData.tsx';
import { CapacityCard } from './CapacityCard.tsx';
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
import { SsdQuestion } from './SsdQuestion.tsx';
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
    <FormSection id="ceph-capacity" title={c.title} description={c.description} terms={['osd']}>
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

      <SsdQuestion field="storage.dataSsd" place="ceph" />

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
      <GuestData value={ceph.plannedDataTb} onTake={(plannedDataTb) => update({ plannedDataTb })} />

      <div>
        <InventoryButton />
      </div>

      {cap.nodes > 1 && <PerNodeDisks cap={cap} />}

      <Space cap={cap} />
    </FormSection>
  );
}

function Space({ cap }: { cap: CephCapacity }) {
  const locale = useLocale();
  const planned = cap.plannedTb;
  const t = useT();
  const c = t.storage.ceph;
  const num = t.common.num;

  return (
    <CapacityCard
      stats={[
        {
          label: c.raw,
          value: num(formatTb(cap.rawTb)),
          sub: cap.uniform
            ? c.rawUniform(cap.osdCount, num(formatTb(cap.osdSizeTb)))
            : c.rawMixed(cap.osdCount, cap.nodes),
        },
        {
          label: c.usable,
          value: num(formatTb(cap.usableTb)),
          sub: c.usableSub(cap.size, num(formatTib(cap.usableTb))),
        },
        {
          label: c.planAtMost,
          value: num(formatTb(cap.recommendedTb)),
          sub: c.planAtMostSub(pct(cap.safeRatio), num(formatTib(cap.recommendedTb))),
        },
      ]}
      planned={{
        label: c.plannedData,
        value: planned === null ? '—' : num(formatTb(planned)),
        sub: cap.plannedFill === null ? c.notSpecified : c.ofUsable(pct(cap.plannedFill)),
      }}
      plannedTone={
        cap.plannedFill === null
          ? 'none'
          : cap.plannedFill >= CEPH_NEARFULL
            ? 'full'
            : planned !== null && planned > cap.recommendedTb
              ? 'over'
              : 'ok'
      }
      plannedFill={cap.plannedFill}
      safe={cap.safeRatio}
      nearfull={CEPH_NEARFULL}
      scale={c.barScale(pct(cap.safeRatio), pct(CEPH_NEARFULL), pct(CEPH_FULL))}
      usable={num(formatTb(cap.usableTb))}
    >
      {limitExplanation(cap, locale)}{' '}
      {!cap.selfHealing && cap.nodes >= cap.size && c.noSelfHealing(cap.nodes, cap.size)}
      {cap.strandedTb > 0.01 && ` ${c.stranded(num(formatTb(cap.strandedTb)))}`}
    </CapacityCard>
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
      className="group bg-white dark:bg-slate-900 rounded-lg border border-slate-200 dark:border-slate-800"
    >
      <summary className="flex cursor-pointer list-none items-center gap-2 px-3 py-2.5 text-sm font-medium">
        <ChevronRight className="h-4 w-4 transition-transform group-open:rotate-90" aria-hidden />
        {c.perNodeTitle}
        <span className="ml-auto text-xs font-normal text-slate-600 dark:text-slate-400">
          {custom ? c.customisedCount(custom, cap.nodes) : c.allDefault}
        </span>
      </summary>
      <div className="relative overflow-x-auto border-t border-slate-200 px-3 py-2 dark:border-slate-800">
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
                        <Segmented
                          label={c.typeOn(h.hostname)}
                          hideLabel
                          size="sm"
                          value={h.media}
                          options={CEPH_MEDIA.map((m) => ({
                            value: m,
                            label: t.common.labels.cephMedia[m],
                          }))}
                          onChange={(media: CephMedia) => set({ media })}
                        />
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
