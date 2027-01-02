// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useEffect, useState } from 'react';
import { useT } from '../../i18n/index.ts';
import { makeBackup } from '../../lib/backupApi.ts';
import { BACKUP_PARTS, type BackupPart } from '../../lib/backupTypes.ts';
import { customers as customerList } from '../../lib/customerApi.ts';
import { customerLabel } from '../../lib/rightsText.ts';
import type { CustomerState } from '../../lib/serviceTypes.ts';
import { Button } from '../ui/Button.tsx';
import { Segmented } from '../ui/Segmented.tsx';
import type { Act } from './useBackup.tsx';

const check = 'mt-0.5 h-4 w-4 shrink-0 cursor-pointer accent-accent-500';

/** A backup by hand: everything, or single parts, customers and projects. */
export function MakeForm({
  act,
  onDone,
  onCancel,
}: {
  act: Act;
  onDone: (name: string) => void;
  onCancel: () => void;
}) {
  const T = useT();
  const t = T.selfBackup.make;
  const { parts: names } = T.selfBackup;
  const [some, setSome] = useState<'all' | 'some'>('all');
  const [parts, setParts] = useState<ReadonlySet<BackupPart>>(new Set(['projects', 'connections']));
  const [which, setWhich] = useState<'every' | 'chosen'>('every');
  const [projects, setProjects] = useState<ReadonlySet<string>>(new Set());
  const [list, setList] = useState<CustomerState[]>([]);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let gone = false;
    customerList().then(
      (l) => !gone && setList(l),
      // Then it is every project or none.
      () => undefined,
    );
    return () => {
      gone = true;
    };
  }, []);
  const chosen = some === 'some' && which === 'chosen' && parts.has('projects');
  const ready = some === 'all' || (parts.size > 0 && (!chosen || projects.size > 0));
  const toggle = <V,>(set: ReadonlySet<V>, values: readonly V[], on: boolean): Set<V> => {
    const next = new Set(set);
    for (const v of values) if (on) next.add(v);
    else next.delete(v); // prettier-ignore
    return next;
  };
  const withProjects = list.filter((c) => c.projects.length > 0);
  return (
    <form
      className="flex flex-col gap-4 rounded-md border border-slate-300 bg-white p-4 dark:border-slate-700 dark:bg-slate-900"
      onSubmit={(e) => {
        e.preventDefault();
        if (!ready) return;
        setBusy(true);
        let name = '';
        void act(async () => {
          const all = some === 'all';
          name = (await makeBackup(all ? BACKUP_PARTS : BACKUP_PARTS.filter((p) => parts.has(p)), all || !chosen ? null : [...projects])).name; // prettier-ignore
        })
          .then((ok) => ok && onDone(name))
          .finally(() => setBusy(false));
      }}
    >
      <Segmented
        label={t.what}
        variant="cards"
        columns={2}
        value={some}
        onChange={setSome}
        options={[
          { value: 'all', label: t.all, description: t.allText },
          { value: 'some', label: t.some, description: t.someText },
        ]}
      />
      {some === 'some' && (
        <ul className="grid gap-x-8 gap-y-2.5 sm:grid-cols-2">
          {BACKUP_PARTS.map((p) => (
            <li key={p}>
              <label className="flex cursor-pointer items-start gap-2.5 text-sm">
                <input
                  type="checkbox"
                  className={check}
                  checked={parts.has(p)}
                  onChange={(e) => setParts(toggle(parts, [p], e.target.checked))}
                />
                <span>
                  <span className="font-medium">{names[p].title}</span>
                  <span className="block text-slate-600 dark:text-slate-400">{names[p].text}</span>
                </span>
              </label>
            </li>
          ))}
        </ul>
      )}
      {some === 'some' && parts.has('projects') && withProjects.length > 0 && (
        <div className="flex flex-col gap-3">
          <Segmented
            label={t.projects}
            value={which}
            onChange={setWhich}
            options={[
              { value: 'every', label: t.everyProject },
              { value: 'chosen', label: t.chosen },
            ]}
          />
          {chosen && (
            <>
              <ul className="flex max-h-80 flex-col gap-3 overflow-y-auto rounded-sm border border-slate-300 p-3 text-sm dark:border-slate-700">
                {withProjects.map((c) => {
                  const ids = c.projects.map((p) => p.id);
                  return (
                    <li key={c.id} className="flex flex-col gap-1.5">
                      <label className="flex cursor-pointer items-start gap-2.5 font-medium">
                        <input
                          type="checkbox"
                          className={check}
                          checked={ids.every((id) => projects.has(id))}
                          onChange={(e) => setProjects(toggle(projects, ids, e.target.checked))}
                        />
                        {customerLabel(c, T)}
                      </label>
                      {c.projects.map((p) => (
                        <label key={p.id} className="flex cursor-pointer items-start gap-2.5 pl-6">
                          <input
                            type="checkbox"
                            className={check}
                            checked={projects.has(p.id)}
                            onChange={(e) =>
                              setProjects(toggle(projects, [p.id], e.target.checked))
                            }
                          />
                          <span className="min-w-0 wrap-anywhere">{p.name}</span>
                        </label>
                      ))}
                    </li>
                  );
                })}
              </ul>
              {parts.has('connections') && <p className="max-w-prose text-sm">{t.onlyUsed}</p>}
            </>
          )}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" variant="primary" busy={busy} disabled={!ready || busy}>
          {t.button}
        </Button>
        <Button variant="ghost" onClick={onCancel}>
          {t.cancel}
        </Button>
        <span className="text-sm text-slate-600 dark:text-slate-400">{t.text}</span>
      </div>
    </form>
  );
}
