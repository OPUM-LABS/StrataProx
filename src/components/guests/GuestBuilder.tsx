import { Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import {
  DEFAULT_FOLDER,
  devicesFor,
  guestCommands,
  guestNetworks,
  guestStorages,
} from '../../engine/guestGuide.ts';
import { guestProblems, newGuest } from '../../engine/guestList.ts';
import { useNetworkPlan } from '../../engine/useNetworkPlan.ts';
import { useLocale, useT } from '../../i18n/index.ts';
import { zodParser } from '../../lib/parsers.ts';
import {
  GUEST_KINDS,
  GuestAddressSchema,
  GuestGatewaySchema,
  GuestNameSchema,
  GuestPathSchema,
  GuestPoolSchema,
  GuestPurposeSchema,
  GuestSchema,
  HostPathSchema,
  MAX_FOLDERS,
  type Guest,
  type GuestKind,
  type SharedFolder,
} from '../../model/guests.ts';
import type { LiveGuest } from '../../model/serverFacts.ts';
import { useProject } from '../../store/projectStore.ts';
import { Banner } from '../ui/Banner.tsx';
import { Button } from '../ui/Button.tsx';
import { CodeBlock } from '../ui/CodeBlock.tsx';
import { Field, inputClass } from '../ui/Field.tsx';
import { FormSection } from '../ui/FormSection.tsx';
import { NumberStepper } from '../ui/NumberStepper.tsx';
import { Segmented } from '../ui/Segmented.tsx';
import { PanelRow, SubPanel } from '../ui/SubPanel.tsx';
import { Toggle } from '../ui/Toggle.tsx';
import { ValidatedInput } from '../ui/ValidatedInput.tsx';

const parseName = zodParser(GuestNameSchema);
const parsePurpose = zodParser(GuestPurposeSchema);
const parsePool = zodParser(GuestPoolSchema);
const parseAddress = zodParser(GuestAddressSchema);
const parseGateway = zodParser(GuestGatewaySchema);
const parseHostPath = zodParser(HostPathSchema);

/** What the form starts with: a new guest, a copy, or a saved one to edit. */
export interface GuestStart {
  guest: Guest;
  /** ID of the saved guest it edits; null = a new one. */
  saved: number | null;
}

/** One guest on the plan's own storage and networks: its commands, and saving it. */
export function GuestBuilder({
  start,
  live,
  onKind,
  onNew,
}: {
  start: GuestStart;
  /** Guests on the servers as last read. */
  live: readonly LiveGuest[];
  onKind: (kind: GuestKind) => void;
  onNew: () => void;
}) {
  const config = useProject((s) => s.config);
  const servers = useProject((s) => s.servers);
  const guests = useProject((s) => s.guests);
  const saveGuest = useProject((s) => s.saveGuest);
  const plan = useNetworkPlan();
  const locale = useLocale();
  const t = useT().guests;
  const b = t.builder;
  const f = b.fields;
  const [spec, setSpec] = useState<Omit<Guest, 'folders'>>(start.guest);
  const [folders, setFolders] = useState<FolderEntry[]>(() =>
    start.guest.folders.map((x, key) => ({ ...x, key })),
  );
  const [savedId, setSavedId] = useState(start.saved);
  // Removed from the list in the meantime: it is a new guest again.
  const saved = guests.find((g) => g.id === savedId) ?? null;
  const others = guests.filter((g) => g !== saved);
  const set = (patch: Partial<typeof spec>) => setSpec((s) => ({ ...s, ...patch }));
  const pickKind = (kind: GuestKind) => {
    const { cores, memoryGb, diskGb, id, name } = newGuest(
      kind,
      guests,
      live.map((l) => l.id),
    );
    set({ kind, device: 'none', cores, memoryGb, diskGb, ...(saved ? {} : { id, name }) });
    onKind(kind);
  };

  const storages = guestStorages(config, spec.kind === 'container');
  const networks = guestNetworks(config, plan);
  const addressed = spec.kind === 'container' || spec.kind === 'cloud';
  const pick = (options: readonly { id: string }[], id: string) =>
    options.some((o) => o.id === id) ? id : (options[0]?.id ?? '');
  const guest = GuestSchema.parse({
    ...spec,
    folders,
    storage: pick(storages, spec.storage),
    network: pick(networks, spec.network),
    gateway: spec.address ? spec.gateway : '',
    ha: spec.ha && config.cluster.deployment === 'cluster',
    adopted: false,
  } satisfies Guest);
  const result = guestCommands(guest, config, plan, servers, locale);
  const idTaken = others.find((g) => g.id === guest.id);
  const problems = guestProblems(guest, others, config, plan, locale);
  const onServer = saved?.id === guest.id ? undefined : live.find((l) => l.id === guest.id);
  const changed = JSON.stringify(guest) !== JSON.stringify(saved);
  const number = (
    key: 'id' | 'cores' | 'memoryGb' | 'diskGb',
    label: string,
    min: number,
    max: number,
  ) => (
    <Field label={label}>
      {(id) => (
        <NumberStepper
          id={id}
          value={spec[key]}
          min={min}
          max={max}
          onChange={(v) => set({ [key]: v })}
        />
      )}
    </Field>
  );
  const select = (
    key: 'storage' | 'network',
    label: string,
    options: { id: string; label: string }[],
  ) => (
    <Field label={label}>
      {(id) => (
        <select
          id={id}
          value={pick(options, spec[key])}
          onChange={(e) => set({ [key]: e.target.value })}
          className={`${inputClass} font-mono`}
        >
          {options.map((o) => (
            <option key={o.id} value={o.id}>
              {o.label}
            </option>
          ))}
        </select>
      )}
    </Field>
  );

  return (
    <FormSection id="guests-builder" title={b.title} question={b.question} description={b.intro}>
      <Segmented
        label={b.question}
        hideLabel
        variant="cards"
        columns={4}
        value={spec.kind}
        options={GUEST_KINDS.map((k) => ({ value: k, ...b.kinds[k] }))}
        onChange={pickKind}
      />
      <PanelRow bare cols={2}>
        <Field label={f.name}>
          {(id, describedBy) => (
            <ValidatedInput
              id={id}
              describedBy={describedBy}
              mono
              value={spec.name}
              parse={parseName}
              onCommit={(name) => set({ name })}
            />
          )}
        </Field>
        {number('id', f.id, 100, 999_999_999)}
        <Field label={f.purpose}>
          {(id) => (
            <ValidatedInput
              id={id}
              value={spec.purpose}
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
              value={spec.pool}
              parse={parsePool}
              onCommit={(pool) => set({ pool })}
            />
          )}
        </Field>
      </PanelRow>
      <PanelRow bare cols={2}>
        {number('cores', f.cores, 1, 128)}
        {number('memoryGb', f.memory, 1, 2048)}
        {number('diskGb', f.disk, spec.kind === 'container' ? 2 : 4, 65_536)}
        {select(
          'storage',
          f.storage,
          storages.map((s) => ({ id: s.id, label: s.id })),
        )}
      </PanelRow>
      <PanelRow bare cols={2} note={addressed ? f.addressHint : f.addressNote}>
        {select('network', f.network, networks)}
        <Field label={f.address}>
          {(id) => (
            <ValidatedInput
              id={id}
              mono
              value={spec.address}
              parse={parseAddress}
              placeholder={addressed ? 'DHCP' : undefined}
              onCommit={(address) => set({ address })}
            />
          )}
        </Field>
        {spec.address && (
          <Field label={f.gateway}>
            {(id) => (
              <ValidatedInput
                id={id}
                mono
                value={spec.gateway}
                parse={parseGateway}
                onCommit={(gateway) => set({ gateway })}
              />
            )}
          </Field>
        )}
      </PanelRow>
      <Segmented
        label={f.device}
        value={spec.device}
        options={devicesFor(spec.kind).map((d) => ({ value: d, label: b.device[d] }))}
        onChange={(device) => set({ device })}
      />
      <SharedFolders kind={spec.kind} folders={folders} onChange={setFolders} />
      <Toggle label={f.onboot} checked={spec.onboot} onChange={(onboot) => set({ onboot })} />
      {config.cluster.deployment === 'cluster' && (
        <Toggle label={f.ha} checked={spec.ha} onChange={(ha) => set({ ha })} />
      )}
      {[
        ...(onServer ? [t.check.idOnServer(guest.id, onServer.name)] : []),
        ...problems,
        ...result.warnings,
      ].map((w) => (
        <Banner key={w} tone="warning" title={w} />
      ))}
      {idTaken && <Banner tone="error" title={b.save.idTaken(guest.id, idTaken.name)} />}
      <div className="flex flex-wrap items-center gap-3">
        <Button
          variant="primary"
          disabled={Boolean(idTaken) || !changed}
          onClick={() => {
            saveGuest(guest, saved?.id);
            setSavedId(guest.id);
          }}
        >
          {saved ? b.save.update : b.save.add}
        </Button>
        {saved && <Button onClick={onNew}>{b.save.another}</Button>}
        <span role="status" className="text-sm text-slate-600 dark:text-slate-400">
          {saved && (changed ? b.save.unsaved : b.save.saved)}
        </span>
      </div>
      <CodeBlock title={b.commands} code={result.code} />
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
}

/** The key keeps each row's inputs when another one is removed. */
type FolderEntry = SharedFolder & { key: number };

/** A folder whose paths no other one uses yet. */
function nextFolder(folders: FolderEntry[]): FolderEntry {
  const taken = (f: SharedFolder) => folders.some((x) => x.host === f.host || x.guest === f.guest);
  let next = DEFAULT_FOLDER;
  for (let n = 2; taken(next); n++)
    next = { ...DEFAULT_FOLDER, host: `/mnt/bindmounts/folder${n}`, guest: `/mnt/folder${n}` };
  return { ...next, key: Math.max(0, ...folders.map((f) => f.key)) + 1 };
}

function SharedFolders({
  kind,
  folders,
  onChange,
}: {
  kind: GuestKind;
  folders: FolderEntry[];
  onChange: (folders: FolderEntry[]) => void;
}) {
  const b = useT().guests.builder;
  const f = b.fields;
  const t = b.folders;
  return (
    <section aria-label={t.title} className="flex flex-col gap-3">
      <div>
        <h3 className="text-sm font-medium">{t.title}</h3>
        <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">{t.hint}</p>
      </div>
      {folders.map((folder) => {
        const patch = (p: Partial<SharedFolder>) =>
          onChange(folders.map((x) => (x.key === folder.key ? { ...x, ...p } : x)));
        // Two folders at one place would hide each other.
        const parseGuest = zodParser(
          GuestPathSchema.refine(
            (p) => !folders.some((x) => x.key !== folder.key && x.guest === p),
            {
              error: 'Another folder already uses this path',
            },
          ),
        );
        return (
          <SubPanel
            key={folder.key}
            title={folder.host}
            meta={
              <Button
                variant="danger"
                icon={<Trash2 className="h-4 w-4" aria-hidden />}
                onClick={() => onChange(folders.filter((x) => x.key !== folder.key))}
              >
                {t.remove(folder.host.split('/').at(-1)!)}
              </Button>
            }
          >
            <PanelRow cols={2}>
              <Field label={f.folderHost}>
                {(id) => (
                  <ValidatedInput
                    id={id}
                    mono
                    value={folder.host}
                    parse={parseHostPath}
                    onCommit={(host) => patch({ host })}
                  />
                )}
              </Field>
              {kind !== 'windows' && (
                <Field label={f.folderGuest}>
                  {(id) => (
                    <ValidatedInput
                      id={id}
                      mono
                      value={folder.guest}
                      parse={parseGuest}
                      onCommit={(guest) => patch({ guest })}
                    />
                  )}
                </Field>
              )}
            </PanelRow>
            {kind === 'container' && (
              <PanelRow>
                <Toggle
                  label={f.folderNested}
                  checked={folder.nested}
                  onChange={(nested) => patch({ nested })}
                />
              </PanelRow>
            )}
          </SubPanel>
        );
      })}
      {folders.length < MAX_FOLDERS && (
        <Button
          className="self-start"
          icon={<Plus className="h-4 w-4" aria-hidden />}
          onClick={() => onChange([...folders, nextFolder(folders)])}
        >
          {t.add}
        </Button>
      )}
    </section>
  );
}
