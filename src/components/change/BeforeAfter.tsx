// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import {
  ArrowRight,
  Minus,
  Pencil,
  Plus,
  RefreshCw,
  Server,
  TriangleAlert,
  type LucideIcon,
} from 'lucide-react';
import type { ChangePicture, ServerFate } from '../../engine/changePicture.ts';
import { useT } from '../../i18n/index.ts';

const FATE: Record<ServerFate, { icon: LucideIcon; style: string }> = {
  failed: { icon: TriangleAlert, style: 'border-red-600 bg-red-500/10 dark:border-red-500' },
  disk: { icon: TriangleAlert, style: 'border-amber-600 bg-amber-500/10 dark:border-amber-500' },
  stays: { icon: Server, style: 'border-slate-300 dark:border-slate-700' },
  new: {
    icon: Plus,
    style: 'border-emerald-600 bg-emerald-500/10 dark:border-emerald-500',
  },
  gone: { icon: Minus, style: 'border-dashed border-slate-400 dark:border-slate-600' },
  replaced: { icon: RefreshCw, style: 'border-accent-500 bg-accent-500/10' },
  changed: { icon: Pencil, style: 'border-accent-500 bg-accent-500/10' },
};

/** The cluster before and after the change: its servers, then every fact that differs. */
export function BeforeAfter({
  picture,
  from,
}: {
  picture: ChangePicture;
  /** What the left side is, where that is not the cluster of today. */
  from?: string;
}) {
  const words = useT().projects.change.picture;
  const c = { ...words, before: from ?? words.before };
  const side = (title: string, servers: ChangePicture['before']) => (
    <div className="min-w-0 flex-1 bg-white dark:bg-slate-900 rounded-sm border border-slate-200 p-3 dark:border-slate-800">
      <p className="mb-2 text-xs font-semibold tracking-wide text-slate-600 uppercase dark:text-slate-400">
        {title}
      </p>
      <ul className="flex flex-wrap gap-2">
        {servers.map(({ host, fate }) => {
          const { icon: Icon, style } = FATE[fate];
          return (
            <li
              key={host}
              className={`flex min-w-24 items-center gap-2 rounded-sm border px-2.5 py-1.5 text-sm ${style}`}
            >
              <Icon aria-hidden className="h-4 w-4 shrink-0" />
              <span className="min-w-0">
                <span
                  translate="no"
                  className={`block truncate font-mono ${fate === 'gone' ? 'line-through' : ''}`}
                >
                  {host}
                </span>
                {fate !== 'stays' && <span className="block text-xs">{c.fate[fate]}</span>}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
  /** The same servers on both sides would only make somebody look for a difference. */
  const servers =
    picture.facts.length === 0 ||
    [...picture.before, ...picture.after].some((s) => s.fate !== 'stays');
  return (
    <div className="flex flex-col gap-3">
      {servers && (
        <div className="flex flex-col items-stretch gap-2 md:flex-row md:items-center">
          {side(c.before, picture.before)}
          <ArrowRight
            aria-hidden
            className="mx-auto h-5 w-5 shrink-0 rotate-90 text-slate-500 dark:text-slate-400 md:rotate-0"
          />
          {side(c.after, picture.after)}
        </div>
      )}
      {picture.facts.length > 0 && (
        <div className="relative overflow-x-auto" tabIndex={0} role="region" aria-label={c.facts}>
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-300 text-xs text-slate-600 dark:border-slate-700 dark:text-slate-400">
                <th scope="col" className="py-1.5 pr-3 font-medium">
                  {c.facts}
                </th>
                <th scope="col" className="py-1.5 pr-3 font-medium">
                  {c.before}
                </th>
                <th scope="col" className="py-1.5 font-medium">
                  {c.after}
                </th>
              </tr>
            </thead>
            <tbody>
              {picture.facts.map((f) => (
                <tr
                  key={`${f.group}|${f.label}`}
                  className="border-b border-slate-200 align-top last:border-0 dark:border-slate-800"
                >
                  <th scope="row" className="py-1.5 pr-3 font-normal">
                    {f.label}
                  </th>
                  <td className="py-1.5 pr-3 text-slate-600 dark:text-slate-400">
                    {f.from ?? '–'}
                  </td>
                  <td className="py-1.5 font-medium">{f.to ?? '–'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
