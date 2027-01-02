// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { FileUp } from 'lucide-react';
import { useId, useRef, useState } from 'react';
import { useDateLocale, useT } from '../../i18n/index.ts';
import { forgetCertificate, takeCertificate } from '../../lib/accessApi.ts';
import { canDeploy } from '../../lib/service.ts';
import type { CertificateState } from '../../lib/serviceTypes.ts';
import { Button } from '../ui/Button.tsx';
import { inputClass } from '../ui/Field.tsx';
import { FormSection } from '../ui/FormSection.tsx';
import { UnlockedForm, type Unlocking } from './Unlock.tsx';

const DAY = 24 * 3600_000;

/** The certificate of this page: what it is, one of your own, or StrataProx's own again. */
export function CertificateSection({
  certificate: c,
  unlocking,
  onChanged,
}: {
  certificate: CertificateState;
  unlocking: Unlocking;
  onChanged: (text: string) => void;
}) {
  const t = useT().service.access.certificate;
  const dates = useDateLocale();
  const [open, setOpen] = useState<'use' | 'forget' | null>(null);
  const [cert, setCert] = useState('');
  const [key, setKey] = useState('');
  // Asked once: the page shows what was true when it opened.
  const [now] = useState(() => Date.now());
  const days = Math.floor((Date.parse(c.until) - now) / DAY);
  const until = new Date(c.until).toLocaleDateString(dates, { dateStyle: 'medium' });
  const close = () => {
    setOpen(null);
    setCert('');
    setKey('');
  };
  const rows: [string, string, boolean?][] = [
    [t.madeBy, c.selfMade ? t.itself : c.issuer || '–'],
    [t.until, until],
    [t.names, c.names.join(', ') || '–'],
    [t.fingerprint, c.fingerprint, true],
  ];
  return (
    <FormSection
      id="access-certificate"
      title={t.title}
      description={c.selfMade ? t.selfMade : t.own}
    >
      <dl className="grid grid-cols-[minmax(0,1fr)] gap-x-6 gap-y-2 text-sm sm:grid-cols-[max-content_minmax(0,1fr)]">
        {rows.map(([name, value, mono]) => (
          <div key={name} className="contents">
            <dt className="text-slate-600 dark:text-slate-400">{name}</dt>
            <dd
              className={`min-w-0 [overflow-wrap:anywhere] ${mono ? 'font-mono text-xs leading-5' : ''}`}
            >
              {value}
            </dd>
          </div>
        ))}
      </dl>
      {c.unusable && <p className="text-sm text-amber-800 dark:text-amber-300">{t.unusable}</p>}
      {/* StrataProx renews its own by itself. */}
      {!c.selfMade && days < 30 && (
        <p className="text-sm text-amber-800 dark:text-amber-300">{t.ends(Math.max(0, days))}</p>
      )}
      {!c.selfMade && !c.covers && (
        <p className="text-sm text-amber-800 dark:text-amber-300">
          {t.notCovered(window.location.hostname)}
        </p>
      )}
      {open === null ? (
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => setOpen('use')}>{c.selfMade ? t.use : t.replace}</Button>
          {(!c.selfMade || c.unusable) && (
            <Button variant="ghost" onClick={() => setOpen('forget')}>
              {t.forget}
            </Button>
          )}
        </div>
      ) : open === 'use' ? (
        <UnlockedForm
          unlocking={unlocking}
          action={t.useNow}
          onCancel={close}
          onSubmit={async () => {
            await takeCertificate(cert, key);
            close();
            onChanged(t.used);
          }}
        >
          <p className="text-sm">{t.how}</p>
          {canDeploy && <p className="text-sm">{t.iso}</p>}
          <div className="grid gap-4 sm:grid-cols-2">
            <PemField label={t.cert} hint={t.certHint} value={cert} onChange={setCert} />
            <PemField label={t.key} hint={t.keyHint} value={key} onChange={setKey} />
          </div>
        </UnlockedForm>
      ) : (
        <UnlockedForm
          unlocking={unlocking}
          action={t.forget}
          onCancel={close}
          onSubmit={async () => {
            await forgetCertificate();
            close();
            onChanged(t.forgotten);
          }}
        >
          <p className="text-sm">{t.forgetText}</p>
        </UnlockedForm>
      )}
    </FormSection>
  );
}

/** Text of a PEM file: chosen or pasted. */
function PemField({
  label,
  hint,
  value,
  onChange,
}: {
  label: string;
  hint: string;
  value: string;
  onChange: (text: string) => void;
}) {
  const t = useT().service.access.certificate;
  const id = useId();
  const file = useRef<HTMLInputElement>(null);
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label htmlFor={id} className="text-sm font-medium">
          {label}
        </label>
        <Button
          type="button"
          variant="ghost"
          icon={<FileUp className="h-4 w-4" aria-hidden />}
          onClick={() => file.current?.click()}
        >
          {t.file}
          <span className="sr-only">: {label}</span>
        </Button>
        <input
          ref={file}
          type="file"
          accept=".pem,.crt,.cer,.key"
          hidden
          onChange={(e) => {
            const chosen = e.target.files?.[0];
            e.target.value = '';
            if (chosen) void chosen.text().then(onChange);
          }}
        />
      </div>
      <textarea
        id={id}
        aria-describedby={`${id}-hint`}
        required
        rows={5}
        spellCheck={false}
        autoComplete="off"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={`${inputClass} font-mono text-xs`}
      />
      <p id={`${id}-hint`} className="text-xs text-slate-600 dark:text-slate-400">
        {hint}
      </p>
    </div>
  );
}
