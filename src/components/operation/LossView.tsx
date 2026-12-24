import { ArrowRight } from 'lucide-react';
import { useT } from '../../i18n/index.ts';
import { toHash } from '../../lib/hashNav.ts';
import { Button } from '../ui/Button.tsx';
import { FormSection } from '../ui/FormSection.tsx';
import { OperationPage } from './OperationPage.tsx';
import { ReadyPanel } from './ReadyPanel.tsx';
import { RestoreTestPanel } from './RestoreTestPanel.tsx';

/** Whether everything would come back: tests, what would be missing, and the way back. */
export function LossView() {
  const t = useT();
  const o = t.output.operation;
  return (
    <OperationPage title={o.loss} intro={o.lossText}>
      <RestoreTestPanel />
      <FormSection id="op-ready" title={t.projects.ready.title} description={t.projects.ready.text}>
        <ReadyPanel />
      </FormSection>
      <AfterLoss />
    </OperationPage>
  );
}

/** The way back when the whole cluster is gone; one server or disk is a change. */
function AfterLoss() {
  const t = useT().projects.rebuild;
  return (
    <FormSection id="op-loss" title={t.section} description={t.sectionText}>
      <div>
        <Button
          icon={<ArrowRight className="h-4 w-4" aria-hidden />}
          onClick={() => (window.location.hash = toHash({ view: 'rebuild' }))}
        >
          {t.title}
        </Button>
      </div>
    </FormSection>
  );
}
