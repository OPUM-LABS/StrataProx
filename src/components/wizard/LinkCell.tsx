// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { ButtonHTMLAttributes } from 'react';
import { Unplug } from 'lucide-react';
import type { PortState } from '../../engine/portStates.ts';
import { RollText } from '../ui/RollText.tsx';
import { speedColors, type CellPort, type Runs } from './linkCell.ts';
import { LIT } from './lightCables.ts';

const DOT: Record<PortState, string> = {
  up: 'bg-emerald-600 dark:bg-emerald-400',
  down: 'bg-amber-500',
  noCable: 'border border-slate-500',
  unread: 'border border-dashed border-slate-500',
};
const muted = 'text-xs text-slate-600 dark:text-slate-400';

/**
 * One port of a server or a device, or several that work as one: how fast each is and where its
 * cable goes, then what runs on them. Drawn like the ports of a switch, only with room for names.
 */
export function LinkCell({
  ports,
  band,
  runs,
  nothing,
  foot,
  look,
  ...button
}: {
  ports: readonly CellPort[];
  /** How several work together; '' = nothing to say. */
  band: string;
  runs: readonly Runs[];
  /** Said where nothing runs; '' = something else does. */
  nothing: string;
  /** Its bridge. */
  foot?: string | undefined;
  look: 'out' | 'chosen' | 'free' | 'used';
} & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <div
      className="flex min-w-0 flex-col"
      style={{ flex: `${Math.max(1.35, ports.length)} 1 0`, maxWidth: `${ports.length * 11}rem` }}
    >
      <button
        type="button"
        {...button}
        className={`flex h-full min-h-28 w-full min-w-0 cursor-pointer flex-col overflow-hidden rounded-xs border text-left leading-tight hover:border-accent-500 focus-visible:z-[1] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent-500 ${LIT} ${
          {
            out: 'border-dashed border-red-600 opacity-70 dark:border-red-400',
            chosen: 'border-accent-500 bg-accent-500/20',
            free: 'border-slate-300 dark:border-slate-700',
            used: 'border-slate-400 bg-slate-200 dark:border-slate-600 dark:bg-slate-800',
          }[look]
        }`}
      >
        <span className="flex w-full divide-x divide-slate-400 dark:divide-slate-600">
          {ports.map((p) => (
            <span
              key={p.id}
              data-ref={p.id}
              className={`flex min-w-0 flex-1 basis-0 flex-col ${p.out ? 'opacity-50' : ''}`}
            >
              <span
                aria-hidden
                className="h-1 w-full bg-(--speed) dark:bg-(--speed-dark)"
                style={speedColors(p.speed)}
              />
              <span className="flex justify-between gap-1 px-1.5 pt-1 font-mono text-xs">
                <RollText text={p.name} className="flex-1 font-medium" />
                <span className="flex shrink-0 items-center gap-1 text-slate-600 dark:text-slate-400">
                  {p.state && !p.out && (
                    <span
                      title={p.state.text}
                      aria-hidden
                      className={`h-2 w-2 rounded-full ${DOT[p.state.is]}`}
                    />
                  )}
                  {p.speed}
                </span>
              </span>
              <span className={`flex px-1.5 pb-1 ${muted}`}>
                <RollText text={p.text} className="flex-1" />
              </span>
              {!p.out && (p.state?.is === 'down' || p.state?.is === 'noCable') && (
                <span
                  className={`flex items-center gap-1 px-1.5 pb-1 text-xs ${p.state.is === 'down' ? 'font-medium text-amber-800 dark:text-amber-300' : 'text-slate-600 dark:text-slate-400'}`}
                >
                  <Unplug className="h-3 w-3 shrink-0" aria-hidden />
                  <RollText text={p.state.text} className="flex-1" />
                </span>
              )}
            </span>
          ))}
        </span>
        {band && (
          <span className="flex border-y border-slate-400 px-1.5 py-0.5 text-xs dark:border-slate-600">
            <RollText text={band} className="flex-1" />
          </span>
        )}
        <span className="flex flex-1 flex-col gap-0.5 px-1.5 py-1 text-xs">
          {runs.map((r) => (
            <span key={r.key} className="flex min-w-0 items-center gap-1">
              <span
                aria-hidden
                className={`shrink-0 ${r.untagged ? 'h-1 w-2.5' : 'mx-px h-2 w-2 rounded-[1px]'}`}
                style={{ background: r.color }}
              />
              <span className="font-mono">{r.tag}</span>
              <RollText text={r.name} className="flex-1" />
            </span>
          ))}
          {nothing && <span className={muted}>{nothing}</span>}
        </span>
        {foot && (
          <span translate="no" className={`px-1.5 pb-1 font-mono ${muted}`}>
            {foot}
          </span>
        )}
      </button>
    </div>
  );
}
