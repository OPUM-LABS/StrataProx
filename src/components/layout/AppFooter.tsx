import { Coffee } from 'lucide-react';
import { useT } from '../../i18n/index.ts';
import { APP_AUTHOR, APP_ORG, APP_ORG_URL, COFFEE_URL } from '../../lib/appInfo.ts';

/**
 * Credit and the no-warranty disclaimer (PLAN.md v1.11 item 1): at the end of every page and
 * of the printed plan. The links leave the app only when clicked.
 */
export function AppFooter({ className = '' }: { className?: string }) {
  const t = useT().app.footer;
  return (
    <footer
      className={`flex flex-wrap gap-x-4 gap-y-1 border-t border-slate-200 text-xs text-slate-600 dark:border-slate-800 dark:text-slate-400 ${className}`}
    >
      <p>
        {t.madeBy} {APP_AUTHOR},{' '}
        <a
          href={APP_ORG_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="font-medium underline underline-offset-2 hover:text-slate-900 dark:hover:text-slate-200"
        >
          {APP_ORG}
        </a>
        <span aria-hidden> · </span>
        <a
          href={COFFEE_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-baseline gap-1 font-medium underline underline-offset-2 hover:text-slate-900 dark:hover:text-slate-200"
        >
          <Coffee className="h-3.5 w-3.5 self-center" aria-hidden />
          {t.coffee}
        </a>
      </p>
      <p>{t.disclaimer}</p>
    </footer>
  );
}
