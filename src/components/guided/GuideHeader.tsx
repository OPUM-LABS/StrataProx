import { ArrowLeft } from 'lucide-react';
import { useT } from '../../i18n/index.ts';
import { useProject } from '../../store/projectStore.ts';
import { Button } from '../ui/Button.tsx';

export function GuideHeader({
  title,
  intro,
  onBack,
}: {
  title: string;
  intro: string;
  onBack: () => void;
}) {
  const name = useProject((s) => s.config.meta.name);
  const t = useT().guided.updates;
  return (
    <header className="flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0 flex-1 basis-72">
        <p className="font-mono text-xs text-accent-700 dark:text-accent-400">{name}</p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight">{title}</h1>
        <p className="mt-1 max-w-3xl text-sm text-slate-600 dark:text-slate-400">{intro}</p>
      </div>
      <Button variant="ghost" icon={<ArrowLeft className="h-4 w-4" />} onClick={onBack}>
        {t.back}
      </Button>
    </header>
  );
}
