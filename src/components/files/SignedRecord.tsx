// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { FileCheck2, Upload } from 'lucide-react';
import { useRef } from 'react';
import { useT } from '../../i18n/index.ts';
import { fileAddress } from '../../lib/fileApi.ts';
import { useAccess } from '../../store/access.ts';
import { useLibraryIndex } from '../../store/projectLibrary.ts';
import { useMayEdit } from '../../store/useMayEdit.ts';
import { Button } from '../ui/Button.tsx';
import { useFiles } from './useFiles.ts';

/**
 * The scan of the signed handover record, where it is said that it is signed: kept with the files
 * of the project, and adding it says that it is signed. Self-hosted only.
 */
export function SignedRecord({ onAdded }: { onAdded: () => void }) {
  const t = useT().files;
  const { activeId } = useLibraryIndex();
  const customer = useAccess().projects[activeId]?.customer ?? '';
  const mayEdit = useMayEdit();
  const { list, error, sending, send } = useFiles(customer);
  const input = useRef<HTMLInputElement>(null);
  if (!list) return null;
  // The newest one counts: signed again, it replaces the one before.
  const kept = list.files.find((f) => f.record && f.project === activeId && !f.removed);
  const mayAdd = mayEdit && list.state === 'ok';
  if (!kept && !mayAdd) return null;
  return (
    <div className="flex basis-full flex-wrap items-center gap-x-3 gap-y-2 pl-10 text-sm">
      {kept && (
        <span className="inline-flex min-w-0 items-center gap-1.5">
          <FileCheck2
            className="h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400"
            aria-hidden
          />
          {t.signed.kept}
          <a
            href={fileAddress(kept, kept.type !== undefined)}
            {...(kept.type ? { target: '_blank', rel: 'noreferrer' } : { download: kept.name })}
            className="wrap-anywhere text-accent-700 underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-accent-500 dark:text-accent-400"
          >
            {kept.name}
          </a>
        </span>
      )}
      {mayAdd && (
        <Button
          variant={kept ? 'ghost' : 'secondary'}
          icon={<Upload className="h-4 w-4" aria-hidden />}
          busy={sending !== null}
          disabled={sending !== null}
          onClick={() => input.current?.click()}
        >
          {kept ? t.signed.other : t.signed.add}
        </Button>
      )}
      <input
        ref={input}
        type="file"
        accept=".pdf,image/*"
        aria-label={t.signed.add}
        className="sr-only"
        tabIndex={-1}
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (!file) return;
          void send([file], { customer, project: activeId, kind: 'handover', record: true }).then(
            (n) => n > 0 && onAdded(),
          );
        }}
      />
      {error && (
        <p role="alert" className="basis-full text-red-700 dark:text-red-400">
          {error}
        </p>
      )}
    </div>
  );
}
