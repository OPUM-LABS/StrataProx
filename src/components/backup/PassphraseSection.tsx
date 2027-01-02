// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useState } from 'react';
import { useT } from '../../i18n/index.ts';
import { setBackupPassphrase } from '../../lib/backupApi.ts';
import { BACKUP_PASSPHRASE_MIN, type BackupState } from '../../lib/backupTypes.ts';
import { suggestPassphrase } from '../../lib/restoreChoice.ts';
import { Button } from '../ui/Button.tsx';
import { Field, inputClass } from '../ui/Field.tsx';
import { FormSection } from '../ui/FormSection.tsx';
import type { Act } from './useBackup.tsx';
import { useShown } from './useShown.ts';

/** What opens the backups. Set once, before anything else; shown nowhere afterwards. */
export function PassphraseSection({
  state,
  act,
  onDone,
}: {
  state: BackupState;
  act: Act;
  onDone: () => void;
}) {
  const t = useT().selfBackup.passphrase;
  const { at } = useShown();
  const since = state.passphraseSince;
  const [open, setOpen] = useState(false);
  const [phrase, setPhrase] = useState('');
  const [repeat, setRepeat] = useState('');
  /** Suggested ones are shown: nobody can write down what they do not see. */
  const [shown, setShown] = useState(false);
  const [noted, setNoted] = useState(false);
  const [busy, setBusy] = useState(false);
  const different = repeat !== '' && repeat !== phrase;
  const ready = phrase.length >= BACKUP_PASSPHRASE_MIN && repeat === phrase && noted;
  const type = shown ? 'text' : 'password';
  return (
    <FormSection
      id="backup-passphrase"
      title={since ? t.title : `1. ${t.title}`}
      description={t.text}
      startsFolded={since !== null}
    >
      {since && <p className="text-sm">{t.since(at(since))}</p>}
      {since && !open ? (
        <div>
          <Button onClick={() => setOpen(true)}>{t.change}</Button>
        </div>
      ) : (
        <form
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (!ready) return;
            setBusy(true);
            void act(() => setBackupPassphrase(phrase), 'locked')
              .then((ok) => {
                if (!ok) return;
                setPhrase('');
                setRepeat('');
                setNoted(false);
                setShown(false);
                setOpen(false);
                onDone();
              })
              .finally(() => setBusy(false));
          }}
        >
          {since && <p className="max-w-prose text-sm">{t.changeText}</p>}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t.label} hint={t.hint(BACKUP_PASSPHRASE_MIN)}>
              {(id, hint) => (
                <input
                  id={id}
                  aria-describedby={hint}
                  type={type}
                  autoComplete="off"
                  spellCheck={false}
                  value={phrase}
                  onChange={(e) => setPhrase(e.target.value)}
                  className={`${inputClass} font-mono`}
                />
              )}
            </Field>
            <Field label={t.repeat}>
              {(id) => (
                <input
                  id={id}
                  type={type}
                  autoComplete="off"
                  spellCheck={false}
                  value={repeat}
                  onChange={(e) => setRepeat(e.target.value)}
                  className={`${inputClass} font-mono`}
                />
              )}
            </Field>
          </div>
          {different && (
            <p role="alert" className="text-sm text-red-700 dark:text-red-400">
              {t.different}
            </p>
          )}
          <label className="flex w-fit cursor-pointer items-center gap-2.5 text-sm">
            <input
              type="checkbox"
              checked={noted}
              onChange={(e) => setNoted(e.target.checked)}
              className="h-4 w-4 accent-accent-500"
            />
            {t.noted}
          </label>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" variant="primary" busy={busy} disabled={!ready || busy}>
              {t.set}
            </Button>
            <Button
              onClick={() => {
                const next = suggestPassphrase();
                setPhrase(next);
                setRepeat(next);
                setShown(true);
                setNoted(false);
              }}
            >
              {t.suggest}
            </Button>
          </div>
        </form>
      )}
    </FormSection>
  );
}
