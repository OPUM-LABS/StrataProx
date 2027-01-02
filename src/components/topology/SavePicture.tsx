// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useShown } from '../../store/asItRuns.ts';
import { Download } from 'lucide-react';
import { useState } from 'react';
import { savedTopologySvg } from '../../engine/topologySvg.ts';
import { useNetworkPlan } from '../../engine/useNetworkPlan.ts';
import { useDateLocale, useLocale, useT } from '../../i18n/index.ts';
import { downloadBytes } from '../../lib/download.ts';
import { fileSlug } from '../../engine/markdownExport.ts';
import { svgToPng } from '../../lib/svgPng.ts';

/** Saves the drawing where it is shown: light as in the documents, laid out as in the full view. */
export function SavePicture() {
  const t = useT().wizard.topology;
  const locale = useLocale();
  const dates = useDateLocale();
  const { config, servers } = useShown();
  const plan = useNetworkPlan();
  const [state, setState] = useState<'busy' | 'failed' | null>(null);
  const save = async () => {
    setState('busy');
    try {
      const { blob } = await svgToPng(
        savedTopologySvg(
          config,
          plan,
          locale,
          servers,
          new Date().toLocaleDateString(dates, { dateStyle: 'medium' }),
        ),
      );
      const data = new Uint8Array(await blob.arrayBuffer());
      downloadBytes(`${fileSlug(config.meta.name)}-diagram.png`, data, 'image/png');
      setState(null);
    } catch {
      setState('failed');
    }
  };
  return (
    <button
      type="button"
      disabled={state === 'busy'}
      onClick={() => void save()}
      className="inline-flex shrink-0 items-center gap-1 rounded-sm px-2 py-1 text-xs text-slate-600 hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-accent-500 disabled:opacity-60 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white print:hidden"
    >
      <Download className="h-3.5 w-3.5" aria-hidden />
      <span role="status">{state === 'failed' ? t.saveFailed : t.save}</span>
    </button>
  );
}
