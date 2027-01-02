// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useFromTab } from '../../store/taken.ts';
import { useNotice } from '../../store/notice.ts';
import { customerLabel } from '../../lib/rightsText.ts';
import { useAccess } from '../../store/access.ts';
import { useEffect, useState } from 'react';
import { useDateLocale, useT } from '../../i18n/index.ts';
import type { DeletedProject } from '../../lib/serviceTypes.ts';
import { deletedProjects, serviceProjects } from '../../store/serviceProjects.ts';
import { Banner } from '../ui/Banner.tsx';
import { Button } from '../ui/Button.tsx';

/** Projects the self-hosted service still keeps after they were deleted. */
export function DeletedProjects() {
  const t = useT().projects.versions;
  const dates = useDateLocale();
  const all = useT();
  const { customers } = useAccess();
  const whose = (id?: string) => {
    const c = customers.length > 1 ? customers.find((x) => x.id === id) : undefined;
    return c ? customerLabel(c, all) : '';
  };
  const [deleted, setDeleted] = useState<DeletedProject[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let gone = false;
    void (async () => {
      try {
        // A project deleted just now is sent first.
        await serviceProjects()?.pass();
        const list = await deletedProjects();
        if (!gone) setDeleted(list);
      } catch {
        if (!gone) setFailed(true);
      }
    })();
    return () => {
      gone = true;
    };
  }, []);
  const say = useNotice((s) => s.say);
  const lost = useFromTab();
  const [gone] = useState(() => lost?.what === 'deleted' || undefined);
  const back = async (d: DeletedProject) => {
    setBusy(d.key);
    setFailed(false);
    try {
      // The list of projects grows by it, which draws this part anew.
      await serviceProjects()!.undelete(d.key);
      say(t.broughtBack(d.name));
    } catch {
      setFailed(true);
    } finally {
      setBusy(null);
    }
  };
  return (
    <details
      data-part="deleted"
      // Whoever comes from the notice that one is gone looks for it here.
      open={gone}
      className="border-t border-slate-200 pt-4 text-sm dark:border-slate-800"
    >
      <summary className="cursor-pointer font-medium">
        {t.deletedTitle}
        {deleted && deleted.length > 0 && ` (${deleted.length})`}
      </summary>
      <div className="mt-2 flex flex-col gap-2">
        {failed && <Banner tone="error" title={t.unreachable} />}
        {!failed && deleted === null && <p>{t.loading}</p>}
        {deleted?.length === 0 && <p>{t.noneDeleted}</p>}
        <ul className="flex flex-col divide-y divide-slate-200 dark:divide-slate-800">
          {deleted?.map((d) => (
            <li key={d.key} className="flex flex-wrap items-center gap-2 py-2">
              <span className="min-w-0 flex-1">
                <span className="block font-medium wrap-anywhere">{d.name}</span>
                {/* Two of one name are told apart by these. */}
                {(d.number || whose(d.customer)) && (
                  <span className="block text-xs">
                    {[whose(d.customer), d.number].filter(Boolean).join(' · ')}
                  </span>
                )}
                <span className="block text-xs text-slate-600 dark:text-slate-400">
                  {t.deletedAt(
                    new Date(d.deletedAt).toLocaleString(dates, {
                      dateStyle: 'medium',
                      timeStyle: 'short',
                    }),
                  )}
                </span>
              </span>
              <Button busy={busy === d.key} disabled={busy !== null} onClick={() => void back(d)}>
                {t.bringBack}
                <span className="sr-only">: {d.name}</span>
              </Button>
            </li>
          ))}
        </ul>
      </div>
    </details>
  );
}
