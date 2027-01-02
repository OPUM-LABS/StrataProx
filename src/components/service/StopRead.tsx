// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { Square } from 'lucide-react';
import { useState } from 'react';
import { useT } from '../../i18n/index.ts';
import { stopClusterRead, stopRead } from '../../lib/serviceApi.ts';
import { refreshConnections } from '../../store/connections.ts';
import { Button } from '../ui/Button.tsx';

/** Ends a read that runs; nothing is lost by it, so nobody is asked whether they are sure. */
export function StopRead({
  name,
  server,
  className = '',
}: {
  /** What is read; of a cluster that is read with its password, its address. */
  name: string;
  /** The connection, or several that are read at once. */
  server?: string | readonly string[] | undefined;
  className?: string;
}) {
  const t = useT().service.reads;
  const [asked, setAsked] = useState(false);
  return (
    <Button
      variant="ghost"
      className={className}
      icon={<Square className="h-3.5 w-3.5" aria-hidden />}
      aria-label={t.stopOf(name)}
      disabled={asked}
      onClick={() => {
        setAsked(true);
        // If it cannot be reached just now, it can be asked again.
        void (server ? Promise.all([server].flat().map(stopRead)) : stopClusterRead(name))
          .catch(() => undefined)
          .then(refreshConnections)
          .finally(() => setAsked(false));
      }}
    >
      {t.stop}
    </Button>
  );
}
