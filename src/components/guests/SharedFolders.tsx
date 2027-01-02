// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { Plus, Trash2 } from 'lucide-react';
import { DEFAULT_FOLDER } from '../../engine/guestGuide.ts';
import { mappingsOf } from '../../engine/deviceChoice.ts';
import { useProject } from '../../store/projectStore.ts';
import { useT } from '../../i18n/index.ts';
import { zodParser } from '../../lib/parsers.ts';
import {
  GuestPathSchema,
  HostPathSchema,
  MAX_FOLDERS,
  type GuestKind,
  type SharedFolder,
} from '../../model/guests.ts';
import { Button } from '../ui/Button.tsx';
import { Field } from '../ui/Field.tsx';
import { PanelRow, SubPanel } from '../ui/SubPanel.tsx';
import { Toggle } from '../ui/Toggle.tsx';
import { ValidatedInput } from '../ui/ValidatedInput.tsx';

const parseHostPath = zodParser(HostPathSchema);

/** A folder whose paths no other one uses yet. */
function nextFolder(folders: readonly SharedFolder[], paths: readonly string[]): SharedFolder {
  const taken = (f: SharedFolder) =>
    paths.includes(f.guest) || folders.some((x) => x.host === f.host || x.guest === f.guest);
  let next = DEFAULT_FOLDER;
  for (let n = 2; taken(next); n++)
    next = { ...DEFAULT_FOLDER, host: `/mnt/bindmounts/folder${n}`, guest: `/mnt/folder${n}` };
  return next;
}

/** The folders of the host that the guest sees too: add, change, remove. */
export function SharedFolders({
  kind,
  folders,
  taken,
  onChange,
}: {
  kind: GuestKind;
  folders: readonly SharedFolder[];
  /** Paths in the guest that its disks use. */
  taken: readonly string[];
  onChange: (folders: SharedFolder[]) => void;
}) {
  const b = useT().guests.builder;
  const f = b.fields;
  const t = b.folders;
  const servers = useProject((s) => s.servers);
  // A container mounts a folder by its path and knows no mappings.
  const mapped = (kind === 'container' ? [] : mappingsOf(servers))
    .filter((m) => m.type === 'dir')
    .flatMap((m) => {
      const host = HostPathSchema.safeParse(m.maps[0]?.path);
      const used = m.maps.some((x) => folders.some((y) => y.host === x.path));
      return host.success && !used
        ? [{ id: m.id, folder: { host: host.data, guest: `/mnt/${m.id}`, nested: false } }]
        : [];
    });
  return (
    <section aria-label={t.title} className="flex flex-col gap-3">
      <div>
        <h3 className="text-sm font-medium">{t.title}</h3>
        <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">{t.hint}</p>
      </div>
      {folders.map((folder, i) => {
        const patch = (p: Partial<SharedFolder>) =>
          onChange(folders.map((x, j) => (j === i ? { ...x, ...p } : x)));
        // Two folders at one place would hide each other.
        const parseGuest = zodParser(
          GuestPathSchema.refine(
            (p) => !taken.includes(p) && !folders.some((x, j) => j !== i && x.guest === p),
            {
              error: 'Another folder already uses this path',
            },
          ),
        );
        return (
          <SubPanel
            key={i}
            title={folder.host}
            meta={
              <Button
                variant="danger"
                icon={<Trash2 className="h-4 w-4" aria-hidden />}
                onClick={() => onChange(folders.filter((_, j) => j !== i))}
              >
                {t.remove(folder.host.split('/').at(-1)!)}
              </Button>
            }
          >
            <PanelRow cols={2}>
              <Field label={f.folderHost}>
                {(id) => (
                  <ValidatedInput
                    id={id}
                    mono
                    value={folder.host}
                    parse={parseHostPath}
                    onCommit={(host) => patch({ host })}
                  />
                )}
              </Field>
              {kind !== 'windows' && (
                <Field label={f.folderGuest}>
                  {(id) => (
                    <ValidatedInput
                      id={id}
                      mono
                      value={folder.guest}
                      parse={parseGuest}
                      onCommit={(guest) => patch({ guest })}
                    />
                  )}
                </Field>
              )}
            </PanelRow>
            {kind === 'container' && (
              <PanelRow>
                <Toggle
                  label={f.folderNested}
                  checked={folder.nested}
                  onChange={(nested) => patch({ nested })}
                />
              </PanelRow>
            )}
          </SubPanel>
        );
      })}
      {mapped.length > 0 && folders.length < MAX_FOLDERS && (
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="text-slate-600 dark:text-slate-400">{t.mapped}</span>
          {mapped.map((m) => (
            <Button
              key={m.id}
              className="px-2! py-1! text-xs!"
              icon={<Plus className="h-3.5 w-3.5" aria-hidden />}
              onClick={() => onChange([...folders, m.folder])}
            >
              {m.id}
            </Button>
          ))}
        </div>
      )}
      {folders.length < MAX_FOLDERS && (
        <Button
          className="self-start"
          icon={<Plus className="h-4 w-4" aria-hidden />}
          onClick={() => onChange([...folders, nextFolder(folders, taken)])}
        >
          {t.add}
        </Button>
      )}
    </section>
  );
}
