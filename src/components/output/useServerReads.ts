import { useState } from 'react';
import { readCollectorFile } from '../../engine/collector.ts';
import { nodeInfo } from '../../engine/networkRenderer.ts';
import { matchNode } from '../../engine/serverImport.ts';
import type { CheckLine } from '../../engine/verifyServers.ts';
import { useT } from '../../i18n/index.ts';
import { useProject } from '../../store/projectStore.ts';
import type { CollectorText } from '../wizard/CollectorInput.tsx';

/** Keeps collector files as the servers' newest read, without changing the plan. */
export function useServerReads() {
  const t = useT();
  const c = t.output.check;
  const config = useProject((s) => s.config);
  const storeServer = useProject((s) => s.storeServer);
  const [messages, setMessages] = useState<CheckLine[]>([]);
  const load = (items: CollectorText[]) => {
    const out: CheckLine[] = [];
    for (const { source, text } of items)
      for (const { host, parse } of readCollectorFile(text)) {
        const name = host || source;
        if (!parse.ok) {
          const e = t.wizard.inventory.errors;
          const why =
            parse.error === 'unreachable' ? e.unreachable(parse.detail ?? '') : e[parse.error];
          out.push({ state: 'fail', text: `${name}: ${why}` });
          continue;
        }
        const node = matchNode(config, parse.value);
        if (node === null) {
          out.push({ state: 'fail', text: c.unmatched(parse.value.host) });
          continue;
        }
        storeServer(node, parse.value);
        out.push({
          state: 'pass',
          text: c.loaded(parse.value.host, nodeInfo(config, node).hostname),
        });
      }
    setMessages(out);
    return out;
  };
  return { messages, load };
}
