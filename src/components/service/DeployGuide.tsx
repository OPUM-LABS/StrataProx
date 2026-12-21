import { useT } from '../../i18n/index.ts';
import type { GuideAction, GuideStep } from '../../lib/deployGuide.ts';
import { scrollToElement } from '../../lib/scroll.ts';
import { goToSection } from '../../lib/sections.ts';
import { StepGuide } from '../ui/StepGuide.tsx';

/** Opens the section and goes to the part of it the step is in. */
function goTo(section: string, part?: string) {
  goToSection(section);
  if (!part) return;
  // After the section has opened.
  window.setTimeout(() => {
    const el = document.querySelector<HTMLElement>(`[data-guide="${CSS.escape(part)}"]`);
    if (el) scrollToElement(el);
  }, 50);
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
  return (
    <StepGuide
      title={t.title}
      steps={steps.map((s) => ({
        id: s.id,
        state: s.state,
        label: t.steps[s.id],
        note: s.count && s.state !== 'later' ? t.count(...s.count) : undefined,
      }))}
      now={{ title: t.now(t.actions[action].title(host)), text: t.actions[action].text }}
      busy={action === 'installing' || action === 'firstBoot' || action === 'running'}
      go={() => goTo(target.section, target.part)}
    />
  );
}
