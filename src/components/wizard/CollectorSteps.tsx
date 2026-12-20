import { COLLECTOR_FILENAME, COLLECTOR_SCRIPT } from '../../engine/collectorScript.ts';
import { useT } from '../../i18n/index.ts';
import { CodeBlock } from '../ui/CodeBlock.tsx';
import { Commands } from '../ui/Commands.tsx';
import { CollectorInput, type CollectorText } from './CollectorInput.tsx';

/**
 * The collector the same way wherever servers are read: the command to run, the script, what
 * it reads, and where its file goes in. Only the command and what the file is for differ.
 */
export function CollectorSteps({
  command,
  onLoad,
  peers,
  service = true,
  input = true,
}: {
  /** Without it: one server of a cluster reads all; before a cluster, it names the others. */
  command?: string;
  onLoad: (items: CollectorText[]) => void;
  peers?: string[];
  /** With the self-hosted service, also reading the servers from here. */
  service?: boolean;
  /** Without the place to load the file, which the page has elsewhere. */
  input?: boolean;
}) {
  const t = useT().wizard.inventory;
  const s = t.steps;
  const commands =
    command ??
    [
      s.cluster,
      `bash ${COLLECTOR_FILENAME} --cluster`,
      s.hosts,
      `bash ${COLLECTOR_FILENAME} --hosts pve2,pve3`,
    ].join('\n');
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-2">
        {input && <h3 className="text-sm font-semibold">{t.steps.run}</h3>}
        <Commands text={commands} />
        <CodeBlock
          title={t.script}
          description={t.steps.scriptHint}
          code={COLLECTOR_SCRIPT}
          filename={COLLECTOR_FILENAME}
          foldable
        />
        <p className="text-xs text-slate-600 dark:text-slate-400">{t.steps.privacy}</p>
      </div>
      {input && (
        <div className="flex flex-col gap-2">
          <h3 className="text-sm font-semibold">{t.steps.load}</h3>
          <CollectorInput onLoad={onLoad} peers={peers} service={service} />
        </div>
      )}
    </div>
  );
}
