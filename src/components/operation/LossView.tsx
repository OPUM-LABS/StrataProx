import { ArrowRight } from 'lucide-react';
import { useT } from '../../i18n/index.ts';
import { openPage } from '../../lib/hashNav.ts';
import { derive } from '../../model/derive.ts';
import { useProject } from '../../store/projectStore.ts';
import { Button } from '../ui/Button.tsx';
import { ServicesBack } from '../services/ServicesBack.tsx';
import { FormSection } from '../ui/FormSection.tsx';
import { BackupServerSection } from '../wizard/BackupServerSection.tsx';
import { GuestBackupsSection } from '../wizard/GuestBackupsSection.tsx';
import { OperationPage } from './OperationPage.tsx';
import { ReadyPanel } from './ReadyPanel.tsx';
import { RestoreTestPanel } from './RestoreTestPanel.tsx';

/** Whether everything would come back: tests, what would be missing, and the way back. */
export function LossView() {
  const t = useT();
  const o = t.output.operation;
  const pbs = useProject((s) => derive(s.config).usesPbs);
  return (
    <OperationPage title={o.loss} intro={o.lossText}>
      <BringBack />
      <RestoreTestPanel />
      <FormSection id="op-ready" title={t.projects.ready.title} description={t.projects.ready.text}>
        <ReadyPanel />
      </FormSection>
      <ServicesBack />
      <GuestBackupsSection />
      {pbs && <BackupServerSection />}
      <AfterLoss />
    </OperationPage>
  );
}

/** The most common request of all: a file or a guest from before. */
function BringBack() {
  const t = useT().trouble.back;
  return (
    <FormSection id="op-back" title={t.title} description={t.intro}>
      <div>
        <Button
          variant="primary"
          icon={<ArrowRight className="h-4 w-4" aria-hidden />}
          onClick={() => openPage({ view: 'bring-back' })}
        >
          {t.title}
        </Button>
      </div>
    </FormSection>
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
          onClick={() => openPage({ view: 'rebuild' })}
        >
          {t.title}
        </Button>
      </div>
    </FormSection>
  );
}
