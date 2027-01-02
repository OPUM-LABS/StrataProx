// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useNetworkPlan } from '../../engine/useNetworkPlan.ts';
import { NIC_SPEED_LABEL } from '../../model/derive.ts';
import { ArrowDown, ArrowRight, Plus, X } from 'lucide-react';
import { useState } from 'react';
import { z } from 'zod';
import { retentionSpan } from '../../engine/backupSize.ts';
import {
  serverCablings,
  portsByServer,
  backupHosts,
  backupSwitch,
} from '../../engine/switchFailure.ts';
import { useDateLocale, useT } from '../../i18n/index.ts';
import { decimalParser, zodParser } from '../../lib/parsers.ts';
import { goToField } from '../../lib/focusField.ts';
import {
  canAddNas,
  productBlocked,
  withBackupNas,
  withoutProduct,
  withoutStorageTarget,
  withProduct,
  withStorageTarget,
} from '../../model/backupEdit.ts';
import {
  backupStorages,
  hasBackup,
  pbsJobs,
  pbsStorageId,
  storageTargets,
  productAway,
  usesOther,
  usesPbs,
  usesVeeam,
} from '../../model/backupTargets.ts';
import type { PlanStorage } from '../../model/extraStorage.ts';
import { pbsStore } from '../../model/derive.ts';
import { hostName } from '../../model/naming.ts';
import { BackupSchema, PbsNamespaceSchema } from '../../model/schema.ts';
import { useAccess } from '../../store/access.ts';
import { useLibraryIndex } from '../../store/projectLibrary.ts';
import { useOtherClusters } from '../customers/useFitClusters.ts';
import { withSize } from '../../model/storageEdit.ts';
import { pickedIndex } from '../../model/switches.ts';
import { useProject } from '../../store/projectStore.ts';
import { Button } from '../ui/Button.tsx';
import { Field } from '../ui/Field.tsx';
import { FormSection } from '../ui/FormSection.tsx';
import { InactiveNote } from '../ui/InactiveNote.tsx';
import { More } from '../ui/Info.tsx';
import { OutcomeTags } from '../ui/Outcomes.tsx';
import { Segmented } from '../ui/Segmented.tsx';
import { PanelRow } from '../ui/SubPanel.tsx';
import { Toggle } from '../ui/Toggle.tsx';
import { ValidatedInput } from '../ui/ValidatedInput.tsx';
import { BackupSpace } from './BackupSpace.tsx';
import { DeviceAddress } from './DeviceAddress.tsx';
import { TargetCard } from './TargetCard.tsx';
import { UplinkSwitches } from './UplinkSwitches.tsx';
import { useBackupNeeds } from './useBackupNeeds.ts';
import { useOutcomes } from './useOutcomes.ts';

const parseProduct = zodParser(BackupSchema.shape.product.unwrap());
const parseSpace = zodParser(z.union([PbsNamespaceSchema, z.literal('')]));
const parseTb = decimalParser(0, 100_000, { unit: 'TB', emptyAs: 0 });
const optional = (n: number) => (n === 0 ? '' : String(n));
const muted = 'text-[13px] text-slate-600 dark:text-slate-400';

/** Every place the backups go to, as cards; the copy elsewhere stands below what it is made of. */
export function BackupTargets() {
  const config = useProject((s) => s.config);
  const t = useT();
  const b = t.backups;
  const pbs = usesPbs(config);
  const { outcomes } = useOutcomes();
  const any = hasBackup(config);
  return (
    <FormSection id="backup" title={t.wizard.guide.titles.backup} terms={['pbs', 'offsite']}>
      <div data-field="backup.solution" className="flex flex-col gap-4">
        {any ? (
          <OutcomeTags items={outcomes.backup} />
        ) : (
          <div className="rounded-sm border border-red-600 bg-white px-4 py-3 text-sm dark:border-red-500 dark:bg-slate-900">
            <p className="font-medium">{b.none}</p>
            <p className="mt-0.5">{b.noneText}</p>
          </div>
        )}
        {pbs && <Pbs />}
        {pbs && <Offsite />}
        {storageTargets(config).map((p) => (
          <DirectTarget key={p.id} p={p} />
        ))}
        {usesVeeam(config) && <Veeam />}
        {usesOther(config) && <Other />}
        {any && !pbs && <Offsite />}
        <AddTarget first={!any} />
      </div>
    </FormSection>
  );
}

function Pbs() {
  const config = useProject((s) => s.config);
  const update = useProject((s) => s.updateBackup);
  const change = useProject((s) => s.changeBackup);
  const t = useT();
  const b = t.backups;
  const dates = useDateLocale();
  const { backup } = config;
  const { size, now, tb } = useBackupNeeds();
  const span = retentionSpan(backup.retention);
  const id = pbsStorageId(config);
  const jobs = pbsJobs(config).length;
  return (
    <TargetCard
      name={id}
      what={b.kinds.pbs}
      onRemove={() => change((c) => withoutProduct(c, 'pbs'))}
      top={
        <>
          <BackupSpace
            needTb={size?.usualTb ?? null}
            hasTb={now?.totalTb ?? backup.pbsDiskTb}
            endless={span.points === 0}
            tb={tb}
            now={
              now && {
                ...now,
                text: b.need.now(
                  tb(now.usedTb),
                  tb(now.totalTb),
                  Math.round((now.usedTb / now.totalTb) * 100),
                  new Date(now.at).toLocaleDateString(dates, { dateStyle: 'medium' }),
                ),
              }
            }
            why={
              size && (
                <>
                  {b.need.most(tb(size.diskTb))}{' '}
                  {t.wizard.backup.estimateDetail(
                    tb(size.storedTb),
                    tb(size.dataTb),
                    t.common.num(String(size.changeRatePct)),
                    span.points,
                  )}
                </>
              )
            }
          />
          {jobs === 0 && (
            <p className="mt-1.5 text-[13px] font-medium text-amber-800 dark:text-amber-300">
              {b.noJob}
            </p>
          )}
        </>
      }
    >
      <PanelRow>
        <div className="@lg:col-span-2">
          <Segmented
            field="backup.pbsPlacement"
            label={b.place}
            hint={b.placeHint}
            value={backup.pbsPlacement}
            onChange={(pbsPlacement) => update({ pbsPlacement })}
            variant="cards"
            columns={3}
            options={(['dedicated', 'vm', 'remote'] as const).map((value) => ({
              value,
              label: b.places[value],
              picture: `backup-${value}` as const,
            }))}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <DeviceAddress kind="pbs" field="backup.pbsAddress" />
          <BackupWay />
        </div>
        <Field label={b.size} hint={b.sizeHint} field="backup.pbsDiskTb">
          {(input, hint) => (
            <ValidatedInput
              id={input}
              describedBy={hint}
              value={backup.pbsDiskTb}
              parse={parseTb}
              format={optional}
              onCommit={(pbsDiskTb) => update({ pbsDiskTb })}
              className="max-w-40"
              mono
            />
          )}
        </Field>
        {backup.pbsPlacement === 'dedicated' && <Uplink />}
        <Namespace />
      </PanelRow>
      <PanelRow cols={1}>
        <Toggle
          field="backup.encrypt"
          label={b.encrypt}
          description={b.encryptHint}
          checked={backup.encrypt}
          onChange={(encrypt) => update({ encrypt })}
        />
      </PanelRow>
    </TargetCard>
  );
}

/** The part of the datastore for this cluster; proposed once another one uses the same. */
function Namespace() {
  const config = useProject((s) => s.config);
  const change = useProject((s) => s.changeBackup);
  const b = useT().backups.namespace;
  const { activeId } = useLibraryIndex();
  const { projects } = useAccess();
  const { others, link } = useOtherClusters(projects[activeId]?.customer ?? '', activeId);
  const { pbsNamespace: space, pbsAddress } = config.backup;
  // Not connected, the same address is another server.
  const there = others.filter(
    ({ config: c }) =>
      link !== 'none' &&
      usesPbs(c) &&
      pbsAddress !== '' &&
      c.backup.pbsAddress === pbsAddress &&
      pbsStore(c) === pbsStore(config),
  );
  const set = (next: string) =>
    change((c) => {
      const backup = { ...c.backup };
      delete backup.pbsNamespace;
      return { ...c, backup: next ? { ...backup, pbsNamespace: next } : backup };
    });
  const taken = there.filter((c) => (c.config.backup.pbsNamespace ?? '') === (space ?? ''));
  const own = PbsNamespaceSchema.safeParse(
    (config.cluster.deployment === 'cluster' ? config.cluster.clusterName : hostName(config, 1)) ||
      'cluster',
  );
  const free =
    own.success && !there.some((c) => c.config.backup.pbsNamespace === own.data) ? own.data : null;
  return (
    <div className="flex flex-col gap-2">
      <Field label={b.label} hint={b.hint} field="backup.pbsNamespace">
        {(id, hint) => (
          <ValidatedInput
            id={id}
            describedBy={hint}
            value={space ?? ''}
            parse={parseSpace}
            onCommit={set}
            placeholder={b.none}
            className="max-w-60"
            mono
          />
        )}
      </Field>
      {taken.length > 0 && (
        <div className="flex flex-col items-start gap-2">
          <p className="text-[13px] font-medium text-amber-800 dark:text-amber-300">
            {b.shared(taken.map((c) => c.name).join(', '))}
          </p>
          {free && free !== space && <Button onClick={() => set(free)}>{b.take(free)}</Button>}
        </div>
      )}
    </div>
  );
}

/** The switches of the backup server and of Veeam: they hang on the same ones. */
function Uplink() {
  const config = useProject((s) => s.config);
  const update = useProject((s) => s.updateBackup);
  const b = useT().backups;
  if (!config.network.switch.redundantSwitches || backupHosts(config).length === 0) return null;
  return (
    <UplinkSwitches
      field="backup.dualUplink"
      label={b.switches}
      hint={b.switchesHint}
      dual={config.backup.dualUplink}
      current={backupSwitch(config)}
      pairStart={pickedIndex(config, config.backup.uplink)}
      onChange={({ dual, pick }) => update({ dualUplink: dual, uplink: pick })}
    />
  );
}

/** A storage of the design that Proxmox VE writes backups to by itself. */
function DirectTarget({ p }: { p: PlanStorage }) {
  const change = useProject((s) => s.changeBackup);
  const config = useProject((s) => s.config);
  const b = useT().backups;
  const needs = useBackupNeeds();
  const { need, hasTb } = needs.storage(p.id);
  const nas = p.kind === 'shared-file';
  const endless = (config.backup.jobs ?? []).some(
    (j) => j.storage === p.id && j.retention && retentionSpan(j.retention).points === 0,
  );
  return (
    <TargetCard
      field={`backup.direct.${p.id}`}
      name={p.id}
      what={nas ? b.kinds.nas : p.kind === 'local-dir' ? b.kinds.dir : b.kinds.storage}
      onRemove={() => change((c) => withoutStorageTarget(c, p.id))}
      top={
        <BackupSpace
          needTb={need?.usualTb ?? null}
          hasTb={hasTb}
          endless={endless}
          tb={needs.tb}
          why={need && `${b.need.full(need.points)} ${b.need.most(needs.tb(need.mostTb))}`}
        />
      }
    >
      <PanelRow>
        {nas && (
          <Field label={b.size} hint={b.sizeHint}>
            {(id, hint) => (
              <ValidatedInput
                id={id}
                describedBy={hint}
                value={
                  p.index === undefined
                    ? config.storage.sharedCapacityTb
                    : (config.storage.extra[p.index]?.sizeTb ?? 0)
                }
                parse={parseTb}
                format={optional}
                onCommit={(tb) => change((c) => withSize(c, p, tb))}
                className="max-w-40"
                mono
              />
            )}
          </Field>
        )}
        <button
          type="button"
          onClick={() => goToField('storage', p.index === undefined ? 'storage.primary' : `storage.extra.${p.index}`)} // prettier-ignore
          className="inline-flex w-fit cursor-pointer items-center gap-1 self-end pb-1.5 text-[13px] font-medium text-accent-700 underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-accent-500 dark:text-accent-400"
        >
          {b.toStorage}
          <ArrowRight className="h-3.5 w-3.5" aria-hidden />
        </button>
      </PanelRow>
    </TargetCard>
  );
}

function Veeam() {
  const change = useProject((s) => s.changeBackup);
  const config = useProject((s) => s.config);
  const b = useT().backups;
  const own = !usesPbs(config) || config.backup.pbsPlacement !== 'dedicated';
  return (
    <TargetCard
      name={b.kinds.veeam}
      onRemove={() => change((c) => withoutProduct(c, 'veeam'))}
      top={<p className={muted}>{b.veeamNote}</p>}
    >
      {own && config.network.switch.redundantSwitches && (
        <PanelRow cols={1}>
          <Uplink />
        </PanelRow>
      )}
    </TargetCard>
  );
}

function Other() {
  const change = useProject((s) => s.changeBackup);
  const update = useProject((s) => s.updateBackup);
  const product = useProject((s) => s.config.backup.product ?? '');
  const away = useProject((s) => s.config.backup.productAway === true);
  const t = useT();
  const b = t.backups;
  const w = t.wizard.backup;
  return (
    <TargetCard
      name={product || b.kinds.other}
      {...(product ? { what: b.kinds.other } : {})}
      onRemove={() => change((c) => withoutProduct(c, 'other'))}
      top={<p className={muted}>{b.otherNote}</p>}
    >
      <PanelRow cols={1}>
        <Field label={w.product} field="backup.product" hint={w.productHint}>
          {(id, hint) => (
            <ValidatedInput
              id={id}
              describedBy={hint}
              value={product}
              parse={parseProduct}
              placeholder={w.productExample}
              onCommit={(next) => update({ product: next })}
              className="max-w-xs"
            />
          )}
        </Field>
        <Toggle
          field="backup.productAway"
          label={w.productAway}
          description={w.productAwayHint}
          checked={away}
          onChange={(on) => update({ productAway: on || undefined })}
        />
      </PanelRow>
    </TargetCard>
  );
}

/** Over which ports the backups go, where these are slow: with much data the night gets too short. */
function BackupWay() {
  const config = useProject((s) => s.config);
  const plan = useNetworkPlan();
  const t = useT();
  if (config.backup.pbsPlacement === 'remote') return null;
  const at = (['backup', 'management'] as const).flatMap((role) => plan.assignments.filter((a) => a.role === role))[0]; // prettier-ignore
  const link = plan.links.find((l) => l.name === at?.link);
  if (!link || link.gbps >= 10) return null;
  const speed = t.common.num(NIC_SPEED_LABEL[link.members[0]!.speed]);
  // On a server with ports of its own it is another one.
  const ways = portsByServer(
    serverCablings(config, plan).map((s) => ({ hostname: s.hostname, link: s.plan.assignments.find((a) => a.role === at!.role)?.link })), // prettier-ignore
    link.name,
  );
  return <p className={muted}>{t.backups.way(ways, speed)}</p>;
}

/** The copy elsewhere, or the way to one. */
function Offsite() {
  const config = useProject((s) => s.config);
  const update = useProject((s) => s.updateBackup);
  const updateRooms = useProject((s) => s.updateRooms);
  const b = useT().backups;
  const { size, tb } = useBackupNeeds();
  const { backup } = config;
  const pbs = usesPbs(config);
  if (!backup.offsiteCopy) {
    // Another place already: a copy of it is a choice, nothing that is missing.
    const quiet = productAway(config) || (pbs && !usesVeeam(config) && backup.pbsPlacement === 'remote'); // prettier-ignore
    return (
      <div
        data-field="backup.offsiteCopy"
        className={`flex flex-wrap items-center gap-x-3 gap-y-2 rounded-sm border border-dashed px-4 py-3 ${quiet ? 'border-slate-400 dark:border-slate-600' : 'border-amber-600 dark:border-amber-500'}`}
      >
        <Button
          icon={<Plus className="h-4 w-4" aria-hidden />}
          onClick={() => update({ offsiteCopy: true })}
        >
          {b.offsiteAdd}
        </Button>
        <More>{b.offsiteWhy}</More>
      </div>
    );
  }
  const kind = pbs ? 'pbs' : usesVeeam(config) ? 'veeam' : usesOther(config) ? 'other' : 'storage';
  return (
    <div className="flex flex-col gap-2">
      <p className={`flex items-center gap-1.5 px-4 ${muted}`}>
        <ArrowDown className="h-4 w-4" aria-hidden />
        {pbs ? b.offsiteFrom : b.offsiteOf}
      </p>
      <TargetCard
        field="backup.offsiteCopy"
        name={b.offsite}
        what={b.offsiteKinds[kind]}
        // Its address goes with it: nobody would see it any more, and it would still count.
        onRemove={() => update({ offsiteCopy: false, offsiteAddress: '' })}
        top={
          pbs && (
            <BackupSpace
              needTb={size?.usualTb ?? null}
              hasTb={backup.offsiteDiskTb ?? 0}
              endless={retentionSpan(backup.retention).points === 0}
              tb={tb}
            />
          )
        }
      >
        <PanelRow>
          <Segmented
            field="rooms.offsite"
            label={b.offsiteWhere}
            hint={b.offsiteWhereHint}
            value={config.rooms.offsite}
            onChange={(offsite) => updateRooms({ offsite })}
            options={[
              { value: 'external', label: b.external },
              { value: 'building', label: b.building },
            ]}
          />
          {pbs && <DeviceAddress kind="offsite" field="backup.offsiteAddress" />}
          {pbs && (
            <Field label={b.size} hint={b.sizeHint} field="backup.offsiteDiskTb">
              {(id, hint) => (
                <ValidatedInput
                  id={id}
                  describedBy={hint}
                  value={backup.offsiteDiskTb ?? 0}
                  parse={parseTb}
                  format={optional}
                  onCommit={(offsiteDiskTb) => update({ offsiteDiskTb })}
                  className="max-w-40"
                  mono
                />
              )}
            </Field>
          )}
        </PanelRow>
      </TargetCard>
    </div>
  );
}

type Choice = 'pbs' | 'nas' | 'veeam' | 'other' | `storage:${string}`;

function AddTarget({ first }: { first: boolean }) {
  const config = useProject((s) => s.config);
  const change = useProject((s) => s.changeBackup);
  const b = useT().backups;
  const [asked, setAsked] = useState(false);
  const open = first || asked;
  const have = new Set(storageTargets(config).map((p) => p.id));
  const free = backupStorages(config).filter((p) => !have.has(p.id));
  const blocked = (['veeam', 'other'] as const).some(
    (x) => productBlocked(config, x) === 'oneProduct',
  );
  if (!open)
    return (
      <Button
        className="w-fit"
        icon={<Plus className="h-4 w-4" aria-hidden />}
        onClick={() => setAsked(true)}
      >
        {b.add}
      </Button>
    );
  const pick = (what: Choice) => {
    change((c) =>
      what === 'nas'
        ? withBackupNas(c)
        : what === 'pbs' || what === 'veeam' || what === 'other'
          ? withProduct(c, what)
          : withStorageTarget(c, what.slice('storage:'.length)),
    );
    setAsked(false);
  };
  const products = (['pbs', 'veeam', 'other'] as const).filter(
    (x) => productBlocked(config, x) !== 'there',
  );
  const option = (x: 'pbs' | 'veeam' | 'other') => ({
    value: x as Choice,
    label: b.kinds[x],
    description: b.about[x],
    disabled: productBlocked(config, x) !== null,
  });
  return (
    <div className="rounded-sm border border-slate-300 bg-white px-4 py-3.5 dark:border-slate-700 dark:bg-slate-900">
      <Segmented<Choice>
        label={b.addQuestion}
        variant="cards"
        columns={2}
        value={null}
        onChange={pick}
        options={[
          ...products.filter((x) => x === 'pbs').map(option),
          ...free.map((p) => ({
            value: `storage:${p.id}` as Choice,
            label: b.useStorage(p.id),
            description: b.about.storage(p.id),
          })),
          {
            value: 'nas',
            label: b.newNas,
            description: b.about.nas,
            disabled: !canAddNas(config),
          },
          ...products.filter((x) => x !== 'pbs').map(option),
        ]}
      />
      {blocked && (
        <div className="mt-2">
          <InactiveNote text={b.oneProduct} />
        </div>
      )}
      {!canAddNas(config) && (
        <div className="mt-2">
          <InactiveNote text={b.full} />
        </div>
      )}
      {!first && (
        <Button
          variant="ghost"
          className="mt-2"
          icon={<X className="h-4 w-4" aria-hidden />}
          onClick={() => setAsked(false)}
        >
          {b.cancel}
        </Button>
      )}
    </div>
  );
}
