import { useT } from '../../i18n/index.ts';
import { OperationPage } from './OperationPage.tsx';

/** Pages about servers that run, while there are none: they say so, and nothing else. */
export function NotYet({ view }: { view: 'updates' | 'check' }) {
  const t = useT();
  return view === 'updates' ? (
    <OperationPage title={t.guided.updates.title} intro={t.guided.updates.sectionText}>
      {null}
    </OperationPage>
  ) : (
    <OperationPage title={t.output.operation.against} intro={t.output.operation.againstText}>
      {null}
    </OperationPage>
  );
}
