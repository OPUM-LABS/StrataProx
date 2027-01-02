// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { Plus, Trash2 } from 'lucide-react';
import { freeDiskPath } from '../../engine/guestGuide.ts';
import { useT } from '../../i18n/index.ts';
import { zodParser } from '../../lib/parsers.ts';
import { GuestPathSchema, MAX_MORE_DISKS, type Guest, type GuestDisk } from '../../model/guests.ts';
import { Button } from '../ui/Button.tsx';
import { Field } from '../ui/Field.tsx';
import { NumberStepper } from '../ui/NumberStepper.tsx';
import { PanelRow, SubPanel } from '../ui/SubPanel.tsx';
import { Toggle } from '../ui/Toggle.tsx';
import { ValidatedInput } from '../ui/ValidatedInput.tsx';
import { PlanSelect } from './PlanSelect.tsx';

/** The disks next to the first one: add, change, remove. */
export function MoreDisks({
  guest,
  storages,
  onChange,
}: {
  guest: Guest;
  storages: readonly { id: string; label: string }[];
  onChange: (disks: GuestDisk[]) => void;
}) {
  const b = useT().guests.builder;
  const t = b.disks;
  const { disks } = guest;
  const container = guest.kind === 'container';
  const folders = guest.folders.map((f) => f.guest);
  const add = () =>
    onChange([
      ...disks,
      {
        storage: guest.storage,
        sizeGb: 32,
        path: container ? freeDiskPath([...folders, ...disks.map((d) => d.path)]) : '',
        backup: true,
      },
    ]);
  return (
    <section aria-label={t.title} className="flex flex-col gap-3">
      {disks.length > 0 && <h3 className="text-sm font-medium">{t.title}</h3>}
      {disks.map((disk, i) => {
        const patch = (p: Partial<GuestDisk>) =>
          onChange(disks.map((x, j) => (j === i ? { ...x, ...p } : x)));
        const parsePath = zodParser(
          GuestPathSchema.refine(
            (p) => !folders.includes(p) && !disks.some((x, j) => j !== i && x.path === p),
            { error: 'Another folder already uses this path' },
          ),
        );
        return (
          <SubPanel
            key={i}
            title={t.name(i + 2)}
            meta={
              <Button
                variant="danger"
                icon={<Trash2 className="h-4 w-4" aria-hidden />}
                onClick={() => onChange(disks.filter((_, j) => j !== i))}
              >
                {t.remove(i + 2)}
              </Button>
            }
          >
            <PanelRow cols={2}>
              <Field label={b.fields.disk}>
                {(id) => (
                  <NumberStepper
                    id={id}
                    value={disk.sizeGb}
                    min={1}
                    max={1_000_000}
                    onChange={(sizeGb) => patch({ sizeGb })}
                  />
                )}
              </Field>
              <PlanSelect
                label={b.fields.storage}
                value={disk.storage}
                options={storages}
                onChange={(storage) => patch({ storage })}
              />
              {container && (
                <Field label={t.path}>
                  {(id) => (
                    <ValidatedInput
                      id={id}
                      mono
                      value={disk.path}
                      parse={parsePath}
                      onCommit={(path) => patch({ path })}
                    />
                  )}
                </Field>
              )}
            </PanelRow>
            <PanelRow>
              <Toggle
                label={t.backup}
                checked={disk.backup}
                onChange={(backup) => patch({ backup })}
              />
            </PanelRow>
          </SubPanel>
        );
      })}
      {disks.length < MAX_MORE_DISKS && (
        <Button
          className="self-start"
          icon={<Plus className="h-4 w-4" aria-hidden />}
          onClick={add}
        >
          {t.add}
        </Button>
      )}
    </section>
  );
}
