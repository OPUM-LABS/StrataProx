// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { MovedUnread } from '../moves/MovedUnread.tsx';
import { useEffect } from 'react';
import { goToElement } from '../../lib/focusField.ts';
import { toHash } from '../../lib/hashNav.ts';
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
export function LossView({ guest }: { guest?: number | undefined }) {
  const t = useT();
  const o = t.output.operation;
  useEffect(() => {
    // Straight to where a backup of it is made.
    if (guest !== undefined) goToElement(toHash({ view: 'loss', guest }), ['#backup-now', '[data-section="guest-backups"]']); // prettier-ignore
  }, [guest]);
  const pbs = derive(useShown(true).config).usesPbs;
  return (
    <OperationPage title={o.loss} intro={o.lossText}>
      <GetBack />
      <MovedUnread />
      <FormSection id="op-ready" title={t.projects.ready.title} description={t.projects.ready.text}>
        <ReadyPanel />
      </FormSection>
      <GuestBackups guest={guest} />
      <ServicesBack />
      {pbs && <BackupServerSection />}
    </OperationPage>
  );
}
