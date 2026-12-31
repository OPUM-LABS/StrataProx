import { useT } from '../../i18n/index.ts';
import { derive } from '../../model/derive.ts';
import { useShown } from '../../store/asItRuns.ts';
import { ServicesBack } from '../services/ServicesBack.tsx';
import { FormSection } from '../ui/FormSection.tsx';
import { BackupServerSection } from './BackupServerSection.tsx';
import { GetBack } from './GetBack.tsx';
import { GuestBackups } from './GuestBackups.tsx';
import { OperationPage } from './OperationPage.tsx';
import { ReadyPanel } from './ReadyPanel.tsx';

/** Getting something back, what a loss would take along, and every VM with its backup. */
export function LossView() {
  const t = useT();
  const o = t.output.operation;
  const pbs = derive(useShown(true).config).usesPbs;
  return (
    <OperationPage title={o.loss} intro={o.lossText}>
      <GetBack />
      <FormSection id="op-ready" title={t.projects.ready.title} description={t.projects.ready.text}>
        <ReadyPanel />
      </FormSection>
      <GuestBackups />
      <ServicesBack />
      {pbs && <BackupServerSection />}
    </OperationPage>
  );
}
