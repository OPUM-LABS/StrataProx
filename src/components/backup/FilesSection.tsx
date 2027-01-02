// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { Archive, Download, RotateCcw, Trash2, Upload } from 'lucide-react';
import { useRef, useState } from 'react';
import { useT } from '../../i18n/index.ts';
import { backupFile, removeBackup, uploadBackup } from '../../lib/backupApi.ts';
import { BACKUP_PARTS, type BackupFile, type BackupState } from '../../lib/backupTypes.ts';
import { Button } from '../ui/Button.tsx';
import { FormSection } from '../ui/FormSection.tsx';
import { MakeForm } from './MakeForm.tsx';
import type { Act } from './useBackup.tsx';
import { useShown } from './useShown.ts';

/** Lines of the list before “Show all”. */
const SHOWN = 10;

/** Every backup there is; one more by hand, or from a file. */
export function FilesSection({
  state,
  act,
  onDone,
  onRestore,
  onUploaded,
}: {
  state: BackupState;
  act: Act;
  onDone: (text: string) => void;
  onRestore: (file: BackupFile) => void;
  /** It is here to be restored, so that comes next. */
  onUploaded: (name: string) => void;
}) {
  const T = useT().selfBackup;
  const t = T.files;
  const input = useRef<HTMLInputElement>(null);
  const [making, setMaking] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [all, setAll] = useState(false);
  const shown = all ? state.files : state.files.slice(0, SHOWN);
  const busy = state.working !== null;
  return (
    <FormSection id="backup-files" title={t.title}>
      <div className="flex flex-wrap items-center gap-2">
        {!making && (
          <Button
            // First the schedule: that is what helps on the day it counts.
            variant={state.on ? 'primary' : 'secondary'}
            icon={<Archive className="h-4 w-4" aria-hidden />}
            disabled={!state.passphraseSince || busy}
            title={state.passphraseSince ? undefined : T.needPassphrase}
            onClick={() => setMaking(true)}
          >
            {T.make.title}
          </Button>
        )}
        <Button
          icon={<Upload className="h-4 w-4" aria-hidden />}
          busy={uploading}
          disabled={busy || uploading}
          title={t.uploadText}
          onClick={() => input.current?.click()}
        >
          {t.upload}
        </Button>
        <input
          ref={input}
          type="file"
          accept=".spxbackup"
          aria-label={t.upload}
          className="sr-only"
          tabIndex={-1}
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (!file) return;
            setUploading(true);
            let name = '';
            void act(async () => {
              name = await uploadBackup(file);
            })
              .then((ok) => ok && onUploaded(name))
              .finally(() => setUploading(false));
          }}
        />
      </div>
      {making && (
        <MakeForm
          act={act}
          onCancel={() => setMaking(false)}
          onDone={(name) => {
            setMaking(false);
            onDone(T.make.done(name));
          }}
        />
      )}
      {state.files.length === 0 ? (
        <p className="text-sm">{t.none}</p>
      ) : (
        <ul className="flex flex-col divide-y divide-slate-200 dark:divide-slate-800">
          {shown.map((f) => (
            <Row key={f.name} file={f} busy={busy} act={act} onRestore={() => onRestore(f)} />
          ))}
        </ul>
      )}
      {state.files.length > SHOWN && !all && (
        <div>
          <Button variant="ghost" onClick={() => setAll(true)}>
            {t.more(state.files.length)}
          </Button>
        </div>
      )}
    </FormSection>
  );
}

function Row({
  file: f,
  busy,
  act,
  onRestore,
}: {
  file: BackupFile;
  busy: boolean;
  act: Act;
  onRestore: () => void;
}) {
  const T = useT().selfBackup;
  const t = T.files;
  const shown = useShown();
  const at = shown.at(f.at);
  const what = f.some
    ? t.some
    : f.parts.length === BACKUP_PARTS.length
      ? t.all
      : f.parts.map((p) => T.parts[p].title).join(', ');
  return (
    <li className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-2.5">
      <div className="min-w-0 flex-1 basis-72">
        <p className="text-sm font-medium">{at}</p>
        <p className="text-xs text-slate-600 dark:text-slate-400">
          {[t.kinds[f.kind], shown.size(f.size), !f.damaged && what].filter(Boolean).join(' · ')}
        </p>
        {f.damaged && <p className="text-sm text-red-700 dark:text-red-400">{t.damaged}</p>}
        {f.otherPassphrase && (
          <p className="text-xs text-slate-600 dark:text-slate-400">
            {t.otherPassphrase(shown.at(f.passphraseSince))}
          </p>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {!f.damaged && (
          <Button
            icon={<RotateCcw className="h-4 w-4" aria-hidden />}
            disabled={busy}
            onClick={onRestore}
          >
            {t.restore}
            <span className="sr-only">: {at}</span>
          </Button>
        )}
        <a
          href={backupFile(f.name)}
          download={f.name}
          aria-label={`${t.download}: ${at}`}
          title={t.download}
          className="inline-flex items-center rounded-md px-3 py-2 text-slate-600 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-accent-500 dark:text-slate-300 dark:hover:bg-slate-800"
        >
          <Download className="h-4 w-4" aria-hidden />
        </a>
        <Button
          variant="danger"
          icon={<Trash2 className="h-4 w-4" aria-hidden />}
          aria-label={`${t.remove}: ${at}`}
          title={t.remove}
          disabled={busy}
          onClick={() =>
            window.confirm(t.removeConfirm(at)) && void act(() => removeBackup(f.name), 'locked')
          }
        />
      </div>
    </li>
  );
}
