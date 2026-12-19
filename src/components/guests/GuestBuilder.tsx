import { Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { z } from 'zod';
import {
  DEFAULT_FOLDER,
  devicesFor,
  GUEST_DEFAULTS,
  GUEST_KINDS,
  guestCommands,
  guestNetworks,
  guestStorages,
  type GuestKind,
  type GuestSpec,
  MAX_FOLDERS,
  type SharedFolder,
} from '../../engine/guestGuide.ts';
import { useNetworkPlan } from '../../engine/useNetworkPlan.ts';
import { useLocale, useT } from '../../i18n/index.ts';
import { zodParser } from '../../lib/parsers.ts';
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

// English messages: ValidatedInput translates them (i18n/de/common.ts).
const parseName = zodParser(
  z.string().regex(/^[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?$/, {
    error: 'Use letters, digits and hyphens only',
  }),
);
const parseAddress = zodParser(
  z.union([
    z.cidrv4({ error: 'Enter an IPv4 address with prefix, e.g. 10.10.100.20/24' }),
    z.literal(''),
  ]),
);
const parseGateway = zodParser(
  z.union([z.ipv4({ error: 'Enter an IPv4 address' }), z.literal('')]),
);

// One word per path part: the commands and the container's configuration split at spaces.
const PATH = /^(?:\/[A-Za-z0-9_][A-Za-z0-9._-]*)+$/;
const SYSTEM = /^\/(?:bin|boot|dev|etc|lib|lib64|proc|root|run|sbin|sys|usr|var)(?:\/|$)/;
const guestPath = z.string().regex(PATH, {
  error: 'Enter a path without spaces, e.g. /mnt/media',
});
const parseHostPath = zodParser(
  guestPath.refine((p) => !SYSTEM.test(p), {
    error: 'Never share a system folder; use one of its own, e.g. /mnt/bindmounts/media',
  }),
);

const empty: Pick<GuestSpec, 'storage' | 'network' | 'address' | 'gateway' | 'device'> = {
  storage: '',
  network: '',
  address: '',
  gateway: '',
  device: 'none',
};

/** Commands for one new guest, on the plan's own storage and networks. */
export function GuestBuilder({ onKind }: { onKind: (kind: GuestKind) => void }) {
  const config = useProject((s) => s.config);
  const servers = useProject((s) => s.servers);
  const plan = useNetworkPlan();
  const locale = useLocale();
  const t = useT().guests;
  const b = t.builder;
  const f = b.fields;
  const [spec, setSpec] = useState<Omit<GuestSpec, 'folders'>>({
    kind: 'linux',
    ...GUEST_DEFAULTS.linux,
    ...empty,
    onboot: true,
    ha: false,
  });
  const [folders, setFolders] = useState<FolderEntry[]>([]);
  const set = (patch: Partial<typeof spec>) => setSpec((s) => ({ ...s, ...patch }));
  const pickKind = (kind: GuestKind) => {
    set({ kind, ...GUEST_DEFAULTS[kind], device: 'none' });
    onKind(kind);
  };

  const storages = guestStorages(config, spec.kind === 'container');
  const networks = guestNetworks(config, plan);
  const addressed = spec.kind === 'container' || spec.kind === 'cloud';
  const result = guestCommands({ ...spec, folders }, config, plan, servers, locale);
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
          value={options.some((o) => o.id === spec[key]) ? spec[key] : options[0]?.id}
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
      <PanelRow bare cols={2} note={addressed ? f.addressHint : undefined}>
        {select('network', f.network, networks)}
        {addressed && (
          <Field label={f.address}>
            {(id) => (
              <ValidatedInput
                id={id}
                mono
                value={spec.address}
                parse={parseAddress}
                placeholder="DHCP"
                onCommit={(address) => set({ address })}
              />
            )}
          </Field>
        )}
        {addressed && spec.address && (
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
      {result.warnings.map((w) => (
        <Banner key={w} tone="warning" title={w} />
      ))}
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
          guestPath.refine((p) => !folders.some((x) => x.key !== folder.key && x.guest === p), {
            error: 'Another folder already uses this path',
          }),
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
