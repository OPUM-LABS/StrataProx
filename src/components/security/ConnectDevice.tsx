import { useState } from 'react';
import { deviceList } from '../../engine/deviceList.ts';
import { MACHINE_FILENAME, machineSetup } from '../../engine/machineScript.ts';
import { useLocale, useT } from '../../i18n/index.ts';
import { addServer, connectMachine, ServiceFailure } from '../../lib/serviceApi.ts';
import { isAccount } from '../../lib/serviceTypes.ts';
import { useProject } from '../../store/projectStore.ts';
import { ByHand } from '../service/ByHand.tsx';
import { ServerLogin } from '../service/ServerLogin.tsx';
import { Button } from '../ui/Button.tsx';
import { Field, inputClass } from '../ui/Field.tsx';

/** Connects a Linux machine: with the password of an account there, or with the block. */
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
  /** With the ID of the connection. */
  onDone: (id: string, of: string) => void;
}) {
  const T = useT();
  const t = T.security.devices;
  const locale = useLocale();
  const config = useProject((s) => s.config);
  const devices = useProject((s) => s.devices);
  const [user, setUser] = useState('root');
  const [of, setOf] = useState(given);
  const [error, setError] = useState<string | null>(null);
  // The backup server is connected with the servers, and more of it is read there.
  const free = deviceList(config, locale).filter(
    ({ key }) => !/^(?:pbs|switch-|oob|ups|fc-|san-)/.test(key) && !devices?.some((d) => d.of === key), // prettier-ignore
  );
  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm">{t.leaves}</p>
      <p className="text-sm text-slate-600 dark:text-slate-400">{t.works}</p>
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
      <ServerLogin
        label={T.service.reading.address}
        hint={T.service.reading.addressHint}
        action={t.go}
        start={address}
        password={t.password}
        wrong={t.wrong}
        onSubmit={async (server, password) => {
          if (!isAccount(user)) throw new ServiceFailure('input');
          const made = await connectMachine(server.address, server.hostKey, user, password);
          if ('output' in made) return made.output;
          onDone(made.id, of);
          return null;
        }}
        otherwise={(server) => (
          <ByHand
            title={t.byHand}
            text={t.byHandText}
            name={t.script}
            code={machineSetup(publicKey)}
            filename={MACHINE_FILENAME}
          >
            <div>
              <Button
                onClick={() => {
                  setError(null);
                  addServer(server.address, server.hostKey, true).then(
                    (id) => onDone(id, of),
                    (e: unknown) =>
                      setError(
                        T.service.failures[e instanceof ServiceFailure ? e.code : 'offline'],
                      ),
                  );
                }}
              >
                {t.ranIt}
              </Button>
            </div>
            {error && (
              <p role="alert" className="text-sm text-red-700 dark:text-red-400">
                {error}
              </p>
            )}
          </ByHand>
        )}
      >
        <Account user={user} onChange={setUser} />
      </ServerLogin>
    </div>
  );
}

/** Who signs in, above the password. */
export function Account({ user, onChange }: { user: string; onChange: (user: string) => void }) {
  const t = useT().security.devices;
  return (
    <>
      <Field label={t.user} hint={t.userHint} className="max-w-xs">
        {(id, hint) => (
          <input
            id={id}
            aria-describedby={hint}
            value={user}
            onChange={(e) => onChange(e.target.value.trim())}
            spellCheck={false}
            autoCapitalize="off"
            autoComplete="off"
            className={`${inputClass} font-mono`}
          />
        )}
      </Field>
      <p className="text-xs text-slate-600 dark:text-slate-400">{t.passwordNote}</p>
    </>
  );
}
