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
  type SharedFolder,
} from '../../engine/guestGuide.ts';
import { useNetworkPlan } from '../../engine/useNetworkPlan.ts';
import { useLocale, useT } from '../../i18n/index.ts';
import { zodParser } from '../../lib/parsers.ts';
import { useProject } from '../../store/projectStore.ts';
import { Banner } from '../ui/Banner.tsx';
import { CodeBlock } from '../ui/CodeBlock.tsx';
import { Field, inputClass } from '../ui/Field.tsx';
import { FormSection } from '../ui/FormSection.tsx';
import { NumberStepper } from '../ui/NumberStepper.tsx';
import { Segmented } from '../ui/Segmented.tsx';
import { PanelRow } from '../ui/SubPanel.tsx';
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
const parseGuestPath = zodParser(guestPath);
const parseHostPath = zodParser(
  guestPath.refine((p) => !SYSTEM.test(p), {
    error: 'Never share a system folder; use one of its own, e.g. /mnt/bindmounts/media',
  }),
);

const empty: Pick<GuestSpec, 'storage' | 'network' | 'address' | 'gateway' | 'device' | 'folder'> =
  {
    storage: '',
    network: '',
    address: '',
    gateway: '',
    device: 'none',
    folder: DEFAULT_FOLDER,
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
  const [spec, setSpec] = useState<GuestSpec>({
    kind: 'linux',
    ...GUEST_DEFAULTS.linux,
    ...empty,
    onboot: true,
    ha: false,
  });
  const set = (patch: Partial<GuestSpec>) => setSpec((s) => ({ ...s, ...patch }));
  const setFolder = (patch: Partial<SharedFolder>) => set({ folder: { ...spec.folder, ...patch } });
  const pickKind = (kind: GuestKind) => {
    set({ kind, ...GUEST_DEFAULTS[kind], device: 'none' });
    onKind(kind);
  };

  const storages = guestStorages(config, spec.kind === 'container');
  const networks = guestNetworks(config, plan);
  const addressed = spec.kind === 'container' || spec.kind === 'cloud';
  const result = guestCommands(spec, config, plan, servers, locale);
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
      {spec.device === 'folder' && (
        <PanelRow bare cols={2}>
          <Field label={f.folderHost}>
            {(id) => (
              <ValidatedInput
                id={id}
                mono
                value={spec.folder.host}
                parse={parseHostPath}
                onCommit={(host) => setFolder({ host })}
              />
            )}
          </Field>
          {spec.kind !== 'windows' && (
            <Field label={f.folderGuest}>
              {(id) => (
                <ValidatedInput
                  id={id}
                  mono
                  value={spec.folder.guest}
                  parse={parseGuestPath}
                  onCommit={(guest) => setFolder({ guest })}
                />
              )}
            </Field>
          )}
        </PanelRow>
      )}
      {spec.device === 'folder' && spec.kind === 'container' && (
        <Toggle
          label={f.folderNested}
          checked={spec.folder.nested}
          onChange={(nested) => setFolder({ nested })}
        />
      )}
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
