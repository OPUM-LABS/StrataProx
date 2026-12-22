import { FolderPlus, Link2Off } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useT } from '../../i18n/index.ts';
import { decodeShare, shareContents, type ShareResult } from '../../lib/shareLink.ts';
import { projectLibrary, type LibraryResult } from '../../store/projectLibrary.ts';
import { ShareContents } from '../output/ShareContents.tsx';
import { Button } from '../ui/Button.tsx';

/**
 * A shared link was opened (PLAN.md v1.5 item 7): read the project from it, say what it is,
 * and add it as a new project only when asked. Nothing is replaced. The app keys it by the
 * link data, so another link starts afresh.
 */
export function OpenShared({
  payload,
  onDone,
}: {
  payload: string;
  /** null: the user chose not to open it. */
  onDone: (result: LibraryResult | null) => void;
}) {
  const [result, setResult] = useState<ShareResult | null>(null);
  const t = useT();
  const o = t.projects.openLink;
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    let current = true;
    void decodeShare(payload).then((r) => {
      if (current) setResult(r);
    });
    return () => {
      current = false;
    };
  }, [payload]);

  // Move focus to the question (or the error) once it is known.
  useEffect(() => {
    if (result) heading.current?.focus();
  }, [result]);

  const box =
    'mx-auto flex w-full max-w-2xl flex-col gap-4 rounded-xl border p-6 border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900/60';

  if (!result)
    return (
      <section className={box} aria-busy="true">
        <p className="text-sm text-slate-600 dark:text-slate-400">{o.reading}</p>
      </section>
    );

  if (!result.ok) {
    const e = result.error;
    return (
      <section className={box}>
        <h1
          ref={heading}
          tabIndex={-1}
          className="flex items-center gap-2 text-lg font-semibold outline-none"
        >
          <Link2Off className="h-5 w-5 text-red-600 dark:text-red-400" aria-hidden />
          {o.failed}
        </h1>
        <p className="text-sm">
          {e.kind === 'damaged' ? o.damaged : e.kind === 'version' ? o.version : o.invalid}
        </p>
        {e.kind === 'invalid' && (
          <ul className="list-disc space-y-0.5 pl-5 font-mono text-xs">
            {e.errors.slice(0, 5).map((x) => (
              <li key={x}>{t.common.validationError(x)}</li>
            ))}
          </ul>
        )}
        <div>
          <Button onClick={() => onDone(null)}>{t.projects.compareView.back}</Button>
        </div>
      </section>
    );
  }

  const project = result.project;
  return (
    <section className={box}>
      <h1 ref={heading} tabIndex={-1} className="text-lg font-semibold outline-none">
        {o.title}
      </h1>
      <p className="text-sm font-medium">{o.found(project.config.meta.name)}</p>
      <p className="text-sm text-slate-600 dark:text-slate-400">{o.explain}</p>
      <div role="group" aria-label={t.projects.share.holds} className="flex flex-col gap-1">
        <p className="text-sm font-medium">{t.projects.share.holds}</p>
        <ShareContents contents={shareContents(project)} />
      </div>
      <div className="flex flex-wrap gap-2">
        <Button
          variant="primary"
          icon={<FolderPlus className="h-4 w-4" />}
          onClick={() => onDone(projectLibrary().add(project))}
        >
          {o.open}
        </Button>
        <Button variant="ghost" onClick={() => onDone(null)}>
          {o.cancel}
        </Button>
      </div>
    </section>
  );
}
