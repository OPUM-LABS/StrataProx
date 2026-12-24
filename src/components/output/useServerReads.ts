import { useState } from 'react';
import { readCollectorFile } from '../../engine/collector.ts';
import { nodeInfo } from '../../engine/networkRenderer.ts';
import { matchNode } from '../../engine/serverImport.ts';
import type { CheckLine } from '../../engine/verifyServers.ts';
import { useT } from '../../i18n/index.ts';
import { projectLibrary, useLibraryIndex } from '../../store/projectLibrary.ts';
import { useProject } from '../../store/projectStore.ts';
import type { CollectorText } from '../wizard/CollectorInput.tsx';

/** Keeps collector files as the servers' newest read, without changing the plan. */
export function useServerReads() {
  const t = useT();
  const c = t.output.check;
  const config = useProject((s) => s.config);
  const change = useProject((s) => s.change);
  const storeServer = useProject((s) => s.storeServer);
  const storeBackupServer = useProject((s) => s.storeBackupServer);
  const completeByRead = useProject((s) => s.completeByRead);
  const [messages, setMessages] = useState<CheckLine[]>([]);
  const { activeId } = useLibraryIndex();
  const load = (items: CollectorText[]) => {
    const out: CheckLine[] = [];
    // Another project was opened while it ran: it is not about that one.
    if (projectLibrary().getIndex().activeId !== activeId) return out;
    for (const { source, text } of items)
      for (const { host, parse, backup } of readCollectorFile(text)) {
        const name = host || source;
        if (backup) storeBackupServer(backup);
        if (!parse.ok && parse.error === 'backupServer') {
          out.push({ state: 'pass', text: c.backupServer(backup!.host) });
          continue;
        }
        if (!parse.ok) {
          const e = t.wizard.inventory.errors;
          const why =
            parse.error === 'unreachable' ? e.unreachable(parse.detail ?? '') : e[parse.error];
          out.push({ state: 'fail', text: `${name}: ${why}` });
          continue;
        }
        // While a change is open, a server that leaves is only known from the state before.
        const before = change && matchNode(change.before, parse.value);
        const node = before ?? matchNode(config, parse.value);
        if (node === null) {
          out.push({ state: 'fail', text: c.unmatched(parse.value.host) });
          continue;
        }
        storeServer(node, parse.value);
        out.push({
          state: 'pass',
          text: c.loaded(
            parse.value.host,
            nodeInfo(before && change ? change.before : config, node).hostname,
          ),
        });
      }
    if (out.some((l) => l.state === 'pass')) completeByRead();
    setMessages(out);
    return out;
  };
  return { messages, load };
}
