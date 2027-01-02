// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { FileUp } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useT } from '../../i18n/index.ts';
import type { CollectorText } from '../../store/takeReads.ts';

const hasFiles = (e: DragEvent) => e.dataTransfer?.types.includes('Files') ?? false;

/**
 * Files dropped anywhere on the page outside a place that takes them itself (those stop the
 * event): handed on with their text, to be told apart by what they hold.
 */
export function PageFileDrop({ onFiles }: { onFiles: (files: CollectorText[]) => void }) {
  const t = useT().projects.importCluster;
  const [over, setOver] = useState(false);
  const handle = useRef(onFiles);
  useEffect(() => {
    handle.current = onFiles;
  });
  useEffect(() => {
    const dragOver = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      setOver(true);
    };
    const leave = (e: DragEvent) => {
      // Left the window, not just one element for the next.
      if (!e.relatedTarget) setOver(false);
    };
    const drop = (e: DragEvent) => {
      setOver(false);
      if (!hasFiles(e)) return;
      e.preventDefault();
      const files = [...(e.dataTransfer?.files ?? [])];
      void Promise.all(files.map(async (f) => ({ source: f.name, text: await f.text() }))).then(
        (read) => read.length > 0 && handle.current(read),
      );
    };
    const end = () => setOver(false);
    window.addEventListener('dragover', dragOver);
    window.addEventListener('dragleave', leave);
    window.addEventListener('drop', drop);
    window.addEventListener('dragend', end);
    // Also when a place on the page takes them itself, which stops the event before it is here.
    window.addEventListener('drop', end, true);
    return () => {
      window.removeEventListener('dragover', dragOver);
      window.removeEventListener('dragleave', leave);
      window.removeEventListener('drop', drop);
      window.removeEventListener('dragend', end);
      window.removeEventListener('drop', end, true);
    };
  }, []);
  if (!over) return null;
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-6 z-50 flex justify-center px-4 print:hidden">
      <p className="flex items-center gap-2 rounded-full border-2 border-dashed border-accent-500 bg-white px-4 py-2 text-sm font-medium shadow-lg dark:bg-slate-900">
        <FileUp className="h-4 w-4 text-accent-600" aria-hidden />
        {t.dropHint}
      </p>
    </div>
  );
}
