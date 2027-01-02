// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useState } from 'react';
import { useT } from '../../i18n/index.ts';
import { readConnected } from '../../lib/readConnected.ts';
import { connectServer, readClusterWithPassword, ServiceFailure } from '../../lib/serviceApi.ts';
import type { CollectorText } from '../../store/takeReads.ts';
import { ServerLogin } from './ServerLogin.tsx';
import { StopRead } from './StopRead.tsx';

const muted = 'text-sm text-slate-600 dark:text-slate-400';

/**
 * A running cluster read by the self-hosted service with the address of one server and the root
 * password. `stays`: offers to stay connected, so that it can be read again without the
 * password; what is read then names its connection.
 */
export function ReadCluster({
  onLoad,
  stays = false,
}: {
  onLoad: (items: CollectorText[]) => void;
  stays?: boolean;
}) {
  const t = useT();
  const c = t.projects.importCluster;
  const [stay, setStay] = useState(stays);
  const [running, setRunning] = useState<{ name: string; server?: string } | null>(null);
  return (
    <div className="flex flex-col gap-3">
      <p className={muted}>{c.liveText}</p>
      <ServerLogin
        label={c.address}
        action={c.readCluster}
        more={running && <StopRead {...running} />}
        onSubmit={async ({ address, hostKey }, password) => {
          if (!stay) {
            setRunning({ name: address });
            const r = await readClusterWithPassword(address, hostKey, password).finally(() =>
              setRunning(null),
            );
            if ('output' in r) return r.output;
            onLoad([{ source: address, text: r.text }]);
            return null;
          }
          const made = await connectServer(address, hostKey, password);
          if ('output' in made) return made.output;
          setRunning({ name: address, server: made.id });
          const r = await readConnected(made.id).finally(() => setRunning(null));
          if (r === 'stopped') throw new ServiceFailure('stopped');
          if ('error' in r) {
            const { kinds } = t.service.reading;
            return r.error ? `${kinds[r.error.kind]} ${r.error.detail}`.trim() : kinds.failed;
          }
          onLoad([{ source: address, text: r.text, connection: made.id }]);
          return null;
        }}
      >
        {stays && (
          <label className="flex cursor-pointer items-start gap-2.5 text-sm">
            <input
              type="checkbox"
              className="mt-1 accent-accent-500"
              checked={stay}
              onChange={(e) => setStay(e.target.checked)}
            />
            <span>
              <span className="font-medium">{c.stay}</span>
              <span className={`block ${muted}`}>{stay ? c.stayText : c.onceText}</span>
            </span>
          </label>
        )}
        {!stays && <p className={muted}>{c.onceText}</p>}
      </ServerLogin>
    </div>
  );
}
