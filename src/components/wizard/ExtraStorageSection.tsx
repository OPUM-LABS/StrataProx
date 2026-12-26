import type { ReactNode } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { useT } from '../../i18n/index.ts';
import { derive, isTwoSites, sanPortSpeed, usesHba } from '../../model/derive.ts';
import {
  CONTENT_BY_KIND,
  canAddExtra,
  changeBlockProtocol,
  changeKind,
  contentOf,
  idProblem,
  isLocal,
  kindBlocked,
  newExtraStorage,
} from '../../model/extraStorage.ts';
import {
  EXTRA_KINDS,
  MAX_EXTRA_STORAGES,
  SAN_PORT_SPEEDS,
  SAN_PROTOCOLS,
  StorageIdSchema,
  type ExtraKind,
  type ExtraStorage,
  type StorageContent,
} from '../../model/schema.ts';
import { useProject } from '../../store/projectStore.ts';
import { Button } from '../ui/Button.tsx';
import { Field } from '../ui/Field.tsx';
import { FormSection } from '../ui/FormSection.tsx';
import { InactiveNote } from '../ui/InactiveNote.tsx';
import { NumberStepper } from '../ui/NumberStepper.tsx';
import { Segmented } from '../ui/Segmented.tsx';
import { PanelRow, SubPanel } from '../ui/SubPanel.tsx';
import { ServerPick } from './ServerPick.tsx';
import { ValidatedInput } from '../ui/ValidatedInput.tsx';

/**
 * Storages next to the main one (PLAN.md v1.13 item 3): an add button and one sub-panel per
 * storage, with its type, its Proxmox ID, the settings of its type and what it holds.
 * `children`: settings these storages share.
 */
export function ExtraStorageSection({ children }: { children?: ReactNode }) {
  const config = useProject((s) => s.config);
  const update = useProject((s) => s.updateStorage);
  const t = useT();
  const x = t.storage.step.extra;
  const extra = config.storage.extra;
  const set = (next: ExtraStorage[]) => update({ extra: next });
  const patch = (i: number, entry: ExtraStorage) => set(extra.map((e, k) => (k === i ? entry : e)));
  // The first kind that can be added: a NAS always can.
  const add = () => set([...extra, newExtraStorage(config, 'shared-file')]);

  return (
    <FormSection id="extra-storage" title={x.title} field="storage.extra">
      <p className="text-sm text-slate-600 dark:text-slate-400">{x.intro}</p>
      {extra.length === 0 && <p className="text-sm text-slate-600 dark:text-slate-400">{x.none}</p>}
      {extra.map((entry, i) => (
        <ExtraPanel
          key={i}
          index={i}
          entry={entry}
          onChange={(e) => patch(i, e)}
          onRemove={() => set(extra.filter((_, k) => k !== i))}
        />
      ))}
      <div className="flex flex-wrap items-center gap-3">
        <Button
          icon={<Plus className="h-4 w-4" aria-hidden />}
          onClick={add}
          disabled={!canAddExtra(config)}
        >
          {x.add}
        </Button>
        {!canAddExtra(config) && <InactiveNote text={x.max(MAX_EXTRA_STORAGES)} />}
      </div>
      {children}
    </FormSection>
  );
}

function ExtraPanel({
  index,
  entry,
  onChange,
  onRemove,
}: {
  index: number;
  entry: ExtraStorage;
  onChange: (entry: ExtraStorage) => void;
  onRemove: () => void;
}) {
  const config = useProject((s) => s.config);
  const t = useT();
  const s = t.storage.step;
  const x = s.extra;
  const several = derive(config).nodeCount > 1;
  const problem = idProblem(config, index);
  const blocked = EXTRA_KINDS.map((k) => kindBlocked(config, k, index)).find((b) => b !== null);
  const hba =
    entry.kind === 'shared-block' && usesHba(entry.blockProtocol) ? entry.blockProtocol : null;

  return (
    <SubPanel
      field={`storage.extra.${index}`}
      title={`${x.kinds[entry.kind]} · ${entry.id}`}
      meta={
        <Button
          variant="danger"
          icon={<Trash2 className="h-4 w-4" aria-hidden />}
          onClick={onRemove}
        >
          {x.remove(entry.id)}
        </Button>
      }
    >
      <PanelRow cols={1} note={x.kindDesc[entry.kind]}>
        <Segmented
          label={x.kind}
          value={entry.kind}
          hint={blocked ? x.blocked[blocked] : undefined}
          always
          onChange={(kind: ExtraKind) => onChange(changeKind(config, index, kind))}
          options={EXTRA_KINDS.map((k) => ({
            value: k,
            label: x.kindsShort[k],
            disabled: kindBlocked(config, k, index) !== null,
          }))}
        />
      </PanelRow>
      <PanelRow>
        <Field label={x.id} hint={x.idHint}>
          {(id, describedBy) => (
            <div>
              <ValidatedInput
                id={id}
                mono
                value={entry.id}
                describedBy={describedBy}
                parse={(text) => {
                  const r = StorageIdSchema.safeParse(text);
                  return r.success ? { ok: true, value: r.data } : { ok: false, error: x.idFormat };
                }}
                onCommit={(v) => onChange({ ...entry, id: v })}
                className="max-w-60"
              />
              {problem && (
                <p role="alert" className="mt-1 text-xs text-red-700 dark:text-red-400">
                  {x.idProblem[problem](entry.id)}
                </p>
              )}
            </div>
          )}
        </Field>
        {entry.kind === 'shared-file' && (
          <Segmented
            label={s.fileProtocol}
            value={entry.fileProtocol}
            onChange={(fileProtocol) => onChange({ ...entry, fileProtocol })}
            options={[
              { value: 'nfs', label: 'NFS' },
              { value: 'smb', label: 'SMB/CIFS' },
            ]}
          />
        )}
      </PanelRow>
      {entry.kind === 'shared-block' && (
        <PanelRow cols={3} note={s.multipathHint}>
          <Field label={s.sanFamily}>
            {(id) => (
              <select
                id={id}
                value={entry.blockProtocol}
                onChange={(e) =>
                  onChange(
                    changeBlockProtocol(entry, e.target.value as ExtraStorage['blockProtocol']),
                  )
                }
                className="h-[34px] w-full max-w-60 rounded-sm border border-slate-300 bg-white px-2.5 text-sm dark:border-slate-700 dark:bg-slate-950"
              >
                {SAN_PROTOCOLS.map((p) => (
                  <option
                    key={p}
                    value={p}
                    disabled={p === 'sas' && isTwoSites(config) && entry.blockProtocol !== 'sas'}
                  >
                    {p.startsWith('nvme')
                      ? `NVMe/${s.sanTransports[p].replace(' (RDMA)', '')}`
                      : s.sanTransports[p]}
                  </option>
                ))}
              </select>
            )}
          </Field>
          {hba && (
            <Segmented
              label={s.sanSpeed}
              mono
              value={
                sanPortSpeed({ sharedBlockProtocol: hba, sanPortSpeed: entry.sanPortSpeed })!.speed
              }
              onChange={(sanPortSpeed) => onChange({ ...entry, sanPortSpeed })}
              options={SAN_PORT_SPEEDS[hba].map((v) => ({ value: v, label: v }))}
            />
          )}
          <Field label={s.multipathLabel}>
            {(id) => (
              <NumberStepper
                id={id}
                value={entry.multipathPaths}
                min={1}
                max={8}
                onChange={(multipathPaths) => onChange({ ...entry, multipathPaths })}
              />
            )}
          </Field>
        </PanelRow>
      )}
      <PanelRow cols={1} note={CONTENT_BY_KIND[entry.kind].length < 3 ? x.contentHint : undefined}>
        <fieldset>
          <legend className="mb-1.5 text-sm font-medium text-slate-700 dark:text-slate-200">
            {x.content}
          </legend>
          <div className="flex flex-wrap gap-x-4 gap-y-2">
            {CONTENT_BY_KIND[entry.kind].map((c: StorageContent) => {
              const on = contentOf(entry).includes(c);
              const last = on && contentOf(entry).length === 1;
              return (
                <label
                  key={c}
                  className="inline-flex items-center gap-1.5 text-sm text-slate-700 dark:text-slate-200"
                >
                  <input
                    type="checkbox"
                    checked={on}
                    disabled={last}
                    onChange={() =>
                      onChange({
                        ...entry,
                        content: on ? entry.content.filter((v) => v !== c) : [...entry.content, c],
                      })
                    }
                    className="h-4 w-4 accent-accent-500"
                  />
                  {x.contents[c]}
                </label>
              );
            })}
          </div>
        </fieldset>
      </PanelRow>
      {isLocal(entry) && several && (
        <PanelRow cols={1}>
          <ServerPick nodes={entry.nodes} onChange={(nodes) => onChange({ ...entry, nodes })} />
        </PanelRow>
      )}
    </SubPanel>
  );
}
