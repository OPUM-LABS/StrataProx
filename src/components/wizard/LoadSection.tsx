// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { ArrowRight } from 'lucide-react';
import {
  computeSizing,
  formatGb,
  RAM_TIGHT,
  VCPU_HIGH,
  VCPU_NOTE,
} from '../../engine/computeSizing.ts';
import { useT } from '../../i18n/index.ts';
import { toHash, useRoute } from '../../lib/hashNav.ts';
import { integerParser } from '../../lib/parsers.ts';
import { derive } from '../../model/derive.ts';
import { useProject } from '../../store/projectStore.ts';
import { useGuestLoad } from '../guests/useGuestLoad.ts';
import { Button } from '../ui/Button.tsx';
import { Field } from '../ui/Field.tsx';
import { FormSection } from '../ui/FormSection.tsx';
import { Outcomes } from '../ui/Outcomes.tsx';
import { Segmented } from '../ui/Segmented.tsx';
import { PanelRow } from '../ui/SubPanel.tsx';
import { Toggle } from '../ui/Toggle.tsx';
import { ValidatedInput } from '../ui/ValidatedInput.tsx';
import { useOutcomes } from './useOutcomes.ts';
import { VmIds } from './VmIds.tsx';
import { HaGuests } from './HaGuests.tsx';

const parseRam = integerParser(0, 10_000_000, { emptyAs: 0 });
const parseVcpu = integerParser(0, 1_000_000, { emptyAs: 0 });
const optional = (n: number) => (n === 0 ? '' : String(n));

/** What the VMs and containers need, and whether it still fits when a server fails. */
export function LoadSection() {
  const config = useProject((s) => s.config);
  const update = useProject((s) => s.updateCluster);
  const updateCompute = useProject((s) => s.updateCompute);
  const updateFeatures = useProject((s) => s.updateFeatures);
  const updateMigration = useProject((s) => s.updateMigration);
  const t = useT();
  const l = t.wizard.load;
  const c = t.wizard.compute;
  const b = t.wizard.backup;
  const { outcomes } = useOutcomes();
  const { compute, haRequired } = config.cluster;
  const cluster = derive(config).isCluster;
  const { guestRoom } = computeSizing(config);
  const known = guestRoom.ramGb !== null || guestRoom.vcpus !== null;
  const { source } = config.migration;
  return (
    <FormSection id="load" title={t.wizard.guide.titles.load} terms={['guest', 'ha']}>
      <div className="divide-y divide-slate-200 rounded-sm border border-slate-300 bg-white dark:divide-slate-800 dark:border-slate-700 dark:bg-slate-900">
        <div className="flex flex-col gap-4 px-4 py-3.5">
          <Bars />
          {(known || outcomes.load.length > 0) && (
            // Without a load it says how much there is room for.
            <Outcomes items={outcomes.load.length > 0 ? outcomes.load : outcomes.guestRoom} />
          )}
        </div>
        <PanelRow>
          <Segmented
            field="cluster.compute.loadFrom"
            label={c.loadFrom}
            hint={c.guestSumNote}
            value={compute.loadFrom ?? 'own'}
            onChange={(loadFrom) => updateCompute({ loadFrom })}
            options={[
              { value: 'guests', label: c.fromGuests },
              { value: 'own', label: c.fromOwn },
            ]}
          />
          {compute.loadFrom === 'guests' && <GuestSum />}
        </PanelRow>
        {compute.loadFrom !== 'guests' && (
          <PanelRow cols={1}>
            <ByCount now={vmsOf(compute)} />
          </PanelRow>
        )}
        {compute.loadFrom !== 'guests' && (
          <PanelRow>
            <Field field="cluster.compute.plannedRamGb" label={c.guestRam} hint={c.guestRamHint}>
              {(id, hint) => (
                <ValidatedInput
                  id={id}
                  describedBy={hint}
                  value={compute.plannedRamGb}
                  parse={parseRam}
                  format={optional}
                  onCommit={(plannedRamGb) => updateCompute({ plannedRamGb })}
                  className="max-w-40"
                  mono
                />
              )}
            </Field>
            <Field field="cluster.compute.plannedVcpu" label={c.vcpu} hint={c.vcpuHint}>
              {(id, hint) => (
                <ValidatedInput
                  id={id}
                  describedBy={hint}
                  value={compute.plannedVcpu}
                  parse={parseVcpu}
                  format={optional}
                  onCommit={(plannedVcpu) => updateCompute({ plannedVcpu })}
                  className="max-w-40"
                  mono
                />
              )}
            </Field>
          </PanelRow>
        )}
        <PanelRow cols={1}>
          <Toggle
            field="cluster.haRequired"
            label={l.ha}
            description={l.haHint}
            checked={haRequired}
            onChange={(yes) => update({ haRequired: yes })}
          />
          {cluster && haRequired && <HaGuests />}
          {(cluster || haRequired) && <Outcomes items={outcomes.ha} />}
        </PanelRow>
        <PanelRow cols={1}>
          <Toggle
            field="backup.features.nestedVirt"
            label={b.nestedLabel}
            description={b.nestedDescription}
            checked={config.backup.features.nestedVirt}
            onChange={(nestedVirt) => updateFeatures({ nestedVirt })}
          />
        </PanelRow>
        <PanelRow>
          <Segmented
            field="migration.source"
            label={l.from}
            hint={(['vmware', 'hyperv'] as const)
              .map((v) => `${b.migration.sources[v].label}: ${b.migration.sources[v].description}`)
              .join(' ')}
            value={source}
            onChange={(next) => updateMigration({ source: next })}
            options={(['none', 'vmware', 'hyperv'] as const).map((v) => ({
              value: v,
              label: l.sources[v],
            }))}
          />
          {source !== 'none' && (
            <a
              href={toHash({ view: 'moves' })}
              className="inline-flex w-fit items-center gap-1 text-sm font-medium text-accent-700 underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-accent-500 @lg:mt-7 dark:text-accent-400"
            >
              {t.moves.toPage}
              <ArrowRight className="h-3.5 w-3.5" aria-hidden />
            </a>
          )}
        </PanelRow>
        <PanelRow cols={1}>
          <VmIds />
        </PanelRow>
      </div>
    </FormSection>
  );
}

/** A usual VM in an office, for whoever only knows how many there will be. */
const USUAL_VM = { ramGb: 8, vcpus: 2 };
const parseCount = integerParser(0, 5000, { emptyAs: 0 });

/** How many usual VMs the two sums stand for; null = somebody has entered sums of their own. */
const vmsOf = ({ plannedRamGb, plannedVcpu }: { plannedRamGb: number; plannedVcpu: number }) => {
  const n = plannedRamGb / USUAL_VM.ramGb;
  return Number.isInteger(n) && plannedVcpu === n * USUAL_VM.vcpus ? n : null;
};

/** Nobody has the sums yet, but everybody knows how many VMs there are. */
function ByCount({ now }: { now: number | null }) {
  const updateMigration = useProject((s) => s.updateMigration);
  const vms = useProject((s) => s.config.migration.vms);
  const c = useT().wizard.compute;
  const updateCompute = useProject((s) => s.updateCompute);
  return (
    <Field
      label={c.count}
      hint={now === null ? c.countOwn : c.countHint(USUAL_VM.ramGb, USUAL_VM.vcpus)}
    >
      {(id, hint) => (
        <ValidatedInput
          id={id}
          describedBy={hint}
          value={now ?? vms}
          parse={parseCount}
          format={optional}
          onCommit={(n) => {
            // Sums somebody has entered stay.
            if (now === null) return updateMigration({ vms: n });
            updateCompute({
              plannedRamGb: n * USUAL_VM.ramGb,
              plannedVcpu: n * USUAL_VM.vcpus,
            });
            // Those that move here are the same ones, as long as nobody has said otherwise.
            if (vms === 0 || vms === now) updateMigration({ vms: n });
          }}
          className="max-w-40"
          mono
        />
      )}
    </Field>
  );
}

/** RAM and vCPUs of all guests against the servers, with a line for one server less. */
function Bars() {
  const config = useProject((s) => s.config);
  const t = useT();
  const l = t.wizard.load;
  const s = computeSizing(config);
  const { plannedRamGb, plannedVcpu } = config.cluster.compute;
  const gb = (n: number) => t.common.num(formatGb(n));
  const ramOpen = s.guestRoom.ramGb === null;
  if (ramOpen && s.cores === null)
    return <p className="text-sm text-slate-600 dark:text-slate-400">{l.noHardware}</p>;
  /** HA needs the room of one server; without it, all of it can be used. */
  const limit = (all: number, less: number | null) => (s.ha && less !== null ? less : all);
  const cores = s.cores ?? 0;
  const lessCores = s.coresAfterFailure;
  return (
    <>
      {!ramOpen && (
        <Bar
          name="RAM"
          used={plannedRamGb}
          all={s.guestRamGb}
          less={s.guestRamAfterFailureGb}
          ha={s.ha}
          warn={plannedRamGb > limit(s.guestRamGb, s.guestRamAfterFailureGb) * RAM_TIGHT}
          full={plannedRamGb > limit(s.guestRamGb, s.guestRamAfterFailureGb)}
          text={
            plannedRamGb > 0 ? l.of(gb(plannedRamGb), gb(s.guestRamGb)) : l.room(gb(s.guestRamGb))
          }
          lessText={s.guestRamAfterFailureGb === null ? '' : l.less(gb(s.guestRamAfterFailureGb))}
        />
      )}
      {cores > 0 && (
        <Bar
          name="vCPU"
          used={plannedVcpu}
          all={cores * VCPU_NOTE}
          less={lessCores === null ? null : lessCores * VCPU_NOTE}
          ha={s.ha}
          // Cores can be shared: more than the usual share gets slow, but still runs.
          warn={plannedVcpu > limit(cores, lessCores) * VCPU_NOTE}
          full={plannedVcpu > limit(cores, lessCores) * VCPU_HIGH}
          text={
            plannedVcpu > 0
              ? l.of(String(plannedVcpu), String(cores * VCPU_NOTE))
              : l.room(String(cores * VCPU_NOTE))
          }
          lessText={
            lessCores === null
              ? l.perCore(VCPU_NOTE)
              : `${l.less(String(lessCores * VCPU_NOTE))} · ${l.perCore(VCPU_NOTE)}`
          }
        />
      )}
    </>
  );
}

function Bar({
  name,
  used,
  all,
  less,
  ha,
  warn,
  full,
  text,
  lessText,
}: {
  name: string;
  used: number;
  all: number;
  /** What is left of it with one server down; null = there is only one. */
  less: number | null;
  ha: boolean;
  warn: boolean;
  full: boolean;
  text: string;
  lessText: string;
}) {
  const width = (n: number) => `${all > 0 ? Math.min(100, (n / all) * 100).toFixed(1) : 100}%`;
  return (
    <div className="flex flex-col gap-1.5">
      <p className="flex flex-wrap items-baseline justify-between gap-x-4 text-[13px]">
        <span className="font-medium">
          {name}: {text}
        </span>
        <span className="text-slate-600 dark:text-slate-400">{lessText}</span>
      </p>
      {/* The numbers above say the same. */}
      <div
        aria-hidden
        className="relative h-4 overflow-hidden rounded-xs bg-slate-200 dark:bg-slate-700"
      >
        <div
          className={`absolute inset-y-0 left-0 ${full ? 'bg-red-600' : warn ? 'bg-amber-500' : 'bg-emerald-600'}`}
          style={{ width: width(used) }}
        />
        {less !== null && (
          <div
            className={`absolute inset-y-0 right-0 border-l-2 ${
              ha
                ? 'border-slate-900 bg-slate-500/40 dark:border-white'
                : 'border-dashed border-slate-500'
            }`}
            style={{ left: width(less) }}
          />
        )}
      </div>
    </div>
  );
}

/** The load as the sum of the VMs and containers; it is changed on their page. */
function GuestSum() {
  const t = useT();
  const c = t.wizard.compute;
  const { load } = useGuestLoad();
  const [, navigate] = useRoute();
  return (
    <div
      data-field="cluster.compute.plannedRamGb"
      className="flex flex-wrap items-center gap-x-4 gap-y-2 @lg:mt-7"
    >
      <span className="text-sm font-medium" data-field="cluster.compute.plannedVcpu">
        {load.count === 0
          ? c.noGuests
          : c.guestSum(load.count, load.cores, t.common.num(formatGb(load.memoryGb)))}
      </span>
      <Button onClick={() => navigate({ view: 'guests' })}>{t.guests.title}</Button>
    </div>
  );
}
