// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useT } from '../../i18n/index.ts';
import { allNodes } from '../../engine/networkRenderer.ts';
import { zodParser } from '../../lib/parsers.ts';
import { namePattern, patternName, withPattern } from '../../model/naming.ts';
import { NamePatternSchema, NetworkSchema } from '../../model/schema.ts';
import { useProject } from '../../store/projectStore.ts';
import { Field } from '../ui/Field.tsx';
import { FormSection } from '../ui/FormSection.tsx';
import { NumberStepper } from '../ui/NumberStepper.tsx';
import { PanelRow, SubPanel } from '../ui/SubPanel.tsx';
import { ValidatedInput } from '../ui/ValidatedInput.tsx';
import { DeviceNames } from './DeviceNames.tsx';
import { TakeStartValues } from './TakeStartValues.tsx';

const parsePattern = (text: string) => zodParser(NamePatternSchema)(text.trim().toLowerCase());
const parseDomain = zodParser(NetworkSchema.shape.addressing.shape.domain);

const EXAMPLES = ['pve#', 'pve##', 'abc-pve-###', '{room}-pve##'];
/**
 * “Names”: one pattern for the servers, counted up (PLAN.md v1.23), and one for the devices. A
 * single server is renamed where it stands, in the list above.
 */
export function NamesSection() {
  const t = useT();
  const s = t.wizard.names;
  const n = t.wizard.network;
  const config = useProject((st) => st.config);
  const updateNetwork = useProject((st) => st.updateNetwork);
  const updateAddressing = useProject((st) => st.updateAddressing);
  const { network } = config;
  const { naming, addressing: a } = network;
  const pattern = namePattern(config);
  const servers = allNodes(config);
  /** The first and the last one, as they come out. */
  const example = [...new Set([servers[0]!, servers.at(-1)!])]
    .map((x) => `${x.hostname}.${a.domain}`)
    .join(servers.length > 2 ? ' … ' : ', ');
  const setPattern = (p: string) => updateNetwork(withPattern(network, p));
  /** The first server's name with this pattern: easier to read than the pattern. */
  const nameBy = (p: string) =>
    patternName({ ...config, network: { ...network, ...withPattern(network, p) } }, 1);

  return (
    <FormSection id="names" title={s.title} question={s.question}>
      <TakeStartValues />
      <SubPanel title={s.servers} meta={<span className="font-mono text-xs">{example}</span>}>
        <PanelRow note={`${s.legend} ${s.ownNote}`}>
          <Field field="network.naming.pattern" label={s.patternLabel}>
            {(id) => (
              <ValidatedInput
                id={id}
                value={pattern}
                parse={parsePattern}
                onCommit={setPattern}
                mono
              />
            )}
          </Field>
          <Field field="network.naming.start" label={s.start} hint={s.startHint}>
            {(id, hint) => (
              <NumberStepper
                id={id}
                describedBy={hint}
                value={naming.start}
                min={0}
                max={9000}
                onChange={(start) => updateNetwork({ naming: { ...naming, start } })}
              />
            )}
          </Field>
          <div className="flex flex-wrap items-center gap-2 sm:col-span-2">
            <span className="text-xs text-slate-600 dark:text-slate-400">{s.examples}</span>
            {EXAMPLES.map((e) => (
              <button
                key={e}
                type="button"
                translate="no"
                aria-pressed={e === pattern}
                onClick={() => setPattern(e)}
                className={`rounded-md border px-2 py-1 font-mono text-xs focus-visible:outline-2 focus-visible:outline-accent-500 ${
                  e === pattern
                    ? 'border-accent-500 bg-accent-500/10'
                    : 'border-slate-300 hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800'
                }`}
              >
                {nameBy(e)}
              </button>
            ))}
          </div>
        </PanelRow>
        <PanelRow>
          <Field label={n.dnsDomain} hint={n.dnsDomainHint} field="network.addressing.domain">
            {(id, hint) => (
              <ValidatedInput
                id={id}
                describedBy={hint}
                value={a.domain}
                parse={parseDomain}
                onCommit={(domain) => updateAddressing({ domain })}
                mono
              />
            )}
          </Field>
        </PanelRow>
      </SubPanel>
      <DeviceNames />
    </FormSection>
  );
}
