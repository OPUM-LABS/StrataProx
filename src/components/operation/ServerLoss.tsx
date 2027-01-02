// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { formatTb } from '../../engine/cephCapacity.ts';
import { currentReads } from '../../model/serverFacts.ts';
import { dataPools } from '../../engine/poolRepair.ts';
import { useMemo, useState } from 'react';
import { guestCover } from '../../engine/guestCover.ts';
import {
  serverLoss,
  takeOverCommands,
  withoutRoom,
  type LostGuest,
} from '../../engine/serverLoss.ts';
import { livedOn } from '../../engine/deadServer.ts';
import { useT } from '../../i18n/index.ts';
import { toHash } from '../../lib/hashNav.ts';
import { useProject } from '../../store/projectStore.ts';
import { inputClass } from '../ui/Field.tsx';
import { Commands } from '../ui/Commands.tsx';
import { useNow } from './useOperation.ts';
import { useServerViews } from './useServerViews.ts';

const link =
  'font-medium text-accent-700 underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-accent-500 dark:text-accent-400';

/** Which guests of a server come back without it, by themselves or by hand, and which do not. */
export function ServerLoss({ node, commands = false }: { node: number; commands?: boolean }) {
  const t = useT().trouble.server;
  const { num } = useT().common;
  const config = useProject((s) => s.config);
  const guests = useProject((s) => s.guests);
  const views = useServerViews();
  const s = views.find((v) => v.node === node);
  const servers = useProject((x) => x.servers);
  const loss = useMemo(
    () => (s?.guests ? serverLoss(config, guests, livedOn(config, servers, node) ?? []) : null),
    [config, guests, s, servers, node],
  );
  const now = useNow();
  const change = useProject((x) => x.change);
  const cover = useMemo(
    () => guestCover(config, servers, now, { change, guests }),
    [config, servers, now, change, guests],
  );
  const to = views.find((v) => v.node !== node)?.host;
  if (!s) return null;
  if (!loss) return <p className="text-sm">{t.unread}</p>;
  const all = [...loss.stuck, ...loss.byHand, ...loss.again, ...loss.unclear, ...loss.off];
  /** Pools on its own disks that no VM is on: what else lies there is gone with it as well. */
  const pools = dataPools(Object.values(servers).filter((f) => f.host === s.host)).filter((p) => !loss.stuck.some((g) => g.on.some((id) => p.storages.includes(id)))); // prettier-ignore
  if (all.length + pools.length === 0) return <p className="text-sm">{t.nothing(s.host)}</p>;
  const names = (list: readonly LostGuest[]) =>
    list.map((g) => (g.on.length > 0 ? `${g.name} (${g.on.join(', ')})` : g.name)).join(', ');
  /** Nothing brings them back but their disks. */
  const bare = loss.stuck.filter((g) => cover?.find((c) => c.guest.id === g.id)?.worth === 'none');
  const saved = loss.stuck.filter((g) => !bare.includes(g));
  const tight = withoutRoom(saved, guests, currentReads(servers), s.host);
  const size = (gb: number) => num(formatTb(gb / 1000));
  const rows = [
    ['stuck', loss.stuck],
    ['byHand', loss.byHand],
    ['again', loss.again],
    ['unclear', loss.unclear],
    ['off', loss.off],
  ] as const;
  return (
    <div className="flex flex-col gap-2 text-sm">
      <dl className="flex flex-col gap-2">
        {rows
          .filter(([, list]) => list.length > 0)
          .map(([id, list]) => (
            <div key={id}>
              <dt
                className={
                  id === 'stuck' ? 'font-semibold text-red-700 dark:text-red-400' : 'font-semibold'
                }
              >
                {t.fate[id]}
              </dt>
              <dd className="wrap-anywhere">{names(list)}</dd>
            </div>
          ))}
        {pools.length > 0 && (
          <div>
            <dt className="font-semibold">{t.pools}</dt>
            <dd className="wrap-anywhere">{pools.map((p) => p.name).join(', ')}</dd>
          </div>
        )}
      </dl>
      {commands && loss.byHand.length > 0 && to && (
        <div>
          <p className="font-medium">{t.startThem(s.host, to)}</p>
          <Commands text={takeOverCommands(s.host, to, loss.byHand)} />
        </div>
      )}
      {commands && saved.length > 0 && (
        <div>
          <p>{t.stuckText(s.host)}</p>
          {tight.length > 0 && (
            <p className="mt-1 font-medium">
              {t.noRoom(
                tight.map((g) => `${g.name}, ${size(g.gb)}`).join('; '),
                size(tight[0]!.most),
              )}
            </p>
          )}
        </div>
      )}
      {commands && bare.length > 0 && <p className="font-medium">{t.stuckBare(names(bare))}</p>}
    </div>
  );
}

/** On the emergency page: first which server, then what that means and what to do for its guests. */
export function LostServer({ node: given }: { node?: number | undefined }) {
  const t = useT().trouble.server;
  const views = useServerViews();
  const [node, setNode] = useState<number | null>(given ?? null);
  const repair = useProject((s) => s.change?.repair);
  if (views.length < 2) return null;
  const host = views.find((v) => v.node === node)?.host;
  const replacing = repair?.kind === 'server' ? repair.node : null;
  return (
    <div
      data-lost-server
      className="flex flex-col gap-3 rounded-sm border border-slate-300 bg-white p-3 dark:border-slate-700 dark:bg-slate-950"
    >
      <label className="flex w-fit max-w-full flex-col gap-1 text-sm font-medium">
        {t.which}
        <select
          value={node ?? ''}
          onChange={(e) => setNode(e.target.value ? Number(e.target.value) : null)}
          className={`${inputClass} w-auto! font-normal`}
        >
          <option value="">{t.choose}</option>
          {views.map((v) => (
            <option key={v.node} value={v.node}>
              {v.host}
            </option>
          ))}
        </select>
      </label>
      {node !== null && host && (
        <>
          {replacing === node && (
            <p className="border-l-4 border-red-600 pl-3 text-sm font-medium">{t.replaced(host)}</p>
          )}
          <ServerLoss node={node} commands />
          <p className="flex flex-wrap gap-x-5 gap-y-1 text-sm">
            <a href={toHash({ view: 'servers', node })} className={link}>
              {t.page(host)}
            </a>
            <a
              href={toHash(replacing === node ? { view: 'change' } : { view: 'change', repair: { kind: 'server', node } })} // prettier-ignore
              className={link}
            >
              {replacing === node ? t.toChange : t.replace(host)}
            </a>
          </p>
        </>
      )}
    </div>
  );
}
