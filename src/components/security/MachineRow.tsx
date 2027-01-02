// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import {
  Box,
  BrickWall,
  Computer,
  HardDrive,
  Monitor,
  Package,
  Router,
  Server,
} from 'lucide-react';
import { attackedHoles, canBeRepaired, isWhole } from '../../engine/securitySummary.ts';
import { useDateLocale, useT } from '../../i18n/index.ts';
import { toHash } from '../../lib/hashNav.ts';
import type { CheckedMachine, Finding } from '../../model/securityFacts.ts';
import { Commands } from '../ui/Commands.tsx';
import { InlineCode } from '../ui/InlineCode.tsx';
import { Holes } from './Holes.tsx';

const chip = 'rounded px-1.5 py-0.5 text-xs font-medium whitespace-nowrap';

/** What to run for the updates of a machine; the servers have a guide of their own. */
function commandOf(m: CheckedMachine): string | null {
  if (m.kind === 'server' || m.kind === 'app' || m.nas || m.firewall) return null;
  const from = m.findings[0]?.from ?? 'debian';
  const update =
    from === 'alpine'
      ? "sh -c 'apk update && apk upgrade'"
      : ['almalinux', 'rocky', 'rhel', 'fedora'].includes(from)
        ? 'dnf upgrade --refresh'
        : from === 'suse' || from === 'opensuse'
          ? // Tumbleweed has no single updates: it moves on as a whole.
            `zypper ${/Tumbleweed/.test(m.system) ? 'dup' : 'update'}`
          : "sh -c 'apt-get update && apt-get dist-upgrade'";
  // Nobody gets into a VM from its server.
  return m.kind === 'vm' || m.kind === 'device'
    ? update.replace(/^sh -c '(.*)'$/, '$1')
    : `pct exec ${m.id} -- ${update}`;
}

/** One machine: how it stands, and unfolded every package with its holes. */
export function MachineRow({ machine: m, open }: { machine: CheckedMachine; open?: boolean }) {
  const T = useT();
  const t = T.security;
  const dates = useDateLocale();
  const attacked = attackedHoles(m).length;
  const repair = m.findings.filter(canBeRepaired);
  const waiting = m.findings.filter((f) => !canBeRepaired(f));
  const n = T.security.devices.nas;
  const w = T.security.devices.firewall;
  const Icon = m.nas
    ? HardDrive
    : m.firewall === 'unifi'
      ? Router
      : m.firewall
        ? BrickWall
        : { server: Server, container: Box, vm: Monitor, app: Package, device: Computer }[m.kind];
  const command = repair.some((f) => f.state === 'update') ? commandOf(m) : null;
  return (
    <details open={open} className="group">
      <summary className="flex cursor-pointer flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-accent-500 dark:hover:bg-slate-800">
        <span className="flex min-w-48 flex-1 flex-wrap items-center gap-x-2 text-sm font-medium break-words">
          <Icon className="h-4 w-4 shrink-0" aria-hidden />
          {m.name}
          {(m.kind === 'app' || m.id !== undefined) && (
            <span className="font-mono text-xs font-normal text-slate-600 dark:text-slate-400">
              {m.kind === 'app' ? t.app.in(m.image ?? '', m.inside || m.node) : m.id}
            </span>
          )}
        </span>
        <span className="min-w-24 text-xs text-slate-600 dark:text-slate-400">{m.system}</span>
        <span className="flex flex-wrap gap-1.5">
          {attacked > 0 && (
            <span className={`${chip} bg-red-500/10 text-red-700 dark:text-red-300`}>
              {t.chip.attacked(attacked)}
            </span>
          )}
          {repair.length > 0 && (
            <span className={`${chip} bg-amber-500/10 text-amber-800 dark:text-amber-300`}>
              {t.chip.repair(repair.length)}
            </span>
          )}
          {m.newest && repair.length === 0 && (
            <span className={`${chip} bg-amber-500/10 text-amber-800 dark:text-amber-300`}>
              {t.chip.newest}
            </span>
          )}
          {waiting.length > 0 && (
            <span className={`${chip} bg-blue-500/10 text-blue-700 dark:text-blue-300`}>
              {t.chip.waiting(waiting.length)}
            </span>
          )}
          {(m.stale?.length ?? 0) > 0 && (
            <span className={`${chip} bg-amber-500/10 text-amber-800 dark:text-amber-300`}>
              {t.chip.stale(m.stale!.length)}
            </span>
          )}
          {!isWhole(m) && (
            <span className={`${chip} bg-slate-500/10 text-slate-700 dark:text-slate-300`}>
              {m.unknown ? t.chip.unknown : t.chip.partly}
            </span>
          )}
          {isWhole(m) && m.findings.length === 0 && !m.stale?.length && !m.newest && (
            <span className={`${chip} bg-emerald-500/10 text-emerald-800 dark:text-emerald-300`}>
              {t.chip.none}
            </span>
          )}
        </span>
      </summary>
      <div className="flex flex-col gap-3 px-4 pt-1 pb-4 sm:pl-10">
        {m.unknown ? (
          <p className="text-sm">{t.unknown[m.unknown](m.system || m.name)}</p>
        ) : (
          <p className="text-xs text-slate-600 dark:text-slate-400">
            {m.nas
              ? n.checked(m.checked - 1)
              : m.firewall && m.checked === 1
                ? m.noList
                  ? w.checkedReports
                  : w.checked
                : t.checked(m.checked)}
            {m.minor > 0 && ` ${(m.nas ? n.minor : t.minor)(m.minor)}`}
            {m.onlyFixed && ` ${t.onlyFixed}`}
            {m.kind === 'app' && ` ${t.app.only}`}
          </p>
        )}
        {m.quietSince !== undefined && !m.unknown && (
          <p className="text-sm text-amber-800 dark:text-amber-300">
            {(m.firewall ? w : n).quiet(
              m.quietSince &&
                new Date(m.quietSince).toLocaleDateString(dates, {
                  dateStyle: 'medium',
                  timeZone: 'UTC',
                }),
            )}
          </p>
        )}
        {m.noApps && !m.unknown && (
          <p className="text-sm text-amber-800 dark:text-amber-300">
            {m.firewall === 'unifi' ? w.apps : m.firewall ? w.noPackages : n.noApps}
          </p>
        )}
        {m.noBase && !m.noApps && !m.unknown && (
          <p className="text-sm text-amber-800 dark:text-amber-300">{w.noBase}</p>
        )}
        {m.noList && !m.unknown && (
          <p className="text-sm text-amber-800 dark:text-amber-300">{w.noList}</p>
        )}
        {m.newest && !m.unknown && (
          <p className="text-sm font-medium">
            {w.newest(m.newest)}
            {m.firewall === 'unifi' && <span className="font-normal"> {w.staged}</span>}
          </p>
        )}
        {m.firewall && (repair.length > 0 || m.newest) && (
          <p className="text-sm">
            <InlineCode text={w.update[m.firewall]} />
          </p>
        )}
        {m.firewall === 'pfsense' && waiting.some((f) => f.from === 'pfsense') && (
          <p className="text-sm">
            <InlineCode text={w.patches} />
          </p>
        )}
        {m.nas && repair.length > 0 && (
          <p className="text-sm">
            <InlineCode text={n.update[m.nas]} />
          </p>
        )}
        {m.cut && !m.unknown && (
          <p className="text-sm text-amber-800 dark:text-amber-300">{t.cut}</p>
        )}
        {m.noAdvisories && !m.unknown && (
          <p className="text-sm text-amber-800 dark:text-amber-300">{t.noAdvisories}</p>
        )}
        {m.ended && !m.unknown && (
          <p className="text-sm text-amber-800 dark:text-amber-300">
            {t.ended(
              m.system,
              new Date(m.ended).toLocaleDateString(dates, { dateStyle: 'medium' }),
            )}
          </p>
        )}
        {m.kind === 'app' && repair.length > 0 && (
          <p className="text-sm">
            <InlineCode text={t.app.update} />
          </p>
        )}
        {command && (
          <div>
            <p className="mb-1 text-sm">{m.kind === 'vm' ? t.updateInside : t.updateIt(m.node)}</p>
            <Commands text={command} />
          </div>
        )}
        {m.kind === 'server' && repair.some((f) => f.state !== 'restart') && (
          <p className="text-sm">
            <a
              className="font-medium text-accent-700 underline underline-offset-2 dark:text-accent-400"
              href={toHash({ view: 'updates' })}
            >
              {t.updateServers}
            </a>
          </p>
        )}
        {m.findings.length > 0 && <Findings findings={m.findings} />}
        {m.elsewhere.length > 0 && (
          <p className="text-xs break-words text-slate-600 dark:text-slate-400">
            {(m.nas ? n : m.firewall ? w : t).elsewhere(m.elsewhere.length)}{' '}
            {m.elsewhere.slice(0, 20).join(', ')}
            {m.elsewhere.length > 20 && ' …'}
          </p>
        )}
        {m.docker && <p className="text-xs text-slate-600 dark:text-slate-400">{t.docker}</p>}
        {m.id !== undefined && (
          <p className="text-xs">
            <a
              className="underline underline-offset-2"
              href={toHash({ view: 'guests', guest: m.id })}
            >
              {t.toGuest}
            </a>
          </p>
        )}
      </div>
    </details>
  );
}

function Findings({ findings }: { findings: Finding[] }) {
  const t = useT().security;
  const head = 'px-2 py-1.5 text-left text-xs font-medium';
  // On a phone the cells lie below each other: the holes would be out of sight otherwise.
  const cell = 'px-2 py-2 align-top max-sm:block max-sm:py-1';
  return (
    <div className="relative overflow-x-auto bg-white dark:bg-slate-900 rounded-sm border border-slate-200 dark:border-slate-800">
      <table className="w-full text-sm max-sm:block">
        <thead className="border-b max-sm:sr-only border-slate-200 text-slate-600 dark:border-slate-800 dark:text-slate-400">
          <tr>
            <th scope="col" className={head}>
              {t.col.package}
            </th>
            <th scope="col" className={head}>
              {t.col.what}
            </th>
            <th scope="col" className={head}>
              {t.col.holes}
            </th>
          </tr>
        </thead>
        <tbody className="max-sm:block divide-y divide-slate-200 dark:divide-slate-800">
          {findings.map((f) => (
            <tr
              key={`${f.from} ${f.package} ${f.installed} ${f.state}`}
              className="max-sm:block max-sm:py-1.5"
            >
              <th scope="row" className={`${cell} min-w-32 text-left font-medium break-words`}>
                {f.package}
                <span className="block font-mono text-xs font-normal [overflow-wrap:anywhere] text-slate-600 dark:text-slate-400">
                  {f.installed}
                </span>
              </th>
              <td className={`${cell} min-w-40`}>
                <span className={f.state === 'waiting' ? '' : 'text-amber-800 dark:text-amber-300'}>
                  {t.state[f.state]}
                </span>
                {f.fixed && (
                  <span className="block font-mono text-xs [overflow-wrap:anywhere] text-slate-600 dark:text-slate-400">
                    {t.from(f.fixed)}
                  </span>
                )}
              </td>
              <td className={`${cell} min-w-64`}>
                <Holes holes={f.holes} of={f} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
