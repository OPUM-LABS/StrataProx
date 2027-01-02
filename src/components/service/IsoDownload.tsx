// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { Download } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useT } from '../../i18n/index.ts';
import { noteFetched, useFetched } from '../../lib/fetchedIso.ts';
import { isoFile, isoState, type InstallArea } from '../../lib/serviceApi.ts';
import type { IsoState } from '../../lib/serviceTypes.ts';

type Built = NonNullable<IsoState['built']>;

/** Downloads the built ISO; once that was done it steps back, so it is no open task any more. */
export function IsoLink({
  built,
  used = false,
  of = 'deploy',
}: {
  built: Built;
  used?: boolean;
  of?: InstallArea;
}) {
  const t = useT().service.deploy.auto;
  const fetched = useFetched(built.at) || used;
  return (
    <a
      href={isoFile(of)}
      download={built.name}
      onClick={() => noteFetched(built.at)}
      className={`inline-flex w-fit items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-500 ${
        fetched
          ? 'border border-slate-300 bg-white text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700'
          : 'bg-accent-500 text-slate-950 hover:bg-accent-400'
      }`}
    >
      <Download className="h-4 w-4" aria-hidden />
      {fetched ? t.fetchAgain : t.fetch}
    </a>
  );
}

/** The finished ISO where it is written to the stick, not only where it was built. */
export function IsoDownload({
  seen,
  of = 'deploy',
}: {
  of?: InstallArea;
  /** When the machines were last heard: one after the build started from it, whoever downloaded it. */
  seen: string[];
}) {
  const [built, setBuilt] = useState<Built | null>(null);
  const ready = built !== null;
  useEffect(() => {
    if (ready) return;
    let gone = false;
    const look = () =>
      void isoState(of).then(
        (s) => !gone && setBuilt(s.building?.running ? null : s.built),
        // The part that builds it says what is wrong.
        () => undefined,
      );
    look();
    // It may be built while this stands here already.
    const timer = window.setInterval(look, 5000);
    return () => {
      gone = true;
      window.clearInterval(timer);
    };
  }, [ready, of]);
  return built && <IsoLink built={built} used={seen.some((at) => at > built.at)} of={of} />;
}
