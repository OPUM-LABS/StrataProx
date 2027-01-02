// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { ArrowDownToLine } from 'lucide-react';
import { withRealDisks } from '../../engine/realStorage.ts';
import { useT } from '../../i18n/index.ts';
import type { DiskSet } from '../../model/schema.ts';
import { useProject } from '../../store/projectStore.ts';
import { Banner } from '../ui/Banner.tsx';
import { Button } from '../ui/Button.tsx';
import { useDisksText } from './useDisksText.ts';
import { useReal } from './useReal.ts';

/** The servers have other disks than the design says: they can be taken over. */
export function OtherDisks() {
  const { differ } = useReal();
  const servers = useProject((s) => s.servers);
  const change = useProject((s) => s.changeStorages);
  const t = useT();
  const r = t.storage.real;
  const text = useDisksText();
  const say = (s: DiskSet) =>
    text(Array.from({ length: s.disks }, () => ({ sizeTb: s.sizeTb, media: s.media, bus: '' })));
  if (differ.length === 0) return null;
  return (
    <Banner tone="info" title={r.differs}>
      <ul className="list-disc pl-5 text-sm">
        {differ.map((d) => (
          <li key={`${d.id} ${d.node}`}>
            <span className="font-mono">{d.id}</span>{' '}
            {r.difference(d.host, say(d.real), d.design ? say(d.design) : '')}
          </li>
        ))}
      </ul>
      <Button
        className="mt-2"
        variant="primary"
        icon={<ArrowDownToLine className="h-4 w-4" aria-hidden />}
        // It says what is there and changes nothing on the servers.
        onClick={() => change((c) => withRealDisks(c, servers), 'fact')}
      >
        {r.take}
      </Button>
    </Banner>
  );
}
