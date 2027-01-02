// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useState, type FormEvent } from 'react';
import { useT } from '../../i18n/index.ts';
import { beginAuthenticator, confirmAuthenticator } from '../../lib/accessApi.ts';
import { Button } from '../ui/Button.tsx';
import { Field, inputClass } from '../ui/Field.tsx';
import { FormSection } from '../ui/FormSection.tsx';
import { ProofForm } from './ProofForm.tsx';
import { useAccessError } from './useAccessError.ts';

type Move = Awaited<ReturnType<typeof beginAuthenticator>>;

/** Another phone or app for the codes: the old one counts until the new one shows a right code. */
export function AuthenticatorSection({ onChanged }: { onChanged: () => void }) {
  const t = useT().service.access.authenticator;
  const [open, setOpen] = useState(false);
  const [move, setMove] = useState<Move | null>(null);
  const close = () => {
    setOpen(false);
    setMove(null);
  };
  return (
    <FormSection id="access-authenticator" title={t.title} description={t.text}>
      {move ? (
        <Confirm
          move={move}
          onCancel={close}
          onDone={() => {
            close();
            onChanged();
          }}
        />
      ) : open ? (
        <ProofForm
          action={t.next}
          onCancel={close}
          onSubmit={async (proof) => setMove(await beginAuthenticator(proof))}
        />
      ) : (
        <div>
          <Button onClick={() => setOpen(true)}>{t.change}</Button>
        </div>
      )}
    </FormSection>
  );
}

function Confirm({
  move,
  onCancel,
  onDone,
}: {
  move: Move;
  onCancel: () => void;
  onDone: () => void;
}) {
  const { access, page } = useT().service;
  const t = access.authenticator;
  const why = useAccessError();
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    confirmAuthenticator(code)
      .then(onDone, (x: unknown) => {
        setError(why(x));
        setCode('');
      })
      .finally(() => setBusy(false));
  };
  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <p className="text-sm">{t.scan}</p>
      <div className="flex flex-wrap items-start gap-6">
        <img
          src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(move.qr)}`}
          alt={page.qr}
          width={200}
          height={200}
          className="rounded-sm"
        />
        <div className="flex min-w-0 flex-1 basis-64 flex-col gap-4">
          {/* A phone cannot scan what it shows itself. */}
          <a
            href={move.uri}
            className="w-fit text-sm font-medium text-accent-700 underline underline-offset-2 dark:text-accent-400 [@media(hover:hover)_and_(pointer:fine)]:hidden"
          >
            {page.openApp}
          </a>
          <p className="text-sm">
            {page.key}:{' '}
            <span className="font-mono break-words">{move.key.match(/.{4}/g)?.join(' ')}</span>
          </p>
          <Field label={t.newCode}>
            {(id) => (
              <input
                id={id}
                inputMode="numeric"
                autoComplete="one-time-code"
                required
                autoFocus
                maxLength={7}
                value={code}
                onChange={(e) => setCode(e.target.value)}
                className={`${inputClass} max-w-40 font-mono`}
              />
            )}
          </Field>
        </div>
      </div>
      {error && (
        <p role="alert" className="text-sm text-red-700 dark:text-red-400">
          {error}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant="primary" busy={busy} disabled={busy}>
          {t.finish}
        </Button>
        <Button type="button" variant="ghost" onClick={onCancel}>
          {t.keep}
        </Button>
      </div>
    </form>
  );
}
