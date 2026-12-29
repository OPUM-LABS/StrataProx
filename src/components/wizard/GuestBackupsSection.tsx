import { useMemo, useState } from 'react';
import { uncoveredGuests } from '../../engine/coverGuests.ts';
import { guestBackups } from '../../engine/backupServerView.ts';
import { formatTb } from '../../engine/cephCapacity.ts';
import { useDateLocale, useT } from '../../i18n/index.ts';
import { useProject } from '../../store/projectStore.ts';
import { CoverGuests } from '../operation/CoverGuests.tsx';
import { useLiveGuests } from '../operation/useLiveGuests.ts';
import { BackupNow } from './BackupNow.tsx';
import { Button } from '../ui/Button.tsx';
import { FormSection } from '../ui/FormSection.tsx';

const muted = 'text-xs text-slate-600 dark:text-slate-400';
const FIRST = 8;

/** The backups that are there, by guest, the biggest first: as Proxmox VE sees its storages. */
export function GuestBackupsSection() {
  const t = useT();
  const s = t.wizard.backup.stored;
  const dates = useDateLocale();
  const config = useProject((x) => x.config);
  const guests = useProject((x) => x.guests);
  const servers = useProject((x) => x.servers);
  const [all, setAll] = useState(false);
  const rows = useMemo(() => guestBackups(config, guests, servers), [config, guests, servers]);
  const live = useLiveGuests();
  const uncovered = useMemo(() => uncoveredGuests({ servers }), [servers]);
  if (!rows?.length)
    // Not one backup yet is no reason to say nothing about those no job will ever save.
    return uncovered.length > 0 ? (
      <FormSection id="guest-backups" title={s.title} question={s.question}>
        <CoverGuests guests={uncovered} />
      </FormSection>
    ) : null;
  const known = new Set(rows.map((r) => r.id));
  const without = live.filter((g) => !known.has(g.id));
  const several = new Set(rows.map((r) => r.storage)).size > 1;
  const gone = rows.filter((r) => r.gone);
  const sized = rows.some((r) => r.bytes !== null);
  return (
    <FormSection id="guest-backups" title={s.title} question={s.question}>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className={muted}>
            <tr className="border-b border-slate-200 dark:border-slate-800">
              <th scope="col" className="py-1.5 pr-3 font-medium">
                {s.guest}
              </th>
              {several && (
                <th scope="col" className="py-1.5 pr-3 font-medium">
                  {s.storage}
                </th>
              )}
              <th scope="col" className="py-1.5 pr-3 text-right font-medium">
                {s.size}
              </th>
              <th scope="col" className="py-1.5 pr-6 text-right font-medium">
                {s.count}
              </th>
              <th scope="col" className="py-1.5 pr-3 font-medium">
                {s.newest}
              </th>
              <th scope="col" className="py-1.5 font-medium">
                {s.checked}
              </th>
            </tr>
          </thead>
          <tbody>
            {(all ? rows : rows.slice(0, FIRST)).map((r) => (
              <tr
                key={`${r.storage}/${r.id}`}
                className="border-b border-slate-200 last:border-0 dark:border-slate-800"
              >
                <th scope="row" className="py-1.5 pr-3 font-medium">
                  {r.name || s.unknown} <span className={`font-normal ${muted}`}>{r.id}</span>
                  {r.gone && (
                    <span className="block text-xs font-normal text-amber-800 dark:text-amber-300">
                      {s.gone}
                    </span>
                  )}
                </th>
                {several && <td className="py-1.5 pr-3">{r.storage}</td>}
                <td className="py-1.5 pr-3 text-right font-mono">
                  {r.bytes === null ? '–' : t.common.num(formatTb(r.bytes / 1e12))}
                </td>
                <td className="py-1.5 pr-6 text-right font-mono">{r.count}</td>
                <td className="py-1.5 pr-3">
                  {new Date(r.newest * 1000).toLocaleDateString(dates)}
                </td>
                <td
                  className={`py-1.5 ${r.verified === false ? 'text-red-700 dark:text-red-400' : ''}`}
                >
                  {r.verified === null
                    ? r.pbs
                      ? s.notYet
                      : '–'
                    : r.verified
                      ? s.sound
                      : s.damaged}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {rows.length > FIRST && (
        <Button className="w-fit" aria-expanded={all} onClick={() => setAll(!all)}>
          {all ? s.fewer : s.showAll(rows.length)}
        </Button>
      )}
      {without.length > 0 && (
        <p className="border-l-4 border-red-600 pl-3 text-sm dark:border-red-500">
          {s.without(without.map((g) => `${g.name || g.id} (${g.id})`).join(', '))}
        </p>
      )}
      {uncovered.length > 0 && <CoverGuests guests={uncovered} />}
      <BackupNow />
      <p className={muted}>
        {sized ? (rows.some((r) => r.pbs) ? s.dedupNote : '') : s.noSizes}{' '}
        {gone.length > 0 && s.goneNote(gone.length)}
      </p>
    </FormSection>
  );
}
