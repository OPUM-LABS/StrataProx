// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useState } from 'react';
import { useDateLocale, useT } from '../../i18n/index.ts';
import { endDeploymentOf, openDeploymentOf, ServiceFailure } from '../../lib/serviceApi.ts';
import type { DeploymentSummary } from '../../lib/serviceTypes.ts';
import { Banner } from '../ui/Banner.tsx';
import { Button } from '../ui/Button.tsx';
import { inputClass } from '../ui/Field.tsx';

/**
 * Deployments whose project is gone (deleted, or from before the service kept the projects):
 * nothing of them shows in a project, so they are ended here (PLAN.md v2.0 item 5).
 */
export function OrphanDeployments({
  orphans,
  onChanged,
}: {
  orphans: DeploymentSummary[];
  onChanged: () => void;
}) {
  const t = useT().projects.deployments;
  const failures = useT().service.failures;
  const dates = useDateLocale();
  const [message, setMessage] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [passphrase, setPassphrase] = useState<Record<string, string>>({});

  type Said = { tone: 'success' | 'error'; text: string } | null;
  const run = (id: string, work: () => Promise<Said>) => {
    setBusy(id);
    setMessage(null);
    work()
      .then(
        (said) => said && setMessage(said),
        (e: unknown) =>
          setMessage({
            tone: 'error',
            text: failures[e instanceof ServiceFailure ? e.code : 'offline'],
          }),
      )
      .finally(() => {
        setBusy(null);
        onChanged();
      });
  };
  const end = (d: DeploymentSummary, force: boolean) =>
    window.confirm(t.confirm(d.project)) &&
    run(d.projectId, async () => {
      const left = await endDeploymentOf(d.projectId, force);
      // Ended without them, the deployment is gone: the servers left only keep the key.
      if (left.length === 0) return { tone: 'success', text: t.ended(d.project) };
      return force
        ? { tone: 'success', text: t.endedWithout(d.project, left.join(', ')) }
        : { tone: 'error', text: t.left(left.join(', ')) };
    });

  // The last one ended: its result still shows.
  if (orphans.length === 0 && !message) return null;
  return (
    <section className="flex flex-col gap-3 border-t border-slate-200 pt-4 text-sm dark:border-slate-800">
      <h2 className="font-medium">{t.title}</h2>
      <p className="text-slate-600 dark:text-slate-400">{t.intro}</p>
      {message && <Banner tone={message.tone} title={message.text} />}
      <ul className="flex flex-col divide-y divide-slate-200 dark:divide-slate-800">
        {orphans.map((d) => (
          <li key={d.projectId} className="flex flex-col gap-2 py-3">
            <p className="font-medium">
              {t.started(
                d.project,
                new Date(d.createdAt).toLocaleString(dates, {
                  dateStyle: 'medium',
                  timeStyle: 'short',
                }),
              )}
            </p>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              {t.servers(d.hosts.join(', '))}
              {d.running > 0 && ` ${t.running(d.running)}`}
            </p>
            <div className="flex flex-wrap items-end gap-2">
              {!d.open && (
                <>
                  <input
                    type="password"
                    autoComplete="off"
                    aria-label={t.passphrase}
                    placeholder={t.passphrase}
                    className={`${inputClass} w-56!`}
                    value={passphrase[d.projectId] ?? ''}
                    onChange={(e) =>
                      setPassphrase((p) => ({ ...p, [d.projectId]: e.target.value }))
                    }
                  />
                  <Button
                    disabled={busy !== null || !passphrase[d.projectId]}
                    onClick={() =>
                      run(d.projectId, async () => {
                        await openDeploymentOf(d.projectId, passphrase[d.projectId] ?? '');
                        return null;
                      })
                    }
                  >
                    {t.unlock}
                  </Button>
                </>
              )}
              {d.open && (
                <Button variant="danger" disabled={busy !== null} onClick={() => end(d, false)}>
                  {t.end}
                </Button>
              )}
              <Button variant="ghost" disabled={busy !== null} onClick={() => end(d, true)}>
                {d.open ? t.force : t.forget}
              </Button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
