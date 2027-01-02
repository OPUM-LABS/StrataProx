// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { Coffee } from 'lucide-react';
import type { ReactNode } from 'react';
import { useT } from '../../i18n/index.ts';
import {
  APP_AUTHOR,
  APP_ORG,
  APP_ORG_URL,
  APP_SINCE,
  COFFEE_URL,
  LICENCE_URL,
  SOURCE_URL,
} from '../../lib/appInfo.ts';

/**
 * The legal notices of the licence, and the no-warranty disclaimer (PLAN.md v1.11 item 1): at the
 * end of every page and of the printed plan. A version based on StrataProx keeps the credit
 * (NOTICE.md, 2) and leads to its own source. The links leave the app only when clicked.
 */
export function AppFooter({ className = '' }: { className?: string }) {
  const t = useT().app.footer;
  return (
    <footer
      className={`flex flex-wrap gap-x-4 gap-y-1 border-t border-slate-200 text-xs text-slate-600 dark:border-slate-800 dark:text-slate-400 ${className}`}
    >
      <p>
        © {APP_SINCE} {APP_AUTHOR}, <Out to={APP_ORG_URL}>{APP_ORG}</Out>
        <Dot />
        <Out to={SOURCE_URL}>{t.source}</Out>
        <Dot />
        <Out to={LICENCE_URL}>{t.licence}</Out>
        <Dot />
        <Out to={COFFEE_URL}>
          <Coffee className="h-3.5 w-3.5 self-center" aria-hidden />
          {t.coffee}
        </Out>
      </p>
      <p>{t.disclaimer}</p>
    </footer>
  );
}

const Dot = () => <span aria-hidden> · </span>;

const Out = ({ to, children }: { to: string; children: ReactNode }) => (
  <a
    href={to}
    target="_blank"
    rel="noopener noreferrer"
    className="inline-flex items-baseline gap-1 font-medium underline underline-offset-2 hover:text-slate-900 dark:hover:text-slate-200"
  >
    {children}
  </a>
);
