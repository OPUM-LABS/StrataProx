// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useOnOldDisks } from './useOnOldDisks.ts';
import { useProjectSync } from '../../store/serviceProjects.ts';
import { ArrowRightLeft, Copy, Trash2, Undo2 } from 'lucide-react';
import { Fragment, useState } from 'react';
import { changeCommands, sameKind } from '../../engine/guestCompare.ts';
import {
  DEFAULT_SWAP_MB,
  devicesFor,
  guestCommands,
  guestNetworks,
  guestStorages,
} from '../../engine/guestGuide.ts';
import { changeKind, guestSystem, savedNotices } from '../../engine/guestList.ts';
import { useNetworkPlan } from '../../engine/useNetworkPlan.ts';
import { useLocale, useT } from '../../i18n/index.ts';
import { useRoute } from '../../lib/hashNav.ts';
import { canDeploy } from '../../lib/service.ts';
import { zodParser } from '../../lib/parsers.ts';
import {
  isGraphics,
  GUEST_KINDS,
  GuestAddressSchema,
  GuestGatewaySchema,
  GuestNameSchema,
  GuestPoolSchema,
  GuestPurposeSchema,
  type Guest,
  type GuestKind,
} from '../../model/guests.ts';
import { withRealGraphics } from '../../engine/deviceChoice.ts';
import { editGuest, guestBefore } from '../../store/guestEdits.ts';
import { useMoveTargets } from '../customers/useFitClusters.ts';
import { MovedHere } from '../moves/MovedHere.tsx';
import { GuestServices } from '../services/GuestServices.tsx';
import { InsideLine } from '../services/InsideLine.tsx';
import { useProject } from '../../store/projectStore.ts';
import { Banner } from '../ui/Banner.tsx';
import { Button } from '../ui/Button.tsx';
import { CodeBlock } from '../ui/CodeBlock.tsx';
import { Field, inputClass } from '../ui/Field.tsx';
import { FormSection } from '../ui/FormSection.tsx';
import { NumberStepper } from '../ui/NumberStepper.tsx';
import { Segmented } from '../ui/Segmented.tsx';
import { PanelRow } from '../ui/SubPanel.tsx';
import { Toggle } from '../ui/Toggle.tsx';
import { ValidatedInput } from '../ui/ValidatedInput.tsx';
import { guestStatus } from '../../engine/guestStatus.ts';
import { DeviceAccess } from './DeviceAccess.tsx';
import { DevicePicker } from './DevicePicker.tsx';
import { RealDevices } from './RealDevices.tsx';
import { ImagePicker } from './ImagePicker.tsx';
import { GuestCreate, GuestCreated } from './GuestCreate.tsx';
import { GuestKeyField } from './GuestKeyField.tsx';
import { GuestNow } from './GuestNow.tsx';
import { GuestNext } from './GuestNext.tsx';
import { OnItsWay } from './GuestLeave.tsx';
import { IsoPicker } from './IsoPicker.tsx';
import { GuestNotes } from './GuestNotes.tsx';
import { GuestSystem } from './GuestSystem.tsx';
import { GuestTips } from './GuestTips.tsx';
import { MoreDisks } from './MoreDisks.tsx';
import { MoreNets } from './MoreNets.tsx';
import { PlanSelect } from './PlanSelect.tsx';
import { SharedFolders } from './SharedFolders.tsx';
import { SystemPicker } from './SystemPicker.tsx';
import { useGuestLoad } from './useGuestLoad.ts';
import { useGuestActions } from './useGuestActions.ts';
import { usePlannedNetworks } from './usePlannedNetworks.ts';
import type { GuestCreating } from './useGuestJob.ts';

const parseName = zodParser(GuestNameSchema);
const parsePurpose = zodParser(GuestPurposeSchema);
const parsePool = zodParser(GuestPoolSchema);
const parseAddress = zodParser(GuestAddressSchema);
const parseGateway = zodParser(GuestGatewaySchema);

/**
 * One saved guest: every valid change goes straight into the project, and all of them can be
 * taken back until another guest is open (PLAN.md v1.28).
 */
export function GuestEditor({
  guest,
  creating,
  onRenumber,
}: {
  guest: Guest;
  creating: GuestCreating;
  onRenumber: (from: number, to: number) => void;
}) {
  const config = useProject((s) => s.config);
  const servers = useProject((s) => s.servers);
  const guests = useProject((s) => s.guests);
  const saveGuest = useProject((s) => s.saveGuest);
  const plan = useNetworkPlan();
  const locale = useLocale();
  const saved = savedNotices(guest, guests, config, plan, servers, locale);
  const T = useT();
  const t = T.guests;
  const [, navigate] = useRoute();
  const mayLeave = useMoveTargets().targets.length > 0 && !guest.draft && !guest.leaving;
  const b = t.builder;
  const f = b.fields;
  const { live, open, copy, remove } = useGuestActions();
  const others = guests.filter((g) => g.id !== guest.id);
  const set = (patch: Partial<Guest>) => editGuest(guest, { ...guest, ...patch });
  const before = guestBefore(guest);
  // Inputs keep what was typed but is not valid; a new key clears that too.
  const [round, setRound] = useState(0);
  const discard = () => {
    if (!before) return;
    saveGuest(before, guest.id);
    setRound((r) => r + 1);
    if (before.id !== guest.id) open(before.id);
  };

  const storages = guestStorages(config, guest.kind === 'container').map((s) => ({
    id: s.id,
    label: s.id,
  }));
  const onOld = useOnOldDisks(guest.id) !== undefined;
  const planned = usePlannedNetworks();
  const networks = guestNetworks(config, plan, locale).map((n) =>
    planned.has(n.id) ? { ...n, label: `${n.label} · ${f.networkPlanned}` } : n,
  );
  const addressed = guest.kind === 'container' || guest.kind === 'cloud';
  const kept = useProjectSync();
  const { status, check } = guestStatus(guest, live, locale, networks);
  const onServers = !!check?.live && sameKind(guest, check.live);
  /** It exists, but the read does not say how these are set there. */
  const untold = onServers && !check?.live?.check;
  const shown = withRealGraphics(guest, onServers ? check.live : null, servers);
  const number = (
    key: 'cores' | 'memoryGb' | 'diskGb',
    label: string,
    min: number,
    max: number,
  ) => (
    <Field label={label}>
      {(id) => (
        <NumberStepper
          id={id}
          value={guest[key]}
          min={min}
          max={max}
          onChange={(v) => set({ [key]: v })}
        />
      )}
    </Field>
  );
  return (
    <>
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-mono text-xs text-accent-700 dark:text-accent-400">
            {config.meta.name}
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight break-all">
            {guest.id} ({guest.name})
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            {guest.draft && `${t.list.draft} · `}
            {t.list.system[guestSystem(guest)]} ·{' '}
            {kept.status === 'synced' || kept.status === 'starting' ? b.autosave : b.onlyHere}
          </p>
        </div>
        <div className="flex flex-wrap gap-1">
          <Button
            icon={<Undo2 className="h-4 w-4" aria-hidden />}
            title={b.discardHint}
            disabled={!before}
            onClick={discard}
          >
            {b.discard}
          </Button>
          {mayLeave && (
            <Button
              icon={<ArrowRightLeft className="h-4 w-4" aria-hidden />}
              onClick={() => navigate({ view: 'guests', guest: guest.id, leave: true })}
            >
              {T.leave.button}
            </Button>
          )}
          <Button icon={<Copy className="h-4 w-4" aria-hidden />} onClick={() => copy(guest)}>
            {b.copy}
          </Button>
          <Button
            variant="danger"
            icon={<Trash2 className="h-4 w-4" aria-hidden />}
            onClick={() => remove(guest)}
          >
            {b.remove}
          </Button>
        </div>
      </header>
      {onServers && check?.live && <GuestNow live={check.live} />}
      <OnItsWay guest={guest} />
      <GuestNext
        guest={guest}
        status={status}
        check={check}
        onSave={(next) => editGuest(guest, next)}
      />
      <GuestCreated guest={guest} creating={creating} />
      {onServers && check?.live && <GuestSystem guest={guest} live={check.live} />}
      {guest.draft && check?.live && (
        <Banner tone="info" title={b.draftLive}>
          <span className="mt-2 block">
            <Button onClick={() => set({ draft: false })}>{b.draftDone}</Button>
          </span>
        </Banner>
      )}
      <GuestServices guest={guest.id} />
      <InsideLine guest={guest.id} />
      <MovedHere guest={guest.id} />
      <GuestNotes
        notices={saved}
        live={onServers ? check!.live : null}
        readAt={live?.readAt ?? ''}
      />

      <Fragment key={round}>
        <FormSection id="guest-settings" title={b.settings}>
          {/* One that exists is what it is. */}
          {!onServers && (
            <Segmented
              label={b.kind}
              hideLabel
              variant="cards"
              columns={4}
              value={guest.kind}
              options={GUEST_KINDS.map((k) => ({ value: k, ...b.kinds[k] }))}
              onChange={(kind: GuestKind) =>
                editGuest(guest, changeKind(guest, kind, guests, config))
              }
            />
          )}
          {guest.kind === 'cloud' && !onServers && (
            <ImagePicker key={guest.image} guest={guest} others={others} onChange={set} />
          )}
          {guest.kind === 'container' && !guest.adopted && !onServers && (
            <SystemPicker guest={guest} onChange={set} />
          )}
          {(guest.kind === 'linux' || guest.kind === 'windows') && !onServers && (
            <IsoPicker guest={guest} onChange={set} />
          )}
          {addressed && !guest.adopted && <GuestKeyField />}
          <PanelRow bare cols={2}>
            <Field label={f.name}>
              {(id) => (
                <ValidatedInput
                  id={id}
                  mono
                  value={guest.name}
                  parse={parseName}
                  onCommit={(name) => set({ name })}
                />
              )}
            </Field>
            <Field label={f.id} hint={check?.live ? b.idFixed : undefined}>
              {(id, describedBy) => (
                <IdInput
                  id={id}
                  describedBy={describedBy}
                  value={guest.id}
                  others={others}
                  onCommit={(next) => {
                    // Under another ID it is not the one on the servers.
                    onRenumber(guest.id, next);
                    set({ id: next, seen: false });
                    open(next);
                  }}
                />
              )}
            </Field>
            <Field label={f.purpose}>
              {(id) => (
                <ValidatedInput
                  id={id}
                  value={guest.purpose}
                  parse={parsePurpose}
                  onCommit={(purpose) => set({ purpose })}
                />
              )}
            </Field>
            <Field label={f.pool} hint={f.poolHint}>
              {(id, describedBy) => (
                <ValidatedInput
                  id={id}
                  describedBy={describedBy}
                  mono
                  value={guest.pool}
                  parse={parsePool}
                  onCommit={(pool) => set({ pool })}
                />
              )}
            </Field>
          </PanelRow>
          <PanelRow bare cols={2}>
            {number('cores', f.cores, 1, 1024)}
            {number('memoryGb', f.memory, 1, 65_536)}
            {guest.kind === 'container' && (
              <Field label={f.swap} hint={f.swapHint}>
                {(id, describedBy) => (
                  <NumberStepper
                    id={id}
                    describedBy={describedBy}
                    value={guest.swapMb ?? check?.live?.check?.swapMb ?? DEFAULT_SWAP_MB}
                    min={0}
                    max={1_048_576}
                    step={256}
                    onChange={(swapMb) => set({ swapMb })}
                  />
                )}
              </Field>
            )}
            {number('diskGb', f.disk, guest.kind === 'container' ? 2 : 4, 1_000_000)}
            <PlanSelect
              label={f.storage}
              value={guest.storage}
              options={storages}
              onChange={(storage) => set({ storage })}
            />
          </PanelRow>
          <MoreDisks guest={guest} storages={storages} onChange={(disks) => set({ disks })} />
          <PanelRow bare cols={2} note={addressed ? f.addressHint : f.addressNote}>
            <PlanSelect
              label={f.network}
              value={guest.network}
              options={networks}
              onChange={(network) => set({ network })}
            />
            <Field label={f.address}>
              {(id) => (
                <ValidatedInput
                  id={id}
                  mono
                  value={guest.address}
                  parse={parseAddress}
                  placeholder={addressed ? 'DHCP' : undefined}
                  onCommit={(address) => set({ address })}
                />
              )}
            </Field>
            {guest.address && (
              <Field label={f.gateway}>
                {(id) => (
                  <ValidatedInput
                    id={id}
                    mono
                    value={guest.gateway}
                    parse={parseGateway}
                    onCommit={(gateway) => set({ gateway })}
                  />
                )}
              </Field>
            )}
          </PanelRow>
          <MoreNets guest={guest} networks={networks} onChange={(nets) => set({ nets })} />
          <Toggle
            label={f.draft}
            description={f.draftHint}
            checked={guest.draft}
            onChange={(draft) => set({ draft })}
          />
          <Toggle
            label={f.onboot}
            {...(untold ? { description: f.untold } : {})}
            checked={guest.onboot}
            onChange={(onboot) => set({ onboot })}
          />
          {config.cluster.deployment === 'cluster' && (
            <Toggle
              label={f.ha}
              {...(untold ? { description: f.untold } : {})}
              checked={guest.ha}
              onChange={(ha) => set({ ha })}
            />
          )}
        </FormSection>

        <FormSection id="guest-extras" title={b.extras}>
          <Segmented
            label={f.device}
            value={shown.device}
            options={devicesFor(guest.kind)
              // Only of a guest whose card nobody knows.
              .filter((d) => d !== 'igpu' || shown.device === 'igpu')
              .map((d) => ({ value: d, label: b.device[d] }))}
            onChange={(device) =>
              set({ device, deviceId: undefined, deviceCard: undefined, deviceAccess: undefined })
            }
          />
          <DevicePicker
            guest={shown}
            onChange={(deviceId) => set({ device: shown.device, deviceId })}
          />
          {isGraphics(shown.device) && guest.kind === 'container' && !onServers && (
            <DeviceAccess guest={shown} onChange={set} />
          )}
          {onServers && <RealDevices live={check!.live!} />}
          <SharedFolders
            kind={guest.kind}
            folders={guest.folders}
            taken={guest.kind === 'container' ? guest.disks.map((d) => d.path) : []}
            onChange={(folders) => set({ folders })}
          />
        </FormSection>
      </Fragment>
      {/* An empty one under the same number would be taken for the old one. */}
      {!onOld && (
        <GuestCommandsSection
          guest={guest}
          creating={creating}
          change={check && changeCommands(guest, check, locale, networks)}
          exists={check?.live?.type === (guest.kind === 'container' ? 'container' : 'vm')}
          result={guestCommands(guest, config, plan, servers, locale)}
        />
      )}
      <GuestTips guest={guest} />
    </>
  );
}

/** What to run: to create the guest, or to change the one that exists. */
function GuestCommandsSection({
  guest,
  creating,
  change,
  exists,
  result,
}: {
  guest: Guest;
  creating: GuestCreating;
  change: ReturnType<typeof changeCommands> | null;
  exists: boolean;
  result: ReturnType<typeof guestCommands>;
}) {
  const t = useT().guests;
  const b = t.builder;
  const { run } = useGuestLoad();
  const [, navigate] = useRoute();
  // Someone can have set the servers up without reading them here.
  const [anyway, setAnyway] = useState(false);
  const fromApp = canDeploy && !guest.draft && !guest.adopted;
  const create = (foldable: boolean) => (
    <>
      {result.warnings.map((w) => (
        <Banner key={w} tone={result.fixable.includes(w) ? 'warning' : 'info'} title={w} />
      ))}
      <CodeBlock
        key={String(foldable)}
        title={!foldable ? b.commands : exists ? t.change.all : t.create.byHand}
        code={result.code}
        foldable={foldable}
      />
    </>
  );
  if (!exists)
    return (
      <FormSection
        id="guest-commands"
        title={fromApp ? t.create.title : b.commands}
        description={fromApp ? t.create.intro : b.intro}
        locked={run || anyway ? undefined : b.notYet}
        aside={
          !run &&
          !anyway && (
            <span className="flex flex-wrap gap-1">
              <Button onClick={() => navigate({ view: 'output', tab: 'overview' })}>
                {b.toPlan}
              </Button>
              <Button variant="ghost" onClick={() => setAnyway(true)}>
                {b.showAnyway}
              </Button>
            </span>
          )
        }
      >
        {fromApp && <GuestCreate guest={guest} creating={creating} />}
        {create(fromApp)}
        <div>
          <h3 className="text-sm font-semibold">{b.afterTitle}</h3>
          <ol className="mt-1 list-decimal space-y-1 pl-5 text-sm text-slate-600 dark:text-slate-400">
            {result.after.map((a) => (
              <li key={a}>{a}</li>
            ))}
          </ol>
        </div>
      </FormSection>
    );
  return (
    <FormSection id="guest-commands" title={b.commands} description={t.change.intro}>
      {change?.notes.map((n) => (
        <Banner key={n} tone="warning" title={n} />
      ))}
      {change?.code ? (
        <CodeBlock title={t.change.title} code={change.code} />
      ) : (
        <p className="text-sm">{t.change.nothing}</p>
      )}
      <p className="text-sm text-slate-600 dark:text-slate-400">{t.change.notCompared}</p>
      {/* Of a guest taken over, too little is known to create it again. */}
      {!guest.adopted && create(true)}
    </FormSection>
  );
}

/** The ID opens another address and must be free, so it counts only once it is complete. */
function IdInput({
  id,
  describedBy,
  value,
  others,
  onCommit,
}: {
  id: string;
  describedBy?: string;
  value: number;
  others: readonly Guest[];
  onCommit: (id: number) => void;
}) {
  const b = useT().guests.builder;
  const [draft, setDraft] = useState(String(value));
  const next = Number(draft);
  const taken = others.find((g) => g.id === next);
  const error = !/^[1-9]\d{2,8}$/.test(draft)
    ? b.idInvalid
    : taken
      ? b.idTaken(next, taken.name)
      : null;
  const commit = () => {
    if (error) setDraft(String(value));
    else if (next !== value) onCommit(next);
  };
  return (
    <div>
      <input
        id={id}
        inputMode="numeric"
        autoComplete="off"
        value={draft}
        aria-invalid={error ? true : undefined}
        aria-describedby={
          [describedBy, error && `${id}-error`].filter(Boolean).join(' ') || undefined
        }
        onChange={(e) => setDraft(e.target.value.trim())}
        onBlur={commit}
        onKeyDown={(e) => e.key === 'Enter' && commit()}
        className={`${inputClass} font-mono ${error ? 'border-red-500 dark:border-red-500' : ''}`}
      />
      {error && (
        <p id={`${id}-error`} className="mt-1 text-xs text-red-700 dark:text-red-400">
          {error}
        </p>
      )}
    </div>
  );
}
