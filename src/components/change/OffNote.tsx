// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { ArrowRight } from 'lucide-react';
import { useT } from '../../i18n/index.ts';
import { openPage } from '../../lib/hashNav.ts';
import { useServerViews } from '../operation/useServerViews.ts';
import { Banner } from '../ui/Banner.tsx';
import { Button } from '../ui/Button.tsx';

/** With a server off, no second one may go: whoever begins work here has to know (round 28). */
export function OffNote() {
  const t = useT();
  const off = useServerViews().filter((s) => s.is === 'off');
  if (off.length === 0) return null;
  return (
    <Banner tone="error" title={t.trouble.offNow(off.map((s) => s.host).join(', '))}>
      <p>{t.projects.change.check.offFirst}</p>
      <span className="mt-2 flex flex-wrap gap-2">
        {off.map((s) => (
          <Button
            key={s.node}
            icon={<ArrowRight className="h-4 w-4" aria-hidden />}
            onClick={() => openPage({ view: 'trouble', node: s.node })}
          >
            {t.trouble.offNowGo(s.host)}
          </Button>
        ))}
      </span>
    </Banner>
  );
}
