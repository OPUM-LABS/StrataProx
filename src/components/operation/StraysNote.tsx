// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { ArrowRight } from 'lucide-react';
import { useMemo } from 'react';
import { useT } from '../../i18n/index.ts';
import { openPage } from '../../lib/hashNav.ts';
import { allStrays, type Strays } from '../../lib/strays.ts';
import { useProject } from '../../store/projectStore.ts';
import { useMayEdit } from '../../store/useMayEdit.ts';
import { Banner } from '../ui/Banner.tsx';
import { Button } from '../ui/Button.tsx';

/** Guests a round has moved away and that are not back, with the way back; `node` = only of this server. */
export function StraysNote({ node }: { node?: number }) {
  const config = useProject((s) => s.config);
  const servers = useProject((s) => s.servers);
  const leftRound = useProject((s) => s.leftRound);
  const busy = useProject((s) => s.updateRound !== undefined);
  const resume = useProject((s) => s.resumeLeft);
  const forget = useProject((s) => s.forgetLeft);
  const all = useMemo(() => allStrays({ config, servers, ...(leftRound && { leftRound }) }), [config, servers, leftRound]); // prettier-ignore
  if (busy) return null;
  return (
    <>
      {all
        .filter((x) => node === undefined || x.node === node)
        .map((x) => (
          <OneNote
            key={x.node}
            strays={x}
            onBack={() => {
              resume(x.node);
              openPage({ view: 'maintenance', node: x.node });
            }}
            onStay={() => forget(x.node)}
          />
        ))}
    </>
  );
}

function OneNote({
  strays: { host, guests },
  onBack,
  onStay,
}: {
  strays: Strays;
  onBack: () => void;
  onStay: () => void;
}) {
  const t = useT().home.open;
  const mayEdit = useMayEdit();
  return (
    <Banner tone="warning" title={t.strays(guests.length, host)}>
      <p>
        {t.straysText(guests.map((g) => `${g.name || g.id} (${g.at || t.strayOff})`).join(', '))}
      </p>
      {mayEdit && (
        <div className="mt-2 flex flex-wrap gap-2">
          <Button
            variant="primary"
            icon={<ArrowRight className="h-4 w-4" aria-hidden />}
            onClick={onBack}
          >
            {t.straysBack}
          </Button>
          <Button onClick={onStay}>{t.straysStay}</Button>
        </div>
      )}
    </Banner>
  );
}
