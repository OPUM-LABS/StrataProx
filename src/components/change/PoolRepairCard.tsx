// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { mayGoFirst } from './secondRepair.ts';
import { HardDrive, TriangleAlert } from 'lucide-react';
import { useId, useMemo, useState } from 'react';
import { isUseless } from '../../engine/guestCover.ts';
import { guestStorageIds } from '../../engine/guestList.ts';
import { allNodes } from '../../engine/networkRenderer.ts';
import { dataPools } from '../../engine/poolRepair.ts';
import { useT } from '../../i18n/index.ts';
import { toHash } from '../../lib/hashNav.ts';
import { currentReads } from '../../model/serverFacts.ts';
import { waitingChanges } from '../../lib/pausedChange.ts';
import { useProject } from '../../store/projectStore.ts';
import { useGuestCover } from '../operation/useGuestCover.ts';
import { Button } from '../ui/Button.tsx';
import { inputClass } from '../ui/Field.tsx';

/** A disk of a ZFS pool beside the system: what lies on it, and the way to its steps. */
export function PoolRepairCard({
  node,
  named: poolNamed,
  onStart,
}: {
  /** The server a link names, and its pool. */
  node?: number;
  named?: string | undefined;
  /** Runs the start, and shows the page from its top. */
  onStart: (start: () => void) => void;
}) {
  const servers = useProject((s) => s.servers);
  const start = useProject((s) => s.startRepair);
  const change = useProject((s) => s.change);
  const nodes = useProject((s) => s.change?.before ?? s.config);
  const pools = useMemo(() => dataPools(Object.values(currentReads(servers))), [servers]);
  const T = useT();
  const { poolRepair: t, paused, kinds, repairText, repairName, repairGoing } = T.projects.change;
  const { states } = T.storage.step.ssdWear;
  const [chosen, setChosen] = useState<string | null>(null);
  const heading = useId();
  const named = allNodes(nodes).find((n) => n.index === node)?.hostname;
  const pool = pools.find((p) => p.key === chosen) ?? pools.find((p) => p.host === named && p.name === poolNamed) ?? pools.find((p) => p.host === named) ?? pools[0]; // prettier-ignore
  const guests = useProject((s) => s.guests);
  /** What the read says is from before the repair. */
  const done = useProject((s) => {
    const at = pool && Object.values(currentReads(s.servers)).find((f) => f.host === pool.host)?.collectedAt; // prettier-ignore
    return at !== undefined && (s.history ?? []).some((h) => h.left === undefined && h.replaced?.kind === 'pool-disk' && h.replaced.host === pool!.host && Date.parse(h.finishedAt) > Date.parse(at)); // prettier-ignore
  });
  const cover = useGuestCover();
  const on = guests.filter(
    (g) => pool && guestStorageIds(g).some((id) => pool.storages.includes(id)),
  );
  const at = allNodes(nodes).find((n) => n.hostname === pool?.host)?.index;
  if (!pool || at === undefined) return null;
  /** A disk of this very pool is being replaced already, now or once the open repair is done. */
  const going = (change ? [change, ...waitingChanges(change).map((w) => w.change)] : []).find((c) => c.repair?.kind === 'pool-disk' && c.repair.node === at && c.repair.pool === pool.name); // prettier-ignore
  return (
    <li
      data-change-card="pool-disk"
      aria-labelledby={heading}
      className="flex min-w-0 flex-col gap-2 px-4 py-3"
    >
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <div className="flex min-w-0 flex-1 basis-64 items-start gap-3">
          <HardDrive
            aria-hidden
            className="mt-0.5 h-4 w-4 shrink-0 text-accent-700 dark:text-accent-400"
          />
          <div className="min-w-0">
            <h3 id={heading} className="text-sm font-semibold">
              {kinds['pool-disk']}
            </h3>
            <p className="text-sm text-slate-600 dark:text-slate-400">{repairText['pool-disk']}</p>
          </div>
        </div>
        <label className="max-w-full min-w-0 text-sm font-medium">
          <span className="sr-only">{t.which}</span>
          <select
            value={pool.key}
            onChange={(e) => setChosen(e.target.value)}
            className={`${inputClass} w-auto! max-w-full font-normal`}
          >
            {pools.map((p) => (
              <option key={p.key} value={p.key}>
                {t.option(p.name, p.host, p.well === false)}
              </option>
            ))}
          </select>
        </label>
        <Button
          aria-describedby={heading}
          disabled={going !== undefined}
          onClick={() =>
            mayGoFirst(change, paused) &&
            onStart(() =>
              start(repairName('pool-disk', pool.host, pool.name), {
                ...{ kind: 'pool-disk', node: at, pool: pool.name },
              }),
            )
          }
        >
          {repairName('pool-disk', pool.host, pool.name)}
        </Button>
      </div>
      {going && <p className="text-sm font-medium">{repairGoing(going.name)}</p>}
      {done && <p className="text-sm font-medium">{t.doneSince(pool.host)}</p>}
      {pool.well === false && (
        <p className="flex items-start gap-1.5 text-sm font-medium text-red-700 dark:text-red-400">
          <TriangleAlert aria-hidden className="mt-0.5 h-4 w-4 shrink-0" />
          {t.bad} {pool.spare ? t.spare(pool.spare) : t.noSpare}
        </p>
      )}
      {pool.suspects.length > 0 && (
        <div className="text-sm">
          <p>{t.suspects}</p>
          <ul className="mt-1 list-disc pl-5">
            {pool.suspects.map((d) => (
              <li key={d.name}>
                <span className="font-mono">{d.name}</span> · {t.serial(d.serial)} · {d.model} ·{' '}
                {states[d.state]}
              </li>
            ))}
          </ul>
        </div>
      )}
      {on.length > 0 && (
        <div className="text-sm">
          <p>{t.holds}</p>
          <ul className="mt-1 list-disc pl-5">
            {on.map((g) => {
              const c = cover?.find((x) => x.guest.id === g.id);
              const bad = c !== undefined && isUseless(c.worth);
              return (
                <li key={g.id}>
                  <a
                    href={toHash({ view: 'guests', guest: g.id })}
                    className="underline underline-offset-2"
                  >
                    {g.name || g.id} ({g.id})
                  </a>
                  {c && (
                    <span className={bad ? 'font-medium text-red-700 dark:text-red-400' : ''}>
                      {' '}
                      · {T.services.backup[c.worth]}
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </li>
  );
}
