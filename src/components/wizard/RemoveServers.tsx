// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { ArrowRight, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { allNodes } from '../../engine/networkRenderer.ts';
import { useT } from '../../i18n/index.ts';
import { goToElement } from '../../lib/focusField.ts';
import { toHash } from '../../lib/hashNav.ts';
import { serverParts } from '../../model/serverEdit.ts';
import { useProject } from '../../store/projectStore.ts';
import { Button } from '../ui/Button.tsx';
import { FormWindow } from '../ui/FormWindow.tsx';

/**
 * Before servers go that somebody has set up: which ones, and what is lost with each. `only` =
 * this one was meant; otherwise one can choose, as it need not be the last.
 */
export function RemoveServers({
  count,
  only,
  running,
  onLeave,
  onClose,
}: {
  /** How many go. */
  count: number;
  only?: number;
  /** It runs in a cluster: then it leaves with a change, step by step. */
  running: boolean;
  /** A change is open: the leaving becomes a part of it. */
  onLeave?: () => void;
  onClose: () => void;
}) {
  const config = useProject((s) => s.config);
  const reads = useProject((s) => s.servers);
  const remove = useProject((s) => s.removeServers);
  const startRemoval = useProject((s) => s.startRemoval);
  const t = useT();
  const s = t.serverList.going;
  const nodes = allNodes(config);
  const [chosen, setChosen] = useState<number[]>(
    only === undefined ? nodes.slice(-count).map((n) => n.index) : [only],
  );
  const nameOf = (node: number) => nodes[node - 1]?.hostname ?? '';
  const names = nodes.filter((n) => chosen.includes(n.index)).map((n) => n.hostname);
  const pick = (i: number) =>
    setChosen((now) =>
      count === 1 ? [i] : now.includes(i) ? now.filter((x) => x !== i) : [...now, i],
    );
  if (running && only !== undefined)
    return (
      <FormWindow title={count > 1 ? s.several(count) : s.one(nameOf(only))} onClose={onClose}>
        <p className="text-sm">{onLeave ? s.inChange : s.running}</p>
        <div className="flex flex-wrap items-center gap-3">
          <Button
            variant="primary"
            icon={<ArrowRight className="h-4 w-4" aria-hidden />}
            onClick={() => {
              if (onLeave) {
                onLeave();
                return onClose();
              }
              startRemoval(t.projects.change.quickName['remove-server'](nameOf(only)), only);
              onClose();
              goToElement(toHash({ view: 'change' }), []);
            }}
          >
            {onLeave ? s.addToChange : s.openChange}
          </Button>
          <Button onClick={onClose}>{s.keep}</Button>
        </div>
      </FormWindow>
    );
  return (
    <FormWindow title={only === undefined ? s.which(count) : s.one(nameOf(only))} onClose={onClose}>
      <ul className="flex flex-col divide-y divide-slate-200 rounded-sm border border-slate-300 dark:divide-slate-800 dark:border-slate-700">
        {nodes
          .filter((n) => only === undefined || n.index === only)
          .map(({ index: i, hostname }) => {
            const parts = serverParts(config, i);
            const text = (
              <span className="min-w-0 text-sm">
                <span translate="no" className="font-mono font-medium">
                  {hostname}
                </span>
                <span className="block text-[13px] text-slate-600 dark:text-slate-400">
                  {[
                    parts.length > 0 ? s.lost(parts.map((p) => s.parts[p]).join(', ')) : s.nothing,
                    reads[String(i)] && s.read,
                  ]
                    .filter(Boolean)
                    .join(' ')}
                </span>
              </span>
            );
            return (
              <li key={i}>
                {only === undefined ? (
                  <label className="flex cursor-pointer items-start gap-3 px-3 py-2.5">
                    <input
                      type={count === 1 ? 'radio' : 'checkbox'}
                      name="server-that-goes"
                      className="mt-0.5 h-4 w-4 accent-accent-600"
                      checked={chosen.includes(i)}
                      onChange={() => pick(i)}
                    />
                    {text}
                  </label>
                ) : (
                  <div className="px-3 py-2.5">{text}</div>
                )}
              </li>
            );
          })}
      </ul>
      <p className="text-sm">{s.after}</p>
      <div className="flex flex-wrap items-center gap-3">
        <Button
          variant="primary"
          icon={<Trash2 className="h-4 w-4" aria-hidden />}
          disabled={chosen.length !== count}
          onClick={() => {
            remove(chosen);
            onClose();
          }}
        >
          {s.remove(names.join(', '))}
        </Button>
        <Button onClick={onClose}>{s.keep}</Button>
      </div>
    </FormWindow>
  );
}
