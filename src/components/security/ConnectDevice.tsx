import { useState } from 'react';
import { deviceList } from '../../engine/deviceList.ts';
import { MACHINE_FILENAME, machineSetup } from '../../engine/machineScript.ts';
import { NAS_FILENAME, nasKeyLine, nasSetup } from '../../engine/nasRead.ts';
import { useLocale, useT } from '../../i18n/index.ts';
import { addServer, connectMachine, ServiceFailure } from '../../lib/serviceApi.ts';
import { isAccount } from '../../lib/serviceTypes.ts';
import { useProject } from '../../store/projectStore.ts';
import { ByHand } from '../service/ByHand.tsx';
import { type FoundServer, ServerLogin } from '../service/ServerLogin.tsx';
import { Button } from '../ui/Button.tsx';
import { CodeBlock } from '../ui/CodeBlock.tsx';
import { Field, inputClass } from '../ui/Field.tsx';
import { InlineCode } from '../ui/InlineCode.tsx';
import { Segmented } from '../ui/Segmented.tsx';
import { EnterNas } from './EnterNas.tsx';

const KINDS = ['linux', 'nas', 'truenas', 'hand'] as const;
type Kind = (typeof KINDS)[number];
const ACCOUNT: Record<Kind, string> = { linux: 'root', nas: 'admin', truenas: 'strataprox', hand: '' }; // prettier-ignore

/** Connects a Linux machine or a NAS: with the password of an account there, or with its key. */
export function ConnectDevice({
  publicKey,
  of: given = '',
  address = '',
  onDone,
}: {
  publicKey: string;
  /** The device of the design it is, by its key; '' = not one of them. */
  of?: string;
  address?: string;
  /** With the ID of the connection; `entered`: there is nothing to read. */
  onDone: (id: string, of: string, entered?: boolean) => void;
}) {
  const T = useT();
  const t = T.security.devices;
  const locale = useLocale();
  const config = useProject((s) => s.config);
  const devices = useProject((s) => s.devices);
  const start: Kind = given.startsWith('nas-') ? 'nas' : 'linux';
  const [kind, setKind] = useState<Kind>(start);
  const [user, setUser] = useState(ACCOUNT[start]);
  const [of, setOf] = useState(given);
  const [error, setError] = useState<string | null>(null);
  const nas = kind !== 'linux';
  // The backup server is connected with the servers, and more of it is read there.
  const free = deviceList(config, locale).filter(
    ({ key }) =>
      !/^(?:pbs|switch-|oob|ups|fc-|san-)/.test(key) && !devices?.some((d) => d.of === key),
  );
  const ranIt = (server: FoundServer) => {
    setError(null);
    if (nas && !isAccount(user)) return setError(T.service.failures.input);
    const as = nas ? { nas: true as const, user } : { machine: true as const };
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
        options={KINDS.map((k) => ({ value: k, label: t.kind[k] }))}
        onChange={(k) => {
          setKind(k);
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
      {kind === 'hand' ? (
        <EnterNas onDone={(id) => onDone(id, of, true)} />
      ) : (
        <>
          <p className="text-sm">
            {kind === 'linux' ? t.leaves : kind === 'nas' ? t.nas.leaves : t.nas.leavesTrueNas}
          </p>
          {!nas && <p className="text-sm text-slate-600 dark:text-slate-400">{t.works}</p>}
          {nas && (
            <ol className="list-decimal space-y-1 pl-5 text-sm">
              {t.nas[kind === 'nas' ? 'needs' : 'truenas'].map((step) => (
                <li key={step}>
                  <InlineCode text={step} />
                </li>
              ))}
            </ol>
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
              const made = await connectMachine(server.address, server.hostKey, user, password, nas); // prettier-ignore
              if ('output' in made) return made.output;
              onDone(made.id, of);
              return null;
            }}
            {...(kind === 'truenas'
              ? {
                  instead: (server: FoundServer) => (
                    <>
                      <Account user={user} hint={t.nas.userHint} onChange={setUser} />
                      {there(server)}
                      {failed}
                    </>
                  ),
                }
              : {
                  otherwise: (server: FoundServer) => (
                    <ByHand
                      title={t.byHand}
                      text={nas ? t.nas.byHandText : t.byHandText}
                      name={t.script}
                      code={nas ? nasSetup(publicKey) : machineSetup(publicKey)}
                      filename={nas ? NAS_FILENAME : MACHINE_FILENAME}
                    >
                      {there(server)}
                      {failed}
                    </ByHand>
                  ),
                })}
          >
            <Account user={user} {...(nas ? { hint: '' } : {})} onChange={setUser} withPassword />
          </ServerLogin>
        </>
      )}
    </div>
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
