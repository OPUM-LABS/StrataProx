// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useState } from 'react';
import { deviceList } from '../../engine/deviceList.ts';
import { MACHINE_FILENAME, machineSetup } from '../../engine/machineScript.ts';
import type { Seen } from '../../engine/handDevices.ts';
import type { HandDevice } from '../../model/schema.ts';
import { firewallKeyLine, IPFIRE_FILENAME, ipFireSetup } from '../../engine/firewallRead.ts';
import { NAS_FILENAME, nasKeyLine, nasSetup } from '../../engine/nasRead.ts';
import { useLocale, useT } from '../../i18n/index.ts';
import { addServer, connectMachine, ServiceFailure } from '../../lib/serviceApi.ts';
import { isAccount } from '../../lib/serviceTypes.ts';
import { isAdmin } from '../../lib/service.ts';
import { useProject } from '../../store/projectStore.ts';
import { ByHand } from '../service/ByHand.tsx';
import { type FoundServer, ServerLogin } from '../service/ServerLogin.tsx';
import { Button } from '../ui/Button.tsx';
import { CodeBlock } from '../ui/CodeBlock.tsx';
import { Field, inputClass } from '../ui/Field.tsx';
import { InlineCode } from '../ui/InlineCode.tsx';
import { Segmented } from '../ui/Segmented.tsx';
import { EnterNas } from './EnterNas.tsx';
import { HandForm } from './HandForm.tsx';

const KINDS = ['linux', 'nas', 'truenas', 'firewall', 'ipfire', 'unifi', 'hand', 'other'] as const;
type Kind = (typeof KINDS)[number];
/** Only what connects the networks of a design is one of these. */
const ALONE: readonly Kind[] = ['firewall', 'ipfire', 'unifi'];
const ROUTER = /^router(?:-2)?$/;
const ACCOUNT: Record<Kind, string> = { linux: 'root', nas: 'admin', truenas: 'strataprox', firewall: 'strataprox', ipfire: 'root', unifi: '', hand: '', other: '' }; // prettier-ignore

/** Devices of a design nobody gets into. */
export const HAND = /^(?:switch-|oob$|ups|fc-|san-)/;
/** Whether a device of the design can be connected in this way. */
const fits = (key: string, kind: Kind) =>
  ROUTER.test(key)
    ? kind === 'other' || ALONE.includes(kind)
    : !ALONE.includes(kind) && HAND.test(key) === (kind === 'other');

/** Connects a Linux machine or a NAS: with the password of an account there, or with its key. */
export function ConnectDevice({
  publicKey,
  of: given = '',
  address = '',
  seen,
  taken,
  onDone,
  onHand,
}: {
  publicKey: string;
  /** The device of the design it is, by its key; '' = not one of them. */
  of?: string;
  address?: string;
  /** What the servers know of it already. */
  seen?: Seen | undefined;
  /** Names of the devices somebody looks after. */
  taken: readonly string[];
  onHand: (device: HandDevice, of: string) => void;
  /** With the ID of the connection; `entered`: there is nothing to read. */
  onDone: (id: string, of: string, entered?: boolean) => void;
}) {
  const T = useT();
  const t = T.security.devices;
  const locale = useLocale();
  const config = useProject((s) => s.config);
  const devices = useProject((s) => s.devices);
  const start: Kind = !isAdmin || seen || HAND.test(given) ? 'other' : ROUTER.test(given) ? 'firewall' : given.startsWith('nas-') ? 'nas' : 'linux'; // prettier-ignore
  const [kind, setKind] = useState<Kind>(start);
  const [user, setUser] = useState(ACCOUNT[start]);
  const [of, setOf] = useState(given);
  const [error, setError] = useState<string | null>(null);
  const nas = kind !== 'linux';
  const planned = deviceList(config, locale).find((d) => d.key === of);
  const nameFor = planned
    ? (planned.name ?? planned.label)
    : seen?.kind === 'bios'
      ? t.noted.biosName(seen.name).slice(0, 63)
      : (seen?.name.slice(0, 63) ?? '');
  // The backup server is connected with the servers, and more of it is read there.
  const free = deviceList(config, locale).filter(
    ({ key }) => key !== 'pbs' && fits(key, kind) && !devices?.some((d) => d.of === key),
  );
  const ranIt = (server: FoundServer) => {
    setError(null);
    if (nas && !isAccount(user)) return setError(T.service.failures.input);
    const as =
      kind === 'ipfire' ? { ipfire: true as const, user } : kind === 'firewall' ? { firewall: true as const, user } : nas ? { nas: true as const, user } : { machine: true as const }; // prettier-ignore
    addServer(server.address, server.hostKey, as).then(
      (id) => onDone(id, of),
      (e: unknown) =>
        setError(T.service.failures[e instanceof ServiceFailure ? e.code : 'offline']),
    );
  };
  const failed = error && (
    <p role="alert" className="text-sm text-red-700 dark:text-red-400">
      {error}
    </p>
  );
  const there = (server: FoundServer) => (
    <div>
      <Button onClick={() => ranIt(server)}>{nas ? t.nas.there : t.ranIt}</Button>
    </div>
  );
  return (
    <div className="flex flex-col gap-3">
      <Segmented
        label={t.kind.label}
        value={kind}
        options={KINDS.filter((k) => isAdmin || k === 'other').map((k) => ({
          value: k,
          label: t.kind[k],
        }))}
        onChange={(k) => {
          setKind(k);
          setOf(fits(of, k) ? of : '');
          setError(null);
          setUser(ACCOUNT[k]);
        }}
      />
      {free.length > 0 && (
        <Field label={t.which} className="max-w-xs">
          {(id) => (
            <select
              id={id}
              className={inputClass}
              value={of}
              onChange={(e) => setOf(e.target.value)}
            >
              <option value="">{t.another}</option>
              {free.map((d) => (
                <option key={d.key} value={d.key}>
                  {d.name ? `${d.name} (${d.label})` : d.label}
                </option>
              ))}
            </select>
          )}
        </Field>
      )}
      {kind === 'other' ? (
        <>
          <p className="text-sm">{t.noted.intro}</p>
          <p className="text-sm text-slate-600 dark:text-slate-400">{t.noted.never}</p>
          <HandForm
            key={of}
            seen={seen}
            name={nameFor}
            taken={taken}
            onSave={(device) => onHand(device, of)}
          />
        </>
      ) : kind === 'hand' ? (
        <EnterNas onDone={(id) => onDone(id, of, true)} />
      ) : kind === 'unifi' ? (
        <EnterNas unifi onDone={(id) => onDone(id, '', true)} />
      ) : (
        <>
          <p className="text-sm">
            {kind === 'linux'
              ? t.leaves
              : kind === 'firewall'
                ? t.firewall.leaves
                : kind === 'ipfire'
                  ? t.firewall.leavesIpFire
                  : kind === 'nas'
                    ? t.nas.leaves
                    : t.nas.leavesTrueNas}
          </p>
          {!nas && <p className="text-sm text-slate-600 dark:text-slate-400">{t.works}</p>}
          {kind === 'firewall' &&
            (['opnsense', 'pfsense'] as const).map((m) => (
              <div key={m} className="text-sm">
                <h4 className="mb-1 font-medium">{m === 'opnsense' ? 'OPNsense' : 'pfSense'}</h4>
                <Steps steps={t.firewall[m]} />
              </div>
            ))}
          {kind === 'firewall' && (
            <CodeBlock title={t.nas.line} code={firewallKeyLine(publicKey)} />
          )}
          {kind === 'ipfire' && <Steps steps={t.firewall.ipfire} />}
          {(kind === 'nas' || kind === 'truenas') && (
            <Steps steps={t.nas[kind === 'nas' ? 'needs' : 'truenas']} />
          )}
          {kind === 'truenas' && <CodeBlock title={t.nas.line} code={nasKeyLine(publicKey)} />}
          <ServerLogin
            key={kind}
            label={T.service.reading.address}
            hint={T.service.reading.addressHint}
            action={t.go}
            start={address}
            password={t.password}
            wrong={t.wrong}
            onSubmit={async (server, password) => {
              if (!isAccount(user)) throw new ServiceFailure('input');
              const made = await connectMachine(server.address, server.hostKey, user, password, kind === 'nas', kind === 'ipfire'); // prettier-ignore
              if ('output' in made) return made.output;
              onDone(made.id, of);
              return null;
            }}
            {...(kind === 'truenas' || kind === 'firewall'
              ? {
                  instead: (server: FoundServer) => (
                    <>
                      <Account
                        user={user}
                        hint={(kind === 'firewall' ? t.firewall : t.nas).userHint}
                        onChange={setUser}
                      />
                      {there(server)}
                      {failed}
                    </>
                  ),
                }
              : {
                  otherwise: (server: FoundServer) => (
                    <ByHand
                      title={t.byHand}
                      text={
                        kind === 'ipfire'
                          ? t.firewall.byHandText
                          : nas
                            ? t.nas.byHandText
                            : t.byHandText
                      }
                      name={t.script}
                      code={(kind === 'ipfire' ? ipFireSetup : nas ? nasSetup : machineSetup)(
                        publicKey,
                      )}
                      filename={
                        kind === 'ipfire' ? IPFIRE_FILENAME : nas ? NAS_FILENAME : MACHINE_FILENAME
                      }
                    >
                      {there(server)}
                      {failed}
                    </ByHand>
                  ),
                })}
          >
            {kind === 'ipfire' ? (
              <p className="text-xs text-slate-600 dark:text-slate-400">{t.passwordNote}</p>
            ) : (
              <Account user={user} {...(nas ? { hint: '' } : {})} onChange={setUser} withPassword />
            )}
          </ServerLogin>
        </>
      )}
    </div>
  );
}

function Steps({ steps }: { steps: readonly string[] }) {
  return (
    <ol className="list-decimal space-y-1 pl-5 text-sm">
      {steps.map((step) => (
        <li key={step}>
          <InlineCode text={step} />
        </li>
      ))}
    </ol>
  );
}

/** Who signs in, above the password. */
export function Account({
  user,
  hint,
  onChange,
  withPassword = false,
}: {
  user: string;
  /** '' = none; missing = that of a Linux machine. */
  hint?: string;
  onChange: (user: string) => void;
  withPassword?: boolean;
}) {
  const t = useT().security.devices;
  return (
    <>
      <Field label={t.user} hint={hint ?? t.userHint} className="max-w-xs">
        {(id, described) => (
          <input
            id={id}
            aria-describedby={described}
            value={user}
            onChange={(e) => onChange(e.target.value.trim())}
            spellCheck={false}
            autoCapitalize="off"
            autoComplete="off"
            className={`${inputClass} font-mono`}
          />
        )}
      </Field>
      {withPassword && (
        <p className="text-xs text-slate-600 dark:text-slate-400">{t.passwordNote}</p>
      )}
    </>
  );
}
