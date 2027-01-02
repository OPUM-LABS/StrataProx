// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useId, useState } from 'react';
import { useT } from '../../i18n/index.ts';
import type { Guide, InstallPart, InstallPath } from '../../lib/deployGuide.ts';
import { setInstallPassword } from '../../lib/serviceApi.ts';
import type { Deployment } from '../../lib/serviceTypes.ts';
import { Banner } from '../ui/Banner.tsx';
import { Button } from '../ui/Button.tsx';
import { inputClass } from '../ui/Field.tsx';
import { FormSection } from '../ui/FormSection.tsx';
import { GuidePart } from '../ui/GuidePart.tsx';
import { Segmented } from '../ui/Segmented.tsx';
import { AddressChoice } from './AddressChoice.tsx';
import { DhcpPanel } from './DhcpPanel.tsx';
import { IsoPanel } from './IsoPanel.tsx';
import type { Install } from './useInstallState.ts';

const muted = 'text-xs text-slate-600 dark:text-slate-400';

/**
 * How Proxmox VE gets onto the servers, and what the installation from the ISO needs once for all
 * of them: password, addresses and the ISO, part by part. The machines are at the servers.
 */
export function AutoInstallSection({
  servers,
  guide,
  title,
  path,
  onPath,
  install,
  ownDhcp,
  onOwnDhcp,
  onDhcp,
  onIso,
}: {
  servers: Deployment['servers'];
  guide: Guide;
  title: string;
  path: InstallPath | null;
  onPath: (path: InstallPath) => void;
  install: Install;
  /** The install network has a DHCP server of its own. */
  ownDhcp: boolean;
  onOwnDhcp: (own: boolean) => void;
  onDhcp: (running: boolean) => void;
  onIso: (built: boolean) => void;
}) {
  const t = useT().service.deploy.auto;
  const g = useT().service.deploy.guide;
  /** StrataProx's address on the DHCP card: the one the installer reaches. */
  const [installAddress, setInstallAddress] = useState<string | null>(null);
  const { state, error, act } = install;
  const { parts } = guide;
  const used = servers
    .filter((s) => state?.machines.some((m) => m.answeredAt && m.assigned?.server === s.index))
    .map((s) => s.hostname);
  // What is left of the installation is at the servers.
  const done = path === 'have' || parts.iso === 'done';
  // Machines that asked can always be looked after, whatever else is open.
  const locked = (part: InstallPart) =>
    part !== 'password' && parts[part] === 'later' && !state?.machines.length
      ? g.partLocked[part]
      : undefined;
  const part = (id: InstallPart, n: number) => ({
    id,
    label: String.fromCharCode(96 + n),
    title: g.parts[id],
    state: parts[id],
    locked: locked(id),
  });

  return (
    <FormSection id="deploy-auto" title={title} startsFolded={done}>
      <Segmented<InstallPath | ''>
        label={g.path.label}
        variant="cards"
        value={path ?? ''}
        options={[
          { value: 'iso', label: g.path.iso, description: g.path.isoText },
          { value: 'have', label: g.path.have, description: g.path.haveText },
        ]}
        onChange={(v) => v && onPath(v)}
      />
      {error && <Banner tone="error" title={error} onDismiss={install.dismiss} />}
      {path === 'iso' && state && (
        <>
          <details className="text-sm">
            <summary className="cursor-pointer font-medium">{g.how}</summary>
            <p className="mt-2">{t.text}</p>
            <p className="mt-2">{t.needs}</p>
          </details>
          <GuidePart {...part('password', 1)}>
            <Password set={state.password} used={used} act={act} />
          </GuidePart>
          <GuidePart {...part('network', 2)}>
            <AddressChoice own={ownDhcp} onChange={onOwnDhcp}>
              <DhcpPanel onAddress={setInstallAddress} onRunning={onDhcp} />
            </AddressChoice>
          </GuidePart>
          <GuidePart {...part('iso', 3)}>
            <IsoPanel installAddress={installAddress} onBuilt={onIso} />
          </GuidePart>
        </>
      )}
    </FormSection>
  );
}

function Password({
  set,
  used,
  act,
}: {
  set: boolean;
  /** Servers that got it already: it cannot be another one for the rest. */
  used: string[];
  act: (work: () => Promise<unknown>) => Promise<void>;
}) {
  const t = useT().service.deploy.auto;
  const [open, setOpen] = useState(!set);
  const [one, setOne] = useState('');
  const [two, setTwo] = useState('');
  const base = useId();
  if (set && used.length > 0) return <p className="text-sm">{t.passwordUsed(used.join(', '))}</p>;
  if (set && !open)
    return (
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <span>{t.passwordSet}</span>
        <Button variant="ghost" onClick={() => setOpen(true)}>
          {t.changePassword}
        </Button>
      </div>
    );
  const mismatch = two !== '' && one !== two;
  const field = (
    id: string,
    label: string,
    value: string,
    set: (v: string) => void,
    invalid = false,
  ) => (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      <input
        id={id}
        type="password"
        autoComplete="new-password"
        aria-describedby={`${base}-hint`}
        aria-invalid={invalid}
        value={value}
        onChange={(e) => set(e.target.value)}
        className={`${inputClass} w-64!`}
      />
    </div>
  );
  return (
    <form
      className="flex flex-col gap-1"
      onSubmit={(e) => {
        e.preventDefault();
        if (one !== two) return;
        void act(async () => {
          await setInstallPassword(one);
          setOne('');
          setTwo('');
          setOpen(false);
        });
      }}
    >
      <div className="flex flex-wrap items-end gap-3">
        {field(`${base}-one`, t.password, one, setOne)}
        {field(`${base}-two`, t.repeat, two, setTwo, mismatch)}
        <Button type="submit" variant="primary" disabled={one.length < 8 || one !== two}>
          {t.setPassword}
        </Button>
      </div>
      <p
        id={`${base}-hint`}
        className={mismatch ? 'text-xs text-red-700 dark:text-red-400' : muted}
      >
        {mismatch ? t.mismatch : t.passwordHint}
      </p>
    </form>
  );
}
