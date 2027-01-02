// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useMemo, useState } from 'react';
import { withWaysKept } from '../../engine/plugIn.ts';
import { portsInUse, switchFaces } from '../../engine/switchFaces.ts';
import { useNetworkPlan } from '../../engine/useNetworkPlan.ts';
import { switchParts, withSwitchCount } from '../../model/switchEdit.ts';
import { allSwitches, MAX_SWITCHES, switchIndex } from '../../model/switches.ts';
import { useProject } from '../../store/projectStore.ts';
import { NumberStepper } from '../ui/NumberStepper.tsx';
import { RemoveSwitches } from './RemoveSwitches.tsx';

/** How many switches there are; before one goes that somebody has set up, it is asked which. */
export function SwitchCount({
  id,
  describedBy,
  ariaLabel,
}: {
  id?: string;
  describedBy?: string | undefined;
  ariaLabel?: string;
}) {
  const config = useProject((s) => s.config);
  const servers = useProject((s) => s.servers);
  const change = useProject((s) => s.changeSwitches);
  const plan = useNetworkPlan();
  /** How many are to go, while it is asked which ones. */
  const [going, setGoing] = useState(0);
  const [asked, setAsked] = useState(0);
  const inUse = useMemo(
    () =>
      going === 0
        ? new Map<number, number>()
        : new Map(switchFaces(config, plan, servers, 'en', true).map((f) => [switchIndex(f.id), portsInUse(f)])), // prettier-ignore
    [going, config, plan, servers],
  );
  const set = (count: number) => {
    const last = allSwitches(config).slice(count);
    // Remote maintenance alone is what every design starts with.
    const setUp = last.some((i) => switchParts(config, i).some((p) => p !== 'maintenance'));
    if (setUp) setGoing(last.length);
    else change((c) => withWaysKept(c, withSwitchCount(c, count)));
  };
  return (
    <>
      <NumberStepper
        // None went after all: then the field has the old number again.
        key={asked}
        late
        {...(id && { id })}
        {...(describedBy && { describedBy })}
        {...(ariaLabel && { ariaLabel })}
        value={allSwitches(config).length}
        min={1}
        max={MAX_SWITCHES}
        onChange={set}
      />
      {going > 0 && (
        <RemoveSwitches
          count={going}
          inUse={inUse}
          onClose={() => {
            setGoing(0);
            setAsked(asked + 1);
          }}
        />
      )}
    </>
  );
}
