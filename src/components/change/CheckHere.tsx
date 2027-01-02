// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { ArrowUp, RefreshCw } from 'lucide-react';
import { useT } from '../../i18n/index.ts';
import { goToSection } from '../../lib/sections.ts';
import { Button } from '../ui/Button.tsx';
import { useReading } from '../service/useReading.ts';

/** “Check” reads the servers as the box above does; without a connection it leads there. */
export function CheckHere() {
  const t = useT().projects.change.check;
  const reading = useReading('state');
  const connected = reading.cluster !== undefined || reading.backup !== undefined;
  const Icon = connected ? RefreshCw : ArrowUp;
  return (
    <Button
      className="mb-3"
      icon={<Icon className={`h-4 w-4 ${reading.busy ? 'animate-spin motion-reduce:animate-none' : ''}`} aria-hidden />} // prettier-ignore
      disabled={reading.busy}
      onClick={() => {
        goToSection('change-check');
        if (connected) void reading.read();
      }}
    >
      {t.title}
    </Button>
  );
}
