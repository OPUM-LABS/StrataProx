// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useEffect, useState } from 'react';
import { livePorts } from '../../lib/serviceApi.ts';
import type { LiveMachine } from '../../lib/serviceTypes.ts';

/** Somebody stands at the server and looks for the change: soon enough to follow with the eyes. */
const LOOK_MS = 1000;

/** The ports of the machines that stay on, as they are just now. */
export function useLivePorts(on: boolean): LiveMachine[] {
  const [machines, setMachines] = useState<LiveMachine[]>([]);
  useEffect(() => {
    if (!on) return;
    let gone = false;
    let timer = 0;
    // One after the other: a slow answer is not overtaken by the next question.
    const look = () =>
      void livePorts()
        .then(
          (now) => !gone && setMachines(now),
          // One look that fails is made up for by the next.
          () => undefined,
        )
        .then(() => {
          if (!gone) timer = window.setTimeout(look, LOOK_MS);
        });
    look();
    return () => {
      gone = true;
      window.clearTimeout(timer);
    };
  }, [on]);
  return on ? machines : [];
}
