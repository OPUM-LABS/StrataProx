// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useId, useState, type ReactNode } from 'react';
import { useT } from '../../i18n/index.ts';
import { scanServer, ServiceFailure } from '../../lib/serviceApi.ts';
import { Button } from '../ui/Button.tsx';
import { Commands } from '../ui/Commands.tsx';
import { inputClass } from '../ui/Field.tsx';
import { PasswordForm } from './PasswordForm.tsx';

export interface FoundServer {
  address: string;
  /** The one whose fingerprint is shown to compare. */
  hostKey: string;
}

/** The way to a server: its address, its fingerprint to compare, then the root password. */
export function ServerLogin({
  label,
  hint,
  action,
  onSubmit,
  children,
  otherwise,
  instead,
  start = '',
  password,
  wrong,
  more,
}: {
  /** Of the address. */
  label: string;
  hint?: string;
  action: string;
  onSubmit: (server: FoundServer, password: string) => Promise<string | null>;
  /** Above the password. */
  children?: ReactNode;
  /** Another way than the password, once the server answered. */
  otherwise?: (server: FoundServer) => ReactNode;
  /** In place of the password, below the fingerprint. */
  instead?: (server: FoundServer) => ReactNode;
  /** The address, when it is known. */
  start?: string;
  /** As in the form for the password. */
  password?: string;
  wrong?: string;
  /** Beside its button. */
  more?: ReactNode;
}) {
  const t = useT();
  const c = t.projects.importCluster;
  const f = t.service.deploy.servers.fingerprint;
  const [address, setAddress] = useState(start);
  const [found, setFound] = useState<(FoundServer & { fingerprint: string }) | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const id = useId();
  const look = async () => {
    setBusy(true);
    setError(null);
    setFound(null);
    try {
      const at = address.trim();
      setFound({ address: at, ...(await scanServer(at)) });
    } catch (e) {
      setError(t.service.failures[e instanceof ServiceFailure ? e.code : 'offline']);
    } finally {
      setBusy(false);
    }
  };
  const proof = found && (
    <div className="flex flex-col gap-2">
      <p className="text-sm">{f.text}</p>
      <p className="font-mono text-sm break-all">{found.fingerprint}</p>
      <p className="text-sm">{t.service.reading.compareOn}</p>
      <Commands text="ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub" />
      <p className="text-sm text-slate-600 dark:text-slate-400">{f.trust}</p>
    </div>
  );
  return (
    <div className="flex flex-col gap-3">
      <form
        className="flex flex-col gap-1"
        onSubmit={(e) => {
          e.preventDefault();
          void look();
        }}
      >
        <label htmlFor={id} className="text-sm">
          {label}
        </label>
        <div className="flex flex-wrap gap-2">
          <input
            id={id}
            aria-describedby={hint && `${id}-hint`}
            value={address}
            onChange={(e) => {
              setAddress(e.target.value);
              setFound(null);
            }}
            spellCheck={false}
            autoCapitalize="off"
            className={`${inputClass} max-w-xs font-mono`}
          />
          <Button type="submit" busy={busy} disabled={busy || !address.trim()}>
            {c.showFingerprint}
          </Button>
        </div>
        {hint && (
          <p id={`${id}-hint`} className="text-xs text-slate-600 dark:text-slate-400">
            {hint}
          </p>
        )}
      </form>
      {error && (
        <p role="alert" className="text-sm text-red-700 dark:text-red-400">
          {error}
        </p>
      )}
      {found && (
        <div className="flex flex-col gap-3 bg-white dark:bg-slate-900 rounded-md border border-slate-200 p-3 dark:border-slate-800">
          {instead ? (
            <>
              {proof}
              {instead(found)}
            </>
          ) : (
            <PasswordForm
              action={action}
              onSubmit={(given) => onSubmit(found, given)}
              {...(password ? { label: password } : {})}
              {...(wrong ? { wrong } : {})}
              more={more}
            >
              {proof}
              {children}
            </PasswordForm>
          )}
          {otherwise?.(found)}
        </div>
      )}
    </div>
  );
}
