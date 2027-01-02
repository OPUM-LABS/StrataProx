// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { Power } from 'lucide-react';
import { placeOf } from '../../engine/bareServers.ts';
import { allNodes } from '../../engine/networkRenderer.ts';
import { useT } from '../../i18n/index.ts';
import { letGo } from '../../lib/serviceApi.ts';
import { useLibraryIndex } from '../../store/projectLibrary.ts';
import { useProject } from '../../store/projectStore.ts';
import { Banner } from '../ui/Banner.tsx';
import { Button } from '../ui/Button.tsx';
import { useReadingState } from './useReadingState.ts';

/**
 * Where servers are installed: those that stayed on after they were read. Nobody has to walk back
 * to them and start them once more; they only have to be told to go on.
 */
export function StillOn() {
  const t = useT().portFinder.still;
  const { activeId } = useLibraryIndex();
  const { state, act, working, error, dismiss } = useReadingState(activeId);
  const servers = useProject((s) => s.servers);
  const config = useProject((s) => s.config);
  if (error) return <Banner tone="error" title={error} onDismiss={dismiss} />;
  if (!state?.installs || state.live.length === 0) return null;
  const nodes = allNodes(config);
  const hosts = state.live.map((id) => {
    const read = state.machines.find((x) => x.id === id);
    const node = read && placeOf(servers, read.facts, nodes.length);
    return node ? nodes[node - 1]!.hostname : t.unnamed;
  });
  return (
    <Banner tone="info" title={t.title(hosts.sort().join(', '), hosts.length)}>
      <p>{t.text}</p>
      <Button
        className="mt-2"
        variant="primary"
        icon={<Power className="h-4 w-4" aria-hidden />}
        busy={working}
        onClick={() =>
          void act(async () => {
            for (const id of state.live) await letGo(id);
          })
        }
      >
        {t.goOn(hosts.length)}
      </Button>
    </Banner>
  );
}
