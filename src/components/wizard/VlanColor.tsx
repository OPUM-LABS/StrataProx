// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { RotateCcw } from 'lucide-react';
import { useEffect, useRef, type ReactNode } from 'react';
import { useT } from '../../i18n/index.ts';
import { vlanKey } from '../../model/vlanColors.ts';
import { useProject } from '../../store/projectStore.ts';
import { useVlanColor } from './useVlanColor.ts';

/** The colour of a VLAN at the left of its number: a click changes it, wherever it is drawn. */
export function VlanColor({
  vlan,
  name,
  children,
}: {
  vlan: number | null;
  /** The network it is for. */
  name: string;
  /** The field with the number. */
  children: ReactNode;
}) {
  const t = useT().wizard.faces.vlans;
  const set = useProject((s) => s.setVlanColor);
  const key = vlanKey(vlan);
  const chosen = useProject((s) => s.config.network.vlanColors?.[key] !== undefined);
  const color = useVlanColor(vlan);
  const input = useRef<HTMLInputElement>(null);
  const title = vlan === null ? name : `VLAN ${vlan}, ${name}`;
  // React calls every step in the colour picker a change; the browser only the chosen one.
  useEffect(() => {
    const el = input.current;
    const done = () => set(key, el!.value);
    el?.addEventListener('change', done);
    return () => el?.removeEventListener('change', done);
    // With another colour it is another field.
  }, [set, key, color]);
  return (
    <>
      <div className="flex items-start">
        {/* The field of the browser lies over it: each one draws its own frame around the colour. */}
        <span
          className="relative h-8.5 w-4 shrink-0 rounded-l-md hover:brightness-125 has-focus-visible:outline-2 has-focus-visible:outline-offset-1 has-focus-visible:outline-accent-500"
          style={{ background: color }}
        >
          <input
            key={color}
            ref={input}
            type="color"
            defaultValue={color}
            aria-label={t.change(title)}
            title={t.change(title)}
            className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
          />
        </span>
        <div className="flex min-h-8.5 min-w-0 flex-1 flex-col justify-center [&_input]:rounded-l-none">
          {children}
        </div>
      </div>
      {chosen && (
        <button
          type="button"
          onClick={() => set(key, null)}
          aria-label={t.usual(title)}
          className="mt-0.5 inline-flex cursor-pointer items-center gap-1 rounded-sm text-xs text-slate-600 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-accent-500 dark:text-slate-400 dark:hover:text-white"
        >
          <RotateCcw className="h-3 w-3" aria-hidden />
          {t.usualShort}
        </button>
      )}
    </>
  );
}
