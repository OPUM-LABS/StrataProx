// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useState } from 'react';
import {
  addressesFrom,
  firstIn,
  firstProblem,
  otherNetwork,
  type OtherNetwork,
} from '../../engine/reportedNetwork.ts';
import { useT } from '../../i18n/index.ts';
import { keepChoices, readChoices, readingOf } from '../../lib/guideChoices.ts';
import { networkCidr } from '../../lib/ipv4.ts';
import { MAX_NODES } from '../../model/schema.ts';
import { useProject } from '../../store/projectStore.ts';
import { Button } from '../ui/Button.tsx';
import { Field, inputClass } from '../ui/Field.tsx';
import type { PlacedMachine } from './useReadPlaces.ts';

/** `NetworkSchema`: the last server still has to fit into 254 addresses. */
const HIGHEST = 254 - MAX_NODES;

/**
 * The servers are in the design, but it plans them in another network than the one they reported
 * from. Only a person knows whether that is where they will run: it can be one for the setup.
 */
export function NetworkQuestion({
  project,
  placed,
}: {
  project: string;
  placed: readonly PlacedMachine[];
}) {
  const config = useProject((s) => s.config);
  const kept = readingOf(project);
  const [no, setNo] = useState(() => readChoices(kept).otherNetwork);
  const taken = placed.filter((x) => x.state === 'taken');
  const net = otherNetwork(
    config,
    taken.flatMap((x) => x.machine.from ?? []),
  );
  if (!net || net.subnet === no) return null;
  return (
    <Question
      key={net.subnet}
      net={net}
      onNo={() => {
        setNo(net.subnet);
        keepChoices(kept, { ...readChoices(kept), otherNetwork: net.subnet });
      }}
    />
  );
}

function Question({ net, onNo }: { net: OtherNetwork; onNo: () => void }) {
  const t = useT().bare.network;
  const config = useProject((s) => s.config);
  const plan = useProject((s) => s.planServersIn);
  const [edited, setEdited] = useState<string | null>(null);
  const first = (edited ?? firstIn(config, net)).trim();
  const problem = firstProblem(config, net, first, HIGHEST);
  const now = networkCidr(config.network.addressing.vlans.management.subnet);
  const all = problem ? [] : addressesFrom(config, net, first);
  return (
    <form
      data-guide="reported-network"
      className="flex flex-col gap-3 border-t border-slate-200 px-4 py-3 dark:border-slate-800"
      onSubmit={(e) => {
        e.preventDefault();
        if (!problem) plan(net, first);
      }}
    >
      <p className="text-sm">
        <span className="font-semibold">{t.title(net.subnet)}</span> {t.text(now)}
      </p>
      <div className="flex flex-wrap items-end gap-3">
        <Field label={t.first} className="w-48">
          {(id) => (
            <input
              id={id}
              value={edited ?? first}
              onChange={(e) => setEdited(e.target.value)}
              aria-invalid={problem !== null}
              aria-describedby={`${id}-says`}
              spellCheck={false}
              className={`${inputClass} font-mono`}
            />
          )}
        </Field>
        <Button type="submit" variant="primary" disabled={problem !== null}>
          {t.yes}
        </Button>
        <Button onClick={onNo}>{t.no(now)}</Button>
      </div>
      {problem ? (
        <p role="status" className="text-sm text-amber-800 dark:text-amber-300">
          {problem === 'outside'
            ? t.outside(net.subnet)
            : problem === 'highest'
              ? t.highest(HIGHEST)
              : t[problem]}
        </p>
      ) : (
        <p className="text-[13px] text-slate-600 dark:text-slate-400">
          {t.says(all[0]!, all.at(-1)!, net.gateway)}
        </p>
      )}
    </form>
  );
}
