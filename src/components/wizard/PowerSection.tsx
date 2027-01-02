// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useMemo } from 'react';
import { rackDevices } from '../../engine/rackPlan.ts';
import { measuredPower, wattsToPlan } from '../../engine/measuredPower.ts';
import { useDateLocale, useLocale, useT } from '../../i18n/index.ts';
import { decimalParser } from '../../lib/parsers.ts';
import { upsForServers } from '../../model/ups.ts';
import { useProject } from '../../store/projectStore.ts';
import { Button } from '../ui/Button.tsx';
import { CodeBlock } from '../ui/CodeBlock.tsx';
import { Field } from '../ui/Field.tsx';
import { FormSection } from '../ui/FormSection.tsx';
import { Segmented } from '../ui/Segmented.tsx';
import { PanelRow } from '../ui/SubPanel.tsx';
import { ValidatedInput } from '../ui/ValidatedInput.tsx';

const parseServer = decimalParser(0, 20_000, { unit: 'W', emptyAs: 0 });
const parseOther = decimalParser(0, 100_000, { unit: 'W', emptyAs: 0 });
const formatWatts = (n: number) => (n === 0 ? '' : String(n));

/** What everything draws, for the size of the UPSs, and how the servers hear from them. */
export function PowerSection() {
  const config = useProject((s) => s.config);
  const update = useProject((s) => s.updatePower);
  const change = useProject((s) => s.changeRooms);
  const locale = useLocale();
  const t = useT();
  const p = t.wizard.backup.power;
  const r = t.rooms.power;
  const { power } = config;
  /** Watts mean nothing to the servers. */
  const watts = (patch: Partial<typeof power>) =>
    change((c) => ({ ...c, power: { ...c.power, ...patch } }), true);
  const own = useMemo(
    () =>
      rackDevices(config, locale).flatMap((d) =>
        config.power.watts?.[d.key]
          ? [`${d.name} ${t.common.num(String(config.power.watts[d.key]))} W`]
          : [],
      ),
    [config, locale, t],
  );

  return (
    <FormSection id="power" title={r.title}>
      <div className="divide-y divide-slate-200 rounded-sm border border-slate-300 bg-white dark:divide-slate-800 dark:border-slate-700 dark:bg-slate-900">
        <PanelRow cols={2}>
          <Field label={p.serverWatts} hint={p.serverWattsHint} field="power.serverWatts">
            {(id, hint) => (
              <ValidatedInput
                id={id}
                describedBy={hint}
                value={power.serverWatts}
                parse={parseServer}
                format={formatWatts}
                onCommit={(w) => watts({ serverWatts: Math.round(w) })}
                className="max-w-40"
                mono
              />
            )}
          </Field>
          <Field label={r.rest} hint={r.restHint} field="power.otherWatts">
            {(id, hint) => (
              <ValidatedInput
                id={id}
                describedBy={hint}
                value={power.otherWatts}
                parse={parseOther}
                format={formatWatts}
                onCommit={(w) => watts({ otherWatts: Math.round(w) })}
                className="max-w-40"
                mono
              />
            )}
          </Field>
        </PanelRow>
        {own.length > 0 && <p className="px-4 py-3 text-[13px]">{r.own(own.join(', '))}</p>}
        <Measured onTake={(serverWatts) => watts({ serverWatts })} />
        {upsForServers(config).length > 0 && (
          <PanelRow cols={1}>
            <Segmented
              field="power.connection"
              label={p.connection}
              hint={p.connectionHint}
              value={power.connection}
              onChange={(connection) => update({ connection })}
              options={[
                { value: 'network', label: p.network },
                { value: 'usb', label: p.usb },
              ]}
            />
          </PanelRow>
        )}
      </div>
      <a
        href="#/ups"
        onClick={() => window.scrollTo({ top: 0 })}
        className="w-fit text-sm font-medium text-accent-700 hover:underline dark:text-accent-400"
      >
        {t.ups.link} →
      </a>
    </FormSection>
  );
}

/** What the servers themselves say about the watts they draw. */
function Measured({ onTake }: { onTake: (watts: number) => void }) {
  const servers = useProject((s) => s.servers);
  const count = useProject((s) => s.config.cluster.nodeCount);
  const planned = useProject((s) => s.config.power.serverWatts);
  const t = useT();
  const dates = useDateLocale();
  const m = t.wizard.backup.power.measured;
  const power = measuredPower(servers, count);
  if (!power) return null;
  const { high, toolMissing, silent } = power;
  const take = high && wattsToPlan(high.watts);
  const num = (n: number) => t.common.num(String(n));
  return (
    <PanelRow cols={1}>
      <div className="flex flex-col gap-2 text-sm">
        {high && take !== null && (
          <>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="min-w-0 flex-1 basis-64 font-medium">
                {m.high(
                  num(high.watts),
                  high.host,
                  new Date(high.since).toLocaleDateString(dates, { dateStyle: 'medium' }),
                )}
              </p>
              {planned !== take && (
                <Button onClick={() => onTake(take)}>{m.take(num(take))}</Button>
              )}
            </div>
            {planned > 0 && planned < high.watts && (
              <p className="text-amber-800 dark:text-amber-300">{m.below}</p>
            )}
            <p className="text-xs text-slate-600 dark:text-slate-400">{m.grows}</p>
          </>
        )}
        {toolMissing.length > 0 && (
          <>
            <p>{m.toolMissing(toolMissing.join(', '))}</p>
            <CodeBlock title="root@server" code="apt install ipmitool" />
          </>
        )}
        {silent.length > 0 && <p>{m.silent(silent.join(', '))}</p>}
      </div>
    </PanelRow>
  );
}
