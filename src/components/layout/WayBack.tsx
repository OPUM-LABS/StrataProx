import { ArrowLeft, X } from 'lucide-react';
import { useEffect } from 'react';
import { useT } from '../../i18n/index.ts';
import { parseHash, toHash, type Route } from '../../lib/hashNav.ts';
import { pageName } from '../../lib/pageName.ts';
import { forgetWay, goBackAgain, useWayBack } from '../../lib/wayBack.ts';
import { useProject } from '../../store/projectStore.ts';
import { Button } from '../ui/Button.tsx';

/** After “Go to setting”: the way back, for as long as somebody stays in the design. */
export function WayBack({ route }: { route: Route }) {
  const t = useT();
  const from = useWayBack();
  const guests = useProject((s) => s.guests);
  const here = route.view === 'wizard';
  // The hash changes a moment before the page does.
  useEffect(() => {
    if (!here) return;
    return () => forgetWay();
  }, [here]);
  // Also when somebody went back with the browser.
  if (!from || !here || from.hash === toHash(route)) return null;
  return (
    <div className="fixed bottom-4 left-1/2 z-20 flex max-w-[calc(100vw-2rem)] -translate-x-1/2 items-center gap-1 rounded-lg border border-slate-300 bg-white p-1 dark:border-slate-600 dark:bg-slate-800 print:hidden">
      <Button
        variant="ghost"
        className="min-w-0"
        icon={<ArrowLeft className="h-4 w-4 shrink-0" aria-hidden />}
        onClick={goBackAgain}
      >
        <span className="truncate">
          {t.common.backTo(pageName(parseHash(from.hash), t, guests))}
        </span>
      </Button>
      <Button
        variant="ghost"
        icon={<X className="h-4 w-4" aria-hidden />}
        aria-label={t.common.search.close}
        title={t.common.search.close}
        onClick={forgetWay}
      />
    </div>
  );
}
