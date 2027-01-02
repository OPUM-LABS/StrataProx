// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useState } from 'react';
import { useT } from '../../i18n/index.ts';
import { lookAtOld, readOldVms, ServiceFailure } from '../../lib/serviceApi.ts';
import type { OldPlatform } from '../../lib/serviceTypes.ts';
import { Button } from '../ui/Button.tsx';
import { Commands } from '../ui/Commands.tsx';
import { Field, inputClass } from '../ui/Field.tsx';
import { Fold } from '../ui/Fold.tsx';

const SSH_ON = "Add-WindowsCapability -Online -Name OpenSSH.Server~~~~0.0.1.0\nStart-Service sshd"; // prettier-ignore
const HOST_KEY = 'ssh-keygen -lf $env:ProgramData\\ssh\\ssh_host_ed25519_key.pub';

/**
 * StrataProx asks the old platform for the list itself: the address, its fingerprint to compare
 * once, then user and password, which are used for this one read and kept nowhere.
 */
export function FetchList({
  platform,
  onList,
}: {
  platform: OldPlatform;
  onList: (csv: string) => void;
}) {
  const t = useT();
  const f = t.moves.fetch;
  const [address, setAddress] = useState('');
  const [found, setFound] = useState<Awaited<ReturnType<typeof lookAtOld>> | null>(null);
  const [user, setUser] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [output, setOutput] = useState('');
  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    setOutput('');
    try {
      await work();
    } catch (e) {
      const code = e instanceof ServiceFailure ? e.code : 'offline';
      setError(code === 'noAnswer' ? f.noAnswer[platform] : code === 'password' ? f.wrong : t.service.failures[code]); // prettier-ignore
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="flex max-w-3xl flex-col gap-4">
      <p className="text-sm">{f.intro[platform]}</p>
      {platform === 'hyperv' && (
        <Fold title={f.sshTitle}>
          <p className="text-sm">{f.ssh}</p>
          <Commands text={SSH_ON} />
          <p className="text-sm">{f.sshAfter}</p>
        </Fold>
      )}
      <form
        className="flex flex-wrap items-end gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          setFound(null);
          void run(async () => setFound(await lookAtOld(platform, address)));
        }}
      >
        <Field label={f.address[platform]} className="w-80 max-w-full">
          {(id) => (
            <input
              id={id}
              value={address}
              required
              spellCheck={false}
              autoCapitalize="off"
              placeholder={platform === 'vmware' ? 'vcenter.example.lan' : 'hyperv1.example.lan'}
              onChange={(e) => {
                setAddress(e.target.value);
                // Another host has another fingerprint.
                setFound(null);
                setError(null);
              }}
              className={inputClass}
            />
          )}
        </Field>
        <Button type="submit" variant={found ? 'secondary' : 'primary'} disabled={busy}>
          {busy && !found ? f.looking : f.look}
        </Button>
      </form>
      {found && (
        <form
          className="flex flex-col gap-4 border-l-4 border-accent-500 pl-4"
          onSubmit={(e) => {
            e.preventDefault();
            void run(async () => {
              const r = await readOldVms({ platform, address, proof: found.proof, user: user.trim(), password }); // prettier-ignore
              setPassword('');
              if ('csv' in r) onList(r.csv);
              else {
                setError(f.failed);
                setOutput(r.output);
              }
            });
          }}
        >
          {found.trusted ? (
            <p className="text-sm">{f.trusted}</p>
          ) : (
            <div className="flex flex-col gap-1.5">
              <p className="text-sm">{f.compare[platform]}</p>
              {platform === 'hyperv' && <Commands text={HOST_KEY} />}
              <p className="font-mono text-sm break-all">{found.fingerprint}</p>
            </div>
          )}
          <div className="flex flex-wrap items-end gap-3">
            <Field label={f.user[platform]} className="w-80 max-w-full">
              {(id) => (
                <input
                  id={id}
                  value={user}
                  required
                  spellCheck={false}
                  autoCapitalize="off"
                  autoComplete="off"
                  onChange={(e) => setUser(e.target.value)}
                  className={inputClass}
                />
              )}
            </Field>
            <Field label={f.password} className="w-56">
              {(id) => (
                <input
                  id={id}
                  type="password"
                  value={password}
                  required
                  autoComplete="off"
                  onChange={(e) => setPassword(e.target.value)}
                  className={inputClass}
                />
              )}
            </Field>
            <Button type="submit" variant="primary" disabled={busy}>
              {busy ? f.reading : found.trusted ? f.readTrusted : f.read}
            </Button>
          </div>
        </form>
      )}
      {error && (
        <p role="alert" className="text-sm text-red-700 dark:text-red-400">
          {error}
        </p>
      )}
      {output && (
        <pre className="max-h-60 overflow-auto rounded-md bg-slate-100 p-3 font-mono text-xs whitespace-pre-wrap dark:bg-slate-800/60">
          {output}
        </pre>
      )}
    </div>
  );
}
