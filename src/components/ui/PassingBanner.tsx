// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useEffect } from 'react';
import { Banner } from './Banner.tsx';

/** Good news about what was just done: it goes by itself once somebody opens another page. */
export function PassingBanner({ title, onGone }: { title: string; onGone: () => void }) {
  useEffect(() => {
    // What was just done may open a page itself, and that one is meant to show it.
    const from = Date.now() + 1500;
    const leave = () => {
      if (Date.now() > from) onGone();
    };
    window.addEventListener('hashchange', leave);
    return () => window.removeEventListener('hashchange', leave);
  }, [onGone]);
  return <Banner tone="success" title={title} onDismiss={onGone} />;
}
