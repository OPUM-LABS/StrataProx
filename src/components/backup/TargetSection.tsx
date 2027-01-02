// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useState } from 'react';
import { useT } from '../../i18n/index.ts';
import {
  copyNow,
  fetchFromTarget,
  scanTarget,
  setTarget,
  targetList,
  targetOff,
} from '../../lib/backupApi.ts';
import type { BackupState } from '../../lib/backupTypes.ts';
import { Button } from '../ui/Button.tsx';
import { Commands } from '../ui/Commands.tsx';
import { Field, inputClass } from '../ui/Field.tsx';
import { FormSection } from '../ui/FormSection.tsx';
import type { Act } from './useBackup.tsx';
import { useShown } from './useShown.ts';

/** A copy of every backup on another computer, and the way back from there. */
export function TargetSection({
  state,
  act,
  onDone,
  onFetched,
}: {
  state: BackupState;
  act: Act;
  onDone: (text: string) => void;
  /** Brought here to be restored. */
  onFetched: (name: string) => void;
}) {
  const t = useT().selfBackup.target;
  const shown = useShown();
  const { target } = state;
  const [change, setChange] = useState(false);
  const [there, setThere] = useState<string[] | null>(null);
  const busy = state.working !== null;
  const here = new Set(state.files.map((f) => f.name));
  const missing = (there ?? []).filter((n) => !here.has(n));
  return (
    <FormSection id="backup-target" title={t.title} description={t.text}>
      {target && !change ? (
        <>
          <div className="text-sm">
            <p className="font-medium wrap-anywhere">
              {t.on(target.user, target.address, target.folder)}
            </p>
            <p>
              {!target.last ? t.never : target.last.problem ? null : t.ok(shown.at(target.last.at))}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              busy={state.working === 'copying'}
              disabled={busy}
              onClick={() => void act(copyNow)}
            >
              {t.now}
            </Button>
            <Button
              disabled={busy}
              onClick={() => void act(async () => setThere(await targetList()))}
            >
              {t.there}
            </Button>
            <Button variant="ghost" onClick={() => setChange(true)}>
              {t.change}
            </Button>
            <Button
              variant="danger"
              onClick={() => window.confirm(t.offConfirm) && void act(targetOff, 'locked')}
            >
              {t.off}
            </Button>
          </div>
          {there && (
            <div role="status" className="flex flex-col gap-2 text-sm">
              <p>{t.onlyThere(missing.length)}</p>
              <ul className="flex flex-col gap-1">
                {missing.map((n) => (
                  <li key={n} className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs break-all">{n}</span>
                    <Button
                      disabled={busy}
                      onClick={() =>
                        void act(() => fetchFromTarget(n)).then((ok) => ok && onFetched(n))
                      }
                    >
                      {t.fetch}
                      <span className="sr-only">: {n}</span>
                    </Button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      ) : (
        <TargetForm
          state={state}
          act={act}
          onCancel={target ? () => setChange(false) : undefined}
          onDone={() => {
            setChange(false);
            setThere(null);
            onDone(t.copied);
          }}
        />
      )}
    </FormSection>
  );
}

function TargetForm({
  state,
  act,
  onDone,
  onCancel,
}: {
  state: BackupState;
  act: Act;
  onDone: () => void;
  onCancel: (() => void) | undefined;
}) {
  const T = useT().selfBackup;
  const t = T.target;
  const old = state.target;
  const [address, setAddress] = useState(old?.address ?? '');
  const [user, setUser] = useState(old?.user ?? '');
  const [folder, setFolder] = useState(old?.folder ?? 'strataprox');
  const [password, setPassword] = useState('');
  const [found, setFound] = useState<Awaited<ReturnType<typeof scanTarget>> | null>(null);
  const [busy, setBusy] = useState(false);
  const text = (
    label: string,
    value: string,
    set: (v: string) => void,
    hint?: string,
    type = 'text',
  ) => (
    <Field label={label} hint={hint}>
      {(id, described) => (
        <input
          id={id}
          type={type}
          aria-describedby={described}
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
          value={value}
          onChange={(e) => set(e.target.value)}
          className={inputClass}
        />
      )}
    </Field>
  );
  const go = (run: () => Promise<unknown>, locks?: 'locked') => {
    setBusy(true);
    return act(run, locks).finally(() => setBusy(false));
  };
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (!found) {
          void go(async () => setFound(await scanTarget(address)));
          return;
        }
        void go(() => setTarget({ address, user, folder, hostKey: found.hostKey, password }), 'locked') // prettier-ignore
          .then(async (ok) => {
            setPassword('');
            // Whether it works shows at once, not in the night.
            if (ok && (await act(copyNow))) onDone();
          });
      }}
    >
      {!old && <p className="text-sm">{t.none}</p>}
      <div className="grid gap-4 sm:grid-cols-3">
        {text(
          t.address,
          address,
          (v) => {
            setAddress(v);
            setFound(null);
          },
          t.addressHint,
        )}
        {text(t.user, user, setUser)}
        {text(t.folder, folder, setFolder, t.folderHint)}
      </div>
      {found && (
        <>
          <div className="text-sm">
            <p>{t.fingerprint}</p>
            <p className="mt-1 font-mono break-all">{found.fingerprint}</p>
          </div>
          <div className="max-w-sm">
            {text(t.password, password, setPassword, t.passwordHint, 'password')}
          </div>
          <details className="text-sm">
            <summary className="cursor-pointer font-medium">{t.byHand}</summary>
            <Commands text={found.line} />
          </details>
        </>
      )}
      <div className="flex flex-wrap gap-2">
        <Button
          type="submit"
          variant="primary"
          busy={busy}
          disabled={busy || !address.trim() || !user.trim() || !folder.trim()}
        >
          {found ? t.save : t.look}
        </Button>
        {onCancel && (
          <Button variant="ghost" onClick={onCancel}>
            {T.make.cancel}
          </Button>
        )}
      </div>
    </form>
  );
}
