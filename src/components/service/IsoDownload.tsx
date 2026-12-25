import { Download } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useT } from '../../i18n/index.ts';
import { isoFile, isoState } from '../../lib/serviceApi.ts';

/** The finished ISO where it is written to the stick, not only where it was built. */
export function IsoDownload() {
  const t = useT().service.deploy.auto;
  const [name, setName] = useState<string | null>(null);
  useEffect(() => {
    let gone = false;
    isoState().then(
      (s) => !gone && setName(s.built && !s.building?.running ? s.built.name : null),
      // The part that builds it says what is wrong.
      () => undefined,
    );
    return () => {
      gone = true;
    };
  }, []);
  if (!name) return null;
  return (
    <a
      href={isoFile()}
      download={name}
      className="inline-flex w-fit items-center gap-1.5 rounded-md bg-accent-500 px-3 py-1.5 text-sm font-medium text-slate-950 hover:bg-accent-400"
    >
      <Download className="h-4 w-4" aria-hidden />
      {t.fetch}
    </a>
  );
}
