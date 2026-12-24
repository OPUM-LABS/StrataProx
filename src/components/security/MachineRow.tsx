import { Box, Monitor, Package, Server } from 'lucide-react';
import { attackedHoles, canBeRepaired } from '../../engine/securitySummary.ts';
import { useDateLocale, useT } from '../../i18n/index.ts';
import { toHash } from '../../lib/hashNav.ts';
import type { CheckedMachine, Finding } from '../../model/securityFacts.ts';
import { Commands } from '../ui/Commands.tsx';
import { InlineCode } from '../ui/InlineCode.tsx';
import { Holes } from './Holes.tsx';

const chip = 'rounded px-1.5 py-0.5 text-xs font-medium whitespace-nowrap';

/** What to run for the updates of a machine; the servers have a guide of their own. */
function commandOf(m: CheckedMachine): string | null {
  if (m.kind === 'server' || m.kind === 'app') return null;
  const from = m.findings[0]?.from;
  const update =
    from === 'alpine'
      ? "sh -c 'apk update && apk upgrade'"
      : from === 'almalinux' || from === 'rocky'
        ? 'dnf upgrade --refresh'
        : "sh -c 'apt-get update && apt-get dist-upgrade'";
  // Nobody gets into a VM from its server.
  return m.kind === 'vm' ? update.replace(/^sh -c '(.*)'$/, '$1') : `pct exec ${m.id} -- ${update}`;
}

/** One machine: how it stands, and unfolded every package with its holes. */
export function MachineRow({ machine: m, open }: { machine: CheckedMachine; open?: boolean }) {
  const T = useT();
  const t = T.security;
  const dates = useDateLocale();
  const attacked = attackedHoles(m).length;
  const repair = m.findings.filter(canBeRepaired);
  const waiting = m.findings.filter((f) => !canBeRepaired(f));
  const Icon = { server: Server, container: Box, vm: Monitor, app: Package }[m.kind];
  const command = repair.some((f) => f.state === 'update') ? commandOf(m) : null;
  return (
    <details open={open} className="group">
      <summary className="flex cursor-pointer flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-accent-500 dark:hover:bg-slate-900">
        <span className="flex min-w-48 flex-1 items-center gap-2 text-sm font-medium break-all">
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
          {m.unknown && (
            <span className={`${chip} bg-slate-500/10 text-slate-700 dark:text-slate-300`}>
              {t.chip.unknown}
            </span>
          )}
          {!m.unknown && m.findings.length === 0 && !m.stale?.length && (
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
            {t.checked(m.checked)}
            {m.minor > 0 && ` ${t.minor(m.minor)}`}
            {m.onlyFixed && ` ${t.onlyFixed}`}
            {m.kind === 'app' && ` ${t.app.only}`}
          </p>
        )}
        {m.ended && !m.unknown && (
          <p className="text-sm text-amber-800 dark:text-amber-300">
            {t.ended(m.system, new Date(m.ended).toLocaleDateString(dates))}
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
            {t.elsewhere(m.elsewhere.length)} {m.elsewhere.slice(0, 20).join(', ')}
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
  const cell = 'px-2 py-2 align-top';
  return (
    <div className="relative overflow-x-auto rounded-sm border border-slate-200 dark:border-slate-800">
      <table className="w-full text-sm">
        <thead className="border-b border-slate-200 text-slate-600 dark:border-slate-800 dark:text-slate-400">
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
        <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
          {findings.map((f) => (
            <tr key={`${f.from} ${f.package} ${f.installed} ${f.state}`}>
              <th scope="row" className={`${cell} min-w-32 text-left font-medium break-words`}>
                {f.package}
                <span className="block font-mono text-xs font-normal break-all text-slate-600 dark:text-slate-400">
                  {f.installed}
                </span>
              </th>
              <td className={`${cell} min-w-40`}>
                <span className={f.state === 'waiting' ? '' : 'text-amber-800 dark:text-amber-300'}>
                  {t.state[f.state]}
                </span>
                {f.fixed && (
                  <span className="block font-mono text-xs break-all text-slate-600 dark:text-slate-400">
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
