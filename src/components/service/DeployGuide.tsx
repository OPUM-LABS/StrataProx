// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useT } from '../../i18n/index.ts';
import type { GuideAction, GuideStep } from '../../lib/deployGuide.ts';
import { allNodes } from '../../engine/networkRenderer.ts';
import { useProject } from '../../store/projectStore.ts';
import { goToGuide } from '../../lib/scroll.ts';
import { goToSection } from '../../lib/sections.ts';
import { StepGuide } from '../ui/StepGuide.tsx';

/** What somebody does at the machine itself. */
const AT_THE_RACK = new Set<string>(['machines', 'silent', 'expired', 'isoAgain', 'occupied']);

/** Opens the section and goes to the part of it the step is in. */
function goTo(section: string, part?: string) {
  goToSection(section);
  if (part) goToGuide(part);
}

/** The whole way at a glance: what is done, what is next, and the one thing to do now. */
export function DeployGuide({
  steps,
  action,
  host = '',
  target,
}: {
  steps: GuideStep[];
  action: GuideAction | 'start';
  host?: string;
  /** Where to do it: a section, and a part of it. */
  target: { section: string; part?: string };
}) {
  const t = useT().service.deploy.guide;
  // Several of the same model stand in the rack: which one it is only its label says.
  const serial = useProject((x) => {
    const node = allNodes(x.config).find((n) => n.hostname === host)?.index;
    return AT_THE_RACK.has(action) && node ? x.servers[String(node)]?.hardware.serial : undefined;
  });
  const called = serial ? `${host} (${serial})` : host;
  return (
    <StepGuide
      title={t.title}
      steps={steps.map((s) => ({
        id: s.id,
        state: s.state,
        label: t.steps[s.id],
        note: s.count && s.state !== 'later' ? t.count(...s.count) : undefined,
      }))}
      now={{ title: t.now(t.actions[action].title(called)), text: t.actions[action].text }}
      busy={['asks', 'installing', 'firstBoot', 'running'].includes(action)}
      go={() => goTo(target.section, target.part)}
      follows
    />
  );
}
