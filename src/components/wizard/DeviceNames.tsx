// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useMemo } from 'react';
import { deviceList } from '../../engine/deviceList.ts';
import { useLocale, useT } from '../../i18n/index.ts';
import { zodParser } from '../../lib/parsers.ts';
import { devicePattern, nameableDevices, namesByPattern } from '../../model/naming.ts';
import { NamePatternSchema, NamingSchema } from '../../model/schema.ts';
import { useProject } from '../../store/projectStore.ts';
import { Field } from '../ui/Field.tsx';
import { Fold } from '../ui/Fold.tsx';
import { PanelRow, SubPanel } from '../ui/SubPanel.tsx';
import { ValidatedInput } from '../ui/ValidatedInput.tsx';
import { DeviceNameInput } from './DeviceNameInput.tsx';

const EXAMPLES = ['{type}#', 'abc-{type}-##', '{room}-{type}##'];
const parsePattern = (text: string) =>
  text.trim() === ''
    ? ({ ok: true, value: '' } as const)
    : zodParser(NamePatternSchema)(text.trim().toLowerCase());
const parseType = zodParser(NamingSchema.shape.types.shape.pve);
const chip = (on: boolean) =>
  `rounded-md border px-2 py-1 font-mono text-xs focus-visible:outline-2 focus-visible:outline-accent-500 ${
    on
      ? 'border-accent-500 bg-accent-500/10'
      : 'border-slate-300 hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800'
  }`;

/** Switches, storage, backup server, UPS …: a name typed in for each, or a pattern for all. */
export function DeviceNames() {
  const t = useT();
  const s = t.wizard.names;
  const locale = useLocale();
  const config = useProject((st) => st.config);
  const updateNetwork = useProject((st) => st.updateNetwork);
  const { naming } = config.network;
  const list = useMemo(() => deviceList(config, locale), [config, locale]);
  const devices = nameableDevices(config);
  const pattern = devicePattern(config);
  const types = [...new Set(devices.map((d) => d.type))];
  const setNaming = (patch: Partial<typeof naming>) =>
    updateNetwork({ naming: { ...naming, ...patch } });
  /** What comes out, instead of the pattern: the first and the last device. */
  const example = (p: string) => {
    const names = [...namesByPattern(config, p).values()];
    return [...new Set([names[0], names.at(-1)])].join(', ');
  };
  return (
    <SubPanel title={s.devices} field="network.naming.devices">
      <PanelRow cols={1} note={s.devicesHow}>
        <ul className="grid gap-x-6 gap-y-2 sm:grid-cols-2">
          {list.map((d) => (
            <li key={d.key} className="flex items-start gap-3">
              <span className="w-32 shrink-0 pt-1.5 text-sm break-words">{d.label}</span>
              <div className="min-w-0 flex-1">
                <DeviceNameInput deviceKey={d.key} label={d.label} />
              </div>
            </li>
          ))}
        </ul>
      </PanelRow>
      <PanelRow cols={1}>
        <div role="group" aria-label={s.count} className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-slate-600 dark:text-slate-400">{s.count}:</span>
          <button
            type="button"
            aria-pressed={pattern === ''}
            onClick={() => setNaming({ devicePattern: '' })}
            className={chip(pattern === '')}
          >
            {s.noPattern}
          </button>
          {EXAMPLES.map((e) => (
            <button
              key={e}
              type="button"
              translate="no"
              aria-pressed={e === pattern}
              onClick={() => setNaming({ devicePattern: e })}
              className={chip(e === pattern)}
            >
              {example(e)}
            </button>
          ))}
        </div>
        <Fold title={s.ownPattern} {...(pattern ? { text: pattern } : {})}>
          <Field label={s.devicePatternLabel} hint={s.devicePatternHint}>
            {(id, hint) => (
              <ValidatedInput
                id={id}
                {...(hint ? { describedBy: hint } : {})}
                value={pattern}
                parse={parsePattern}
                onCommit={(devicePattern) => setNaming({ devicePattern })}
                className="max-w-80"
                mono
              />
            )}
          </Field>
          <ul className="grid gap-x-6 gap-y-2 sm:grid-cols-2">
            {types.map((type) => (
              <li key={type} className="flex items-start gap-3">
                <span className="w-32 shrink-0 pt-1.5 text-sm break-words">{s.types[type]}</span>
                <ValidatedInput
                  value={naming.types[type]}
                  parse={parseType}
                  onCommit={(name) => setNaming({ types: { ...naming.types, [type]: name } })}
                  ariaLabel={s.shortAria(s.types[type])}
                  className="min-w-0 flex-1"
                  mono
                />
              </li>
            ))}
          </ul>
          <p className="text-xs text-slate-600 dark:text-slate-400">{s.typesNote}</p>
        </Fold>
      </PanelRow>
    </SubPanel>
  );
}
