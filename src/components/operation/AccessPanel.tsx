// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useMemo } from 'react';
import { isAdmin, keptAccess, ruleCount, whoMay } from '../../engine/accessState.ts';
import { useDateLocale, useT } from '../../i18n/index.ts';
import { useProject } from '../../store/projectStore.ts';
import { CodeBlock } from '../ui/CodeBlock.tsx';
import { FormSection } from '../ui/FormSection.tsx';

const head = 'py-1.5 pr-3 font-medium';

/** Who may do what on the servers, and their firewall rules, as read; to look at only. */
export function AccessPanel() {
  const t = useT().guided.access;
  const dates = useDateLocale();
  const servers = useProject((s) => s.servers);
  const kept = useMemo(() => keptAccess(servers), [servers]);
  const who = kept?.access ? whoMay(kept.access) : [];
  const rules = kept?.rules;
  const files = rules
    ? [
        ...(rules.cluster ? [{ name: 'cluster.fw', text: rules.cluster }] : []),
        ...rules.hosts.map((h) => ({ name: `${h.host}/host.fw`, text: h.text })),
        ...rules.guests.map((g) => ({ name: `${g.id}.fw`, text: g.text })),
      ]
    : [];
  return (
    <FormSection id="op-access" title={t.title} description={t.text}>
      {!kept && <p className="text-sm">{t.oldScript}</p>}
      {who.length > 0 && (
        <details>
          <summary className="cursor-pointer text-sm font-medium">
            {t.accounts(who.length, who.filter(isAdmin).length)}
          </summary>
          <div className="relative mt-2 overflow-x-auto">
            <table className="w-full min-w-[360px] text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-left text-xs text-slate-600 dark:border-slate-800 dark:text-slate-400">
                  <th scope="col" className={head}>
                    {t.who}
                  </th>
                  <th scope="col" className="py-1.5 font-medium">
                    {t.may}
                  </th>
                </tr>
              </thead>
              <tbody>
                {who.map((w) => (
                  <tr
                    key={w.id}
                    className="border-b border-slate-200 align-top last:border-0 dark:border-slate-800"
                  >
                    <td className="py-2 pr-3">
                      <span className="font-mono break-all">{w.id}</span>
                      <span className="block text-xs text-slate-600 dark:text-slate-400">
                        {[
                          w.token && t.token,
                          !w.on && t.off,
                          w.until > 0 &&
                            t.until(
                              new Date(w.until * 1000).toLocaleDateString(dates, {
                                dateStyle: 'medium',
                              }),
                            ),
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </span>
                    </td>
                    <td className="py-2">
                      {w.may.length === 0
                        ? t.nothing
                        : w.may.map((m, i) => (
                            <span key={i} className="block">
                              {m.path === '/' ? t.everywhere(m.role) : t.on(m.role, m.path)}
                              {m.group && (
                                <span className="text-slate-600 dark:text-slate-400">
                                  {' '}
                                  ({t.group(m.group)})
                                </span>
                              )}
                            </span>
                          ))}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      )}
      {rules && files.length === 0 && <p className="text-sm">{t.noRules}</p>}
      {files.length > 0 && (
        <details>
          <summary className="cursor-pointer text-sm font-medium">
            {t.rules(
              files.reduce((n, f) => n + ruleCount(f.text), 0),
              files.length,
            )}
          </summary>
          <div className="mt-2 flex flex-col gap-2">
            {files.map((f) => (
              <CodeBlock key={f.name} title={f.name} code={f.text} foldable />
            ))}
          </div>
        </details>
      )}
      {rules && rules.left.length > 0 && (
        <p className="text-sm text-amber-800 dark:text-amber-300">
          {t.tooLong(rules.left.join(', '))}
        </p>
      )}
    </FormSection>
  );
}
