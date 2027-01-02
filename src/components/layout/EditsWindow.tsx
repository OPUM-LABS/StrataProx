// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { RotateCcw } from 'lucide-react';
import { useMemo } from 'react';
import { billOfMaterials } from '../../engine/billOfMaterials.ts';
import { diffProjects } from '../../engine/changePlan.ts';
import { changePicture } from '../../engine/changePicture.ts';
import { planNetwork } from '../../engine/networkGenerator.ts';
import { useLocale, useT } from '../../i18n/index.ts';
import { whatChanged } from '../../engine/whatChanged.ts';
import { stepOfSetting, viaOf } from '../../lib/designSteps.ts';
import { goToField } from '../../lib/focusField.ts';
import type { ProjectConfig, ProjectData } from '../../model/schema.ts';
import { useProject } from '../../store/projectStore.ts';
import { BeforeAfter } from '../change/BeforeAfter.tsx';
import { Button } from '../ui/Button.tsx';
import { FormWindow } from '../ui/FormWindow.tsx';

/**
 * What the edits made of the design since it was opened: servers, space, licences and what has
 * to be ordered, side by side. Only here all of them can be discarded, with their list in view.
 */
export function EditsWindow({
  before,
  guests,
  count,
  onDiscard,
  onVersions,
  onClose,
}: {
  before: ProjectConfig;
  /** The VMs as they were then: whom HA watches is no setting of the design. */
  guests: ProjectData['guests'];
  count: number;
  onDiscard: () => void;
  /** To what was before these edits; missing = StrataProx keeps none. */
  onVersions?: () => void;
  onClose: () => void;
}) {
  const s = useT().app.undo;
  const locale = useLocale();
  const config = useProject((x) => x.config);
  const servers = useProject((x) => x.servers);
  const vms = useProject((x) => x.guests);
  const t = useT();
  const settings = useMemo(
    () =>
      whatChanged(
        { config: before, guests } as ProjectData,
        { config, guests: vms } as ProjectData,
        t,
      ),
    [before, config, guests, vms, t],
  );
  /** Side by side only what looks different on the servers. */
  const works = useMemo(() => diffProjects(before, config).items.length > 0, [before, config]);
  const picture = useMemo(
    () =>
      changePicture(
        before,
        config,
        diffProjects(before, config).items,
        {},
        locale,
        undefined,
        servers,
      ),
    [before, config, locale, servers],
  );
  const order = useMemo(() => {
    const of = (c: ProjectConfig) =>
      new Map(
        billOfMaterials(c, planNetwork(c), locale, { prices: false })
          .filter((l) => !l.there)
          .map((l) => [l.id, l] as const),
      );
    const [a, b] = [of(before), of(config)];
    return [...new Set([...a.keys(), ...b.keys()])].flatMap((id) => {
      const [was, is] = [a.get(id), b.get(id)];
      const same = was?.count === is?.count && was?.item === is?.item;
      return same
        ? []
        : [
            {
              id,
              item:
                was && is && was.item !== is.item ? `${was.item} → ${is.item}` : (is ?? was)!.item,
              was: was?.count ?? 0,
              is: is?.count ?? 0,
            },
          ];
    });
  }, [before, config, locale]);
  return (
    <FormWindow title={s.changes(count)} onClose={onClose}>
      <p className="text-sm">
        {settings.length + order.length === 0 ? s.noDifference : s.changesText}
      </p>
      {onVersions && (
        <Button variant="ghost" className="w-fit" onClick={onVersions}>
          {s.versions}
        </Button>
      )}
      {settings.length > 0 && (
        <section className="text-sm">
          <h3 className="mb-1 font-semibold">{s.settings}</h3>
          <ul className="flex flex-col divide-y divide-slate-200 dark:divide-slate-800">
            {settings.map((c, i) => (
              <li key={i} className="flex flex-wrap items-baseline gap-x-3 py-1">
                {c.field ? (
                  <button
                    type="button"
                    className="min-w-0 text-left font-medium wrap-anywhere text-accent-700 hover:underline dark:text-accent-400"
                    onClick={() => {
                      onClose();
                      goToField(stepOfSetting(c.field!), c.field!, viaOf(c.field!), c.server);
                    }}
                  >
                    {c.label}
                  </button>
                ) : (
                  <span className="min-w-0 wrap-anywhere">{c.label}</span>
                )}
                {(c.from || c.to) && (
                  <span className="min-w-0 font-mono text-xs wrap-anywhere text-slate-600 dark:text-slate-400">
                    {c.from || '–'} → {c.to || '–'}
                  </span>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
      {works && <BeforeAfter picture={picture} from={s.opened} />}
      {order.length > 0 && (
        <section className="text-sm">
          <h3 className="mb-1 font-semibold">{s.order}</h3>
          <ul className="flex flex-col divide-y divide-slate-200 dark:divide-slate-800">
            {order.map((l) => (
              <li key={l.id} className="flex items-baseline gap-3 py-1">
                <span className="w-20 shrink-0 font-mono text-xs">
                  {l.was} → {l.is}
                </span>
                <span className="min-w-0 wrap-anywhere">{l.item}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <Button
          icon={<RotateCcw className="h-4 w-4" aria-hidden />}
          onClick={() => {
            onDiscard();
            onClose();
          }}
        >
          {s.discard(count)}
        </Button>
        <span className="text-xs text-slate-600 dark:text-slate-400">{s.discardHint}</span>
      </div>
    </FormWindow>
  );
}
