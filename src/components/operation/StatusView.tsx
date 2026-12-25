import { useT } from '../../i18n/index.ts';
import { hasService } from '../../lib/service.ts';
import { CheckLines } from '../output/CheckLines.tsx';
import { HistoryPanel } from '../service/HistoryPanel.tsx';
import { ReadLine } from '../service/ReadLine.tsx';
import { FormSection } from '../ui/FormSection.tsx';
import { AccessPanel } from './AccessPanel.tsx';
import { MemoryTable } from './MemoryTable.tsx';
import { OperationPage } from './OperationPage.tsx';
import { DoubtNote } from './DoubtNote.tsx';
import { useClusterState, useFailedRead } from './useOperation.ts';

/** How the servers are by their last read, how they changed, and who may do what on them. */
export function StatusView() {
  const o = useT().output.operation;
  return (
    <OperationPage title={o.health} intro={o.statusText}>
      <Health />
      {hasService && <HistoryPanel />}
      <AccessPanel />
    </OperationPage>
  );
}

/** Every check of the last read. */
function Health() {
  const c = useT().projects.change.check;
  const o = useT().output.operation;
  const state = useClusterState();
  const failedAt = useFailedRead(state.readAt);
  return (
    <FormSection
      id="op-health"
      terms={['quorum', 'corosync', 'osd']}
      title={o.lastRead}
      description={o.healthText}
    >
      <DoubtNote readAt={state.readAt} failedAt={failedAt} />
      <ReadLine primary={!state.readAt} stale={state.stale} />
      {[
        { title: c.health, lines: state.health },
        { title: c.backups, lines: state.backups },
      ]
        .filter((g) => g.lines.length > 0)
        .map((g) => (
          <div key={g.title} className="flex flex-col gap-1">
            <h3 className="text-sm font-semibold">{g.title}</h3>
            <CheckLines lines={g.lines} past={state.stale || failedAt !== undefined} />
          </div>
        ))}
      <MemoryTable />
    </FormSection>
  );
}
