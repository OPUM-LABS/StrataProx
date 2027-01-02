// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { ArrowRight } from 'lucide-react';
import { ownDatastore } from '../../engine/backupServerView.ts';
import { needsBackup } from '../../engine/guestCover.ts';
import { useT } from '../../i18n/index.ts';
import { openPage } from '../../lib/hashNav.ts';
import { useProject } from '../../store/projectStore.ts';
import { ServerDiffers } from '../operation/ServerDiffers.tsx';
import { useGuestCover } from '../operation/useGuestCover.ts';
import { Button } from '../ui/Button.tsx';
import { FormSection } from '../ui/FormSection.tsx';

/** How the backups of a running cluster are, in a line; all of it stands under Operation. */
export function BackupsThere() {
  const t = useT();
  const s = t.wizard.backup.there;
  const cover = useGuestCover();
  const facts = useProject((x) => x.backupServer);
  const config = useProject((x) => x.config);
  if (!cover && !facts) return null;
  const own = facts && ownDatastore(config, facts);
  const says = [
    cover?.some((c) => c.worth !== 'unknown') &&
      t.wizard.backup.stored.sum(cover.length - cover.filter(needsBackup).length, cover.length),
    own &&
      !own.failed &&
      own.totalBytes > 0 &&
      s.full(facts.host, Math.round((own.usedBytes / own.totalBytes) * 100)),
  ].filter((x) => typeof x === 'string');
  return (
    <FormSection id="backup-there" title={s.title}>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <p className="min-w-0 flex-1 basis-64 text-sm">{says.join(' ') || s.look}</p>
        <Button
          icon={<ArrowRight className="h-4 w-4" aria-hidden />}
          onClick={() => openPage({ view: 'loss' })}
        >
          {t.output.operation.loss}
        </Button>
      </div>
      {own && !own.failed && <ServerDiffers facts={facts} quiet />}
    </FormSection>
  );
}
