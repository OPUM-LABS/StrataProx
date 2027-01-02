// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { Check, Copy, Download } from 'lucide-react';
import { useState } from 'react';
import { useDateLocale, useT } from '../../i18n/index.ts';
import { makeRecoveryCodes } from '../../lib/accessApi.ts';
import { copyText } from '../../lib/clipboard.ts';
import { downloadText } from '../../lib/download.ts';
import type { AccessState } from '../../lib/serviceTypes.ts';
import { Button } from '../ui/Button.tsx';
import { FormSection } from '../ui/FormSection.tsx';
import { ProofForm } from './ProofForm.tsx';

/** Codes for a lost phone: each signs in once. They are shown once, when they are made. */
export function RecoverySection({
  recovery,
  onChanged,
}: {
  recovery: AccessState['recovery'];
  onChanged: () => void;
}) {
  const t = useT().service.access.recovery;
  const dates = useDateLocale();
  const [open, setOpen] = useState(false);
  const [codes, setCodes] = useState<string[] | null>(null);
  const [copied, setCopied] = useState(false);
  const day = (at: string) => new Date(at).toLocaleDateString(dates, { dateStyle: 'medium' });
  const file = () => `${t.file(window.location.host)}\n\n${codes!.join('\n')}\n`;
  return (
    <FormSection id="access-recovery" title={t.title} description={t.text}>
      {codes ? (
        <div className="flex flex-col gap-3" role="status">
          <p className="text-sm font-medium">{t.shownOnce}</p>
          <ul className="grid w-fit gap-x-8 gap-y-1 rounded-md bg-slate-100 px-4 py-3 font-mono text-sm sm:grid-cols-2 dark:bg-slate-800/60">
            {codes.map((c) => (
              <li key={c}>{c}</li>
            ))}
          </ul>
          <div className="flex flex-wrap gap-2">
            <Button
              icon={<Download className="h-4 w-4" aria-hidden />}
              onClick={() => downloadText(t.fileName, file())}
            >
              {t.download}
            </Button>
            <Button
              icon={
                copied ? (
                  <Check className="h-4 w-4" aria-hidden />
                ) : (
                  <Copy className="h-4 w-4" aria-hidden />
                )
              }
              onClick={() => void copyText(codes.join('\n')).then(setCopied)}
            >
              {copied ? t.copied : t.copy}
            </Button>
            <Button
              variant="primary"
              onClick={() => {
                setCodes(null);
                setCopied(false);
              }}
            >
              {t.stored}
            </Button>
          </div>
        </div>
      ) : open ? (
        <ProofForm
          action={t.make}
          onCancel={() => setOpen(false)}
          onSubmit={async (proof) => {
            setCodes((await makeRecoveryCodes(proof)).codes);
            setOpen(false);
            onChanged();
          }}
        />
      ) : (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <Button onClick={() => setOpen(true)}>
            {recovery.madeAt === null ? t.make : t.makeNew}
          </Button>
          {recovery.madeAt !== null && (
            <p className="text-sm">
              {t.left(recovery.left, day(recovery.madeAt))}{' '}
              <span className="text-slate-600 dark:text-slate-400">{t.newVoid}</span>
            </p>
          )}
        </div>
      )}
    </FormSection>
  );
}
