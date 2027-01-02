// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { planNetwork } from '../../engine/networkGenerator.ts';
import { vlanColorOf } from '../../engine/portVlans.ts';
import type { ProjectConfig } from '../../model/schema.ts';
import { vlanKey } from '../../model/vlanColors.ts';
import { useProject } from '../../store/projectStore.ts';

/** Once per change of the project, as every line of the table asks. */
const known = new WeakMap<ProjectConfig, (key: string) => string>();

/** The colour of a VLAN, as the ports of the switches show it. */
export function useVlanColor(vlan: number | null): string {
  const config = useProject((s) => s.config);
  let colorOf = known.get(config);
  if (!colorOf) {
    colorOf = vlanColorOf(config, planNetwork(config));
    known.set(config, colorOf);
  }
  return colorOf(vlanKey(vlan));
}
