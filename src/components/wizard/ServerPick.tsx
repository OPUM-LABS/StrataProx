// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { allNodes } from '../../engine/networkRenderer.ts';
import { useT } from '../../i18n/index.ts';
import { useProject } from '../../store/projectStore.ts';

/**
 * Which servers have a storage that is in the servers themselves (v1.36). `nodes` absent = all,
 * and all of them is handed back as absent. The last one cannot be taken away.
 */
export function ServerPick({
  nodes,
  onChange,
}: {
  nodes: number[] | undefined;
  onChange: (nodes: number[] | undefined) => void;
}) {
  const config = useProject((s) => s.config);
  const t = useT().storage.step.extra;
  const all = allNodes(config);
  if (all.length < 2) return null;
  const known = all.filter((n) => nodes?.includes(n.index)).map((n) => n.index);
  const on = known.length > 0 ? known : all.map((n) => n.index);
  const toggle = (index: number) => {
    const next = on.includes(index) ? on.filter((n) => n !== index) : [...on, index];
    onChange(next.length === all.length ? undefined : next.sort((a, b) => a - b));
  };
  return (
    <fieldset>
      <legend className="mb-1.5 text-sm font-medium text-slate-700 dark:text-slate-200">
        {t.servers}
      </legend>
      <div className="flex flex-wrap gap-x-4 gap-y-2">
        {all.map((n) => (
          <label
            key={n.index}
            className="inline-flex items-center gap-1.5 text-sm text-slate-700 dark:text-slate-200"
          >
            <input
              type="checkbox"
              checked={on.includes(n.index)}
              disabled={on.length === 1 && on[0] === n.index}
              onChange={() => toggle(n.index)}
              className="h-4 w-4 accent-accent-500"
            />
            <span translate="no" className="font-mono">
              {n.hostname}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
