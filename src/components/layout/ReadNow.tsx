// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { Plug, RefreshCw } from 'lucide-react';
import { useState } from 'react';
import { useT } from '../../i18n/index.ts';
import type { Route } from '../../lib/hashNav.ts';
import { readOverSsh, readsServers } from '../../lib/serverState.ts';
import { goToPart } from '../../lib/places.ts';
import { ServiceFailure, startRead } from '../../lib/serviceApi.ts';
import { showActivity } from '../../store/activity.ts';
import { refreshConnections, useConnections } from '../../store/connections.ts';
import { useProject } from '../../store/projectStore.ts';
import { openReadWindow } from '../../store/readWindow.ts';
import { ReadLine } from '../service/ReadLine.tsx';
import { useSettingUp } from '../service/useSettingUp.ts';
import { useInto } from '../service/useInto.ts';
import { Button } from '../ui/Button.tsx';

/** Reading what the open project is connected to, from every page. */
export function ReadNow({ view }: { view: Route['view'] }) {
  const T = useT();
  const t = T.service.reads;
  const r = T.service.reading;
  const usual = useInto();
  // During the deployment it is about what was set up, not about the design any more.
  const into = view === 'output' ? 'state' : usual;
  const devices = useProject((s) => s.devices);
  const { state } = useConnections();
  // Servers without Proxmox VE cannot be read, also while StrataProx installs them.
  const installed = useProject((s) => readsServers(s.config, readOverSsh(s.servers)));
  // While it sets them up, StrataProx reads them by itself, whenever a step needs it.
  const readable = useSettingUp() === false && installed;
  const [error, setError] = useState<ServiceFailure['code'] | null>(null);
  // One that was typed in cannot be read.
  const machines = (devices ?? []).flatMap((d) => state?.servers.filter((s) => s.id === d.connection && !s.manual) ?? []); // prettier-ignore
  const busy = machines.some((s) => s.reading);
  const readAll = async () => {
    setError(null);
    try {
      for (const s of machines) if (!s.reading) await startRead(s.id, []);
    } catch (e) {
      setError(e instanceof ServiceFailure ? e.code : 'offline');
    }
    await refreshConnections();
  };
  const link =
    'cursor-pointer font-medium text-accent-700 underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-accent-500 dark:text-accent-400';
  if (!readable && machines.length === 0) return null;
  return (
    <div className="mt-3 flex flex-col gap-3 rounded-md bg-slate-100 p-3 text-sm dark:bg-slate-800/60">
      {readable && (
        <div>
          <h3 className="mb-1 font-semibold">{t.servers}</h3>
          <ReadLine into={into} told />
        </div>
      )}
      {machines.length > 0 && (
        <div>
          <h3 className="mb-1 font-semibold">{t.devices(machines.length)}</h3>
          <Button
            disabled={busy}
            icon={<RefreshCw className={`h-4 w-4 ${busy ? 'animate-spin motion-reduce:animate-none' : ''}`} aria-hidden />} // prettier-ignore
            onClick={() => void readAll()}
          >
            <span aria-live="polite">{busy ? r.running : r.again}</span>
          </Button>
          {error && (
            <p role="alert" className="mt-1 text-red-700 dark:text-red-400">
              {T.service.failures[error]}
            </p>
          )}
        </div>
      )}
      <p className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <button type="button" className={link} onClick={() => openReadWindow(into)}>
          {t.other}
        </button>
        <button
          type="button"
          className={`inline-flex items-center gap-1 ${link}`}
          onClick={() => { showActivity(false); goToPart('connected-servers'); }} // prettier-ignore
        >
          <Plug className="h-3.5 w-3.5" aria-hidden />
          {t.connections}
        </button>
      </p>
    </div>
  );
}
