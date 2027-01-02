// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { ChevronDown } from 'lucide-react';
import { useContext, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { scrollBehavior } from '../../lib/scroll.ts';
import { useT } from '../../i18n/index.ts';
import { RoutedText } from './RoutedBy.tsx';
import { OpenRow } from './openRow.ts';
import { useVlanColor } from './useVlanColor.ts';
import { Unfold } from '../ui/Unfold.tsx';

/**
 * Name, what it is on the servers, VLAN, subnet, who routes: one line. On a narrow panel the facts
 * stand below the name; who routes only where there is room.
 */
export const NETWORK_COLS =
  '@min-[32rem]:grid-cols-[minmax(6rem,1fr)_6.5rem_5.5rem_8.25rem_1.25rem] @min-[37rem]:grid-cols-[minmax(6rem,1fr)_6.5rem_5.5rem_8.25rem_6.25rem_1.25rem] @min-[45rem]:grid-cols-[minmax(7rem,1fr)_10.5rem_6.5rem_8.25rem_7rem_1.25rem]';

const muted = 'text-slate-600 dark:text-slate-400';

function Swatch({ vlan }: { vlan: number | null }) {
  return (
    <span
      aria-hidden
      className="h-4 w-1.5 shrink-0 rounded-sm"
      style={{ background: useVlanColor(vlan) }}
    />
  );
}

export interface OnServers {
  /** With the servers, where it is not the same on each. */
  names: string;
  /** e.g. “Linux VLAN”; only where there is room. */
  kind?: string | undefined;
  /** No server has it: said also where there is little room. */
  missing?: string | undefined;
}

/** One network of the table, whatever kind it is: every one looks the same. A click opens it. */
export function NetworkLine({
  row,
  name,
  sub,
  mono = false,
  on,
  vlan,
  color,
  subnet,
  routed,
  note,
  alert,
  linked = false,
  wrap = false,
  children,
}: {
  /** Which one it is (openRow.ts); also `data-network`. */
  row: string;
  name: string;
  /** What it is for, beside a technical name. */
  sub?: string;
  mono?: boolean;
  on?: OnServers | undefined;
  vlan?: string;
  /** Its VLAN has a colour, as the ports of the switches show it; left out = it has none. */
  color?: number | null | undefined;
  subnet?: string;
  /** Who routes it is asked by this key (RoutedBy.tsx); null = nobody has to. */
  routed?: string | null;
  /** In place of all these facts. */
  note?: ReactNode;
  /** What is wrong, seen without opening it. */
  alert?: ReactNode;
  /** A link can lead to one of its settings: they are there while it is closed. */
  linked?: boolean;
  /** All of its VLANs are to be read, on as many lines as that takes. */
  wrap?: boolean;
  /** The settings; without any there is nothing to open. */
  children?: ReactNode;
}) {
  const t = useT().wizard.ipPlan.table;
  const id = useId();
  const { open: now, show } = useContext(OpenRow);
  const open = now === row;
  // One that has just been added is open from the start, and may be far down.
  const line = useRef<HTMLLIElement>(null);
  const [isNew] = useState(open);
  useEffect(() => {
    if (isNew) line.current?.scrollIntoView({ block: 'center', behavior: scrollBehavior() });
  }, [isNew]);
  const small = 'hidden truncate text-[13px] @min-[32rem]:block';
  const facts = [on?.missing, on?.names, vlan && /^\d/.test(vlan) ? `VLAN ${vlan}` : vlan, subnet];
  return (
    <li ref={line} data-network={row} className="py-1">
      <div
        className={`relative isolate grid min-h-9 grid-cols-[minmax(0,1fr)_1.25rem] items-center gap-x-2.5 rounded-md px-1 py-1 text-sm ${
          children ? 'hover:bg-slate-100 dark:hover:bg-slate-800/60' : ''
        } ${open ? 'bg-slate-100 dark:bg-slate-800/60' : ''} ${NETWORK_COLS}`}
      >
        <span className="flex min-w-0 items-center gap-2">
          {color === undefined ? (
            <span aria-hidden className="w-1.5 shrink-0" />
          ) : (
            <Swatch vlan={color} />
          )}
          {/* Beside a sentence there is room for a second line. */}
          <span
            title={[name, sub].filter(Boolean).join(' · ')}
            className={`min-w-0 ${note ? '' : 'truncate'}`}
          >
            <span
              {...(mono && { translate: 'no' as const })}
              className={mono ? 'font-mono text-[13px]' : ''}
            >
              {name}
            </span>
            {sub && <span className={`text-[13px] ${muted}`}> · {sub}</span>}
          </span>
        </span>
        {note ? (
          <span
            className={`relative z-10 order-last col-span-2 pl-3.5 text-[13px] @min-[32rem]:order-none @min-[32rem]:col-span-3 @min-[32rem]:pl-0 @min-[37rem]:col-span-4 ${muted}`}
          >
            {note}
          </span>
        ) : (
          <>
            <span
              title={[on?.names, on?.kind, on?.missing].filter(Boolean).join(' · ')}
              className={small}
            >
              {on?.missing && (
                <span className="font-medium text-amber-800 dark:text-amber-300">
                  {on.missing} ·{' '}
                </span>
              )}
              <span translate="no" className="font-mono">
                {on?.names}
              </span>
              {on?.kind && (
                <span className={`hidden @min-[45rem]:inline ${muted}`}> · {on.kind}</span>
              )}
            </span>
            <span
              title={vlan}
              className={`font-mono ${wrap ? 'hidden text-[13px] wrap-break-word @min-[32rem]:block' : small}`}
            >
              {vlan}
            </span>
            <span title={subnet} translate="no" className={`font-mono ${small}`}>
              {subnet}
            </span>
            <span className={`hidden truncate text-[13px] @min-[37rem]:block ${muted}`}>
              {routed !== undefined && <RoutedText of={routed} />}
            </span>
          </>
        )}
        {children ? (
          <button
            id={id}
            type="button"
            aria-expanded={open}
            aria-label={t.details([name, sub].filter(Boolean).join(' · '))}
            onClick={() => show(open ? null : row)}
            className="cursor-pointer justify-self-end rounded-sm after:absolute after:inset-0 after:rounded-md focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-accent-500"
          >
            <ChevronDown
              className={`h-4 w-4 transition-transform ${muted} ${open ? 'rotate-180' : ''}`}
              aria-hidden
            />
          </button>
        ) : (
          <span />
        )}
        {!note && (
          <span
            translate="no"
            className={`col-span-2 pl-3.5 text-[13px] @min-[32rem]:hidden ${muted}`}
          >
            {facts.filter((x) => x && x !== '–').join(' · ')}
            {routed !== undefined && <RoutedText of={routed} told />}
          </span>
        )}
      </div>
      {alert && <div className="px-1 pt-1 pb-2">{alert}</div>}
      {children && (
        <Unfold open={open} keep={linked} data-opened-by={id} data-editor>
          <div className="my-2 ml-1 grid items-start gap-x-4 gap-y-3 border-l-2 border-accent-500 pl-3 @min-[26rem]:grid-cols-2 @min-[45rem]:grid-cols-3">
            {children}
          </div>
        </Unfold>
      )}
    </li>
  );
}
