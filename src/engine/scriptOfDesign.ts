// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { ProjectConfig } from '../model/schema.ts';
import { shortHash } from '../lib/shortHash.ts';
import { renderClusterScript } from './clusterScript.ts';
import { planNetwork } from './networkGenerator.ts';
import { allNodes } from './networkRenderer.ts';
import { renderPbsScript } from './pbsScript.ts';
import { renderSetupScript } from './setupScript.ts';

export type ScriptStep = 'setup' | 'cluster' | 'backup';

/**
 * A fingerprint of what a script gets from the design, whatever was read on the servers and in
 * whichever language it ran: another one means that the design has changed since. '' = the design
 * has no such script.
 */
export function scriptOfDesign(config: ProjectConfig, step: ScriptStep, index = 0): string {
  const network = planNetwork(config);
  if (step === 'cluster') return shortHash(renderClusterScript(config, network, {}, 'en').code);
  if (step === 'backup') {
    const script = renderPbsScript(config, network, 'en');
    return script ? shortHash(script.code) : '';
  }
  const node = allNodes(config).find((n) => n.index === index);
  return node ? shortHash(renderSetupScript(config, network, node, 'en').code) : '';
}
