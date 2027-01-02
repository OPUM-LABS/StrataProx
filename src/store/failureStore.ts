// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { create } from 'zustand';
import type { FailureScenario } from '../engine/failures.ts';

/**
 * The failure being simulated (PLAN.md v1.13 item 2), shared by the live topology and the
 * port strip of the health sidebar so both show the same parts lost. Not saved: a
 * simulation is a look, not part of the plan.
 */
export const useFailure = create<{
  scenario: FailureScenario | null;
  setScenario: (scenario: FailureScenario | null) => void;
}>()((set) => ({ scenario: null, setScenario: (scenario) => set({ scenario }) }));
