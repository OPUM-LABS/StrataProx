import { useId, useState } from 'react';
import { useT } from '../../i18n/index.ts';
import { readClusterWithPassword, scanServer, ServiceFailure } from '../../lib/serviceApi.ts';
import { Button } from '../ui/Button.tsx';
import { Commands } from '../ui/Commands.tsx';
import { inputClass } from '../ui/Field.tsx';
import type { CollectorText } from '../wizard/CollectorInput.tsx';

const muted = 'text-sm text-slate-600 dark:text-slate-400';

/**
 * A running cluster read once by the self-hosted service: the address of one server, its
 * fingerprint, and the root password, which is used for this one connection and kept nowhere.
 */
export function ReadCluster({ onLoad }: { onLoad: (items: CollectorText[]) => void }) {
  const t = useT();
  const c = t.projects.importCluster;
  const f = t.service.deploy.servers.fingerprint;
  const [address, setAddress] = useState('');
  const [found, setFound] = useState<{ hostKey: string; fingerprint: string } | null>(null);
  const [password, setPassword] = useState('');
  const [working, setWorking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [output, setOutput] = useState<string | null>(null);
  const addressId = useId();
  const passwordId = useId();

  const attempt = async (run: () => Promise<void>) => {
    setWorking(true);
    setError(null);
    try {
      await run();
    } catch (e) {
      setError(t.service.failures[e instanceof ServiceFailure ? e.code : 'offline']);
    } finally {
      setWorking(false);
    }
  };

  return (
    <div className="flex flex-col gap-3">
      <p className={muted}>{c.liveText}</p>
      <form
        className="flex flex-wrap items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void attempt(async () => {
            setFound(null);
            setOutput(null);
            setFound(await scanServer(address.trim()));
          });
        }}
      >
        <div className="flex flex-col gap-1">
          <label htmlFor={addressId} className="text-sm">
            {c.address}
          </label>
          <input
            id={addressId}
            value={address}
            onChange={(e) => {
              setAddress(e.target.value);
              setFound(null);
            }}
            spellCheck={false}
            className={`${inputClass} max-w-xs font-mono`}
          />
        </div>
        <Button type="submit" busy={working && !found} disabled={working || !address.trim()}>
          {c.showFingerprint}
        </Button>
      </form>
      {found && (
        <form
          className="flex flex-col gap-2 rounded-md border border-slate-200 p-3 dark:border-slate-800"
          onSubmit={(e) => {
            e.preventDefault();
            void attempt(async () => {
              try {
                const r = await readClusterWithPassword(address.trim(), found.hostKey, password);
                if ('text' in r) {
                  setOutput(null);
                  onLoad([{ source: address.trim(), text: r.text }]);
                } else setOutput(r.output);
              } finally {
                // Kept nowhere: not in the page either once it was used.
                setPassword('');
              }
            });
          }}
        >
          <p className="text-sm">{f.text}</p>
          <p className="font-mono text-sm break-all">{found.fingerprint}</p>
          <p className="text-sm">{f.where}</p>
          <Commands text="ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub" />
          <p className={muted}>{f.trust}</p>
          <div className="flex flex-wrap items-end gap-2">
            <div className="flex flex-col gap-1">
              <label htmlFor={passwordId} className="text-sm">
                {t.service.deploy.servers.password.label}
              </label>
              <input
                id={passwordId}
                type="password"
                autoComplete="off"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className={`${inputClass} max-w-xs`}
              />
            </div>
            <Button
              type="submit"
              variant="primary"
              busy={working}
              disabled={working || password === ''}
            >
              {c.readCluster}
            </Button>
          </div>
        </form>
      )}
      {error && (
        <p role="alert" className="text-sm text-red-700 dark:text-red-400">
          {error}
        </p>
      )}
      {output !== null && (
        <div role="alert" className="flex flex-col gap-1">
          <p className="text-sm text-red-700 dark:text-red-400">{c.readFailed}</p>
          <pre className="max-h-60 overflow-auto rounded-md bg-slate-100 px-3 py-2 font-mono text-[11px] dark:bg-slate-950">
            {output}
          </pre>
        </div>
      )}
    </div>
  );
}
