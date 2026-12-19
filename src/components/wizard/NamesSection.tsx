import { useMemo } from 'react';
import { useT } from '../../i18n/index.ts';
import { zodParser } from '../../lib/parsers.ts';
import { derive } from '../../model/derive.ts';
import {
  deviceNames,
  hostName,
  namePattern,
  patternName,
  withPattern,
} from '../../model/naming.ts';
import {
  HostLabelSchema,
  NamePatternSchema,
  NamingSchema,
  NetworkSchema,
  type DeviceType,
} from '../../model/schema.ts';
import { useProject } from '../../store/projectStore.ts';
import { Field } from '../ui/Field.tsx';
import { FormSection } from '../ui/FormSection.tsx';
import { NumberStepper } from '../ui/NumberStepper.tsx';
import { PanelRow, SubPanel } from '../ui/SubPanel.tsx';
import { ValidatedInput } from '../ui/ValidatedInput.tsx';

const parsePattern = (text: string) => zodParser(NamePatternSchema)(text.trim().toLowerCase());
const parseOwn = (text: string) =>
  text.trim() === ''
    ? ({ ok: true, value: '' } as const)
    : zodParser(HostLabelSchema)(text.trim().toLowerCase());
const parseType = zodParser(NamingSchema.shape.types.shape.pve);
const parseDomain = zodParser(NetworkSchema.shape.addressing.shape.domain);

const EXAMPLES = ['pve#', 'abc-pve-###', 'pve-hpc-##', 'abc-{type}-###', '{room}-{type}##'];
/** More servers than this fold their list of names. */
const MAX_OPEN = 4;

/** “Names”: one pattern for servers and devices, counted up (PLAN.md v1.23). */
export function NamesSection() {
  const t = useT();
  const s = t.wizard.names;
  const config = useProject((st) => st.config);
  const updateNetwork = useProject((st) => st.updateNetwork);
  const updateAddressing = useProject((st) => st.updateAddressing);
  const { network } = config;
  const { naming } = network;
  const pattern = namePattern(config);
  const count = derive(config).nodeCount;
  const devices = useMemo(() => deviceNames(config), [config]);
  const types = [...new Set<DeviceType>(['pve', ...devices.map((d) => d.type)])];
  const nodes = Array.from({ length: count }, (_, i) => i + 1);
  const hasOwn = nodes.some((n) => naming.own[String(n)] !== undefined);

  const setPattern = (p: string) => updateNetwork(withPattern(network, p));
  const setNaming = (patch: Partial<typeof naming>) =>
    updateNetwork({ naming: { ...naming, ...patch } });
  const setOwn = (node: number, name: string) => {
    const own = { ...naming.own };
    if (name === '' || name === patternName(config, node)) delete own[String(node)];
    else own[String(node)] = name;
    setNaming({ own });
  };

  return (
    <FormSection id="names" title={s.title} question={s.question} description={s.description}>
      <SubPanel title={s.pattern}>
        <PanelRow note={s.legend}>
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
                onChange={(start) => setNaming({ start })}
              />
            )}
          </Field>
        </PanelRow>
        <PanelRow cols={1}>
          <div className="flex flex-wrap items-center gap-2">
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
                    : 'border-slate-300 hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-900'
                }`}
              >
                {e}
              </button>
            ))}
          </div>
        </PanelRow>
        <PanelRow cols={1}>
          <Field
            label={t.wizard.network.dnsDomain}
            hint={t.wizard.network.dnsDomainHint}
            field="network.addressing.domain"
          >
            {(id, hint) => (
              <ValidatedInput
                id={id}
                describedBy={hint}
                value={network.addressing.domain}
                parse={parseDomain}
                onCommit={(domain) => updateAddressing({ domain })}
                className="max-w-80"
                mono
              />
            )}
          </Field>
        </PanelRow>
      </SubPanel>

      <SubPanel
        title={s.servers}
        meta={
          <span translate="no" className="font-mono text-xs text-slate-600 dark:text-slate-400">
            {hostName(config, 1)}
            {count > 1 && ` … ${hostName(config, count)}`}
          </span>
        }
      >
        <PanelRow cols={1} note={s.ownNote}>
          <details open={count <= MAX_OPEN || hasOwn || undefined}>
            <summary className="cursor-pointer text-sm font-medium focus-visible:outline-2 focus-visible:outline-accent-500">
              {s.own}
            </summary>
            <ul className="mt-3 grid gap-x-6 gap-y-2 sm:grid-cols-2">
              {nodes.map((n) => (
                <li key={n} className="flex items-start gap-3">
                  <span className="w-16 shrink-0 pt-1.5 text-sm text-slate-600 dark:text-slate-400">
                    {s.server(n)}
                  </span>
                  <ValidatedInput
                    value={naming.own[String(n)] ?? ''}
                    parse={parseOwn}
                    onCommit={(name) => setOwn(n, name)}
                    placeholder={patternName(config, n)}
                    ariaLabel={s.ownAria(n)}
                    className="min-w-0 flex-1"
                    mono
                  />
                </li>
              ))}
            </ul>
          </details>
        </PanelRow>
      </SubPanel>

      {devices.length === 0 ? (
        <p className="text-xs text-slate-600 dark:text-slate-400">{s.devicesOff}</p>
      ) : (
        <SubPanel title={s.devices}>
          <PanelRow cols={1} note={s.typesNote}>
            <table className="w-full table-fixed text-sm">
              <thead>
                <tr className="text-left text-xs text-slate-600 dark:text-slate-400">
                  <th className="pb-2 font-medium">{s.colType}</th>
                  <th className="w-28 pb-2 font-medium sm:w-36">{s.colShort}</th>
                  <th className="pb-2 pl-4 font-medium">{s.colNames}</th>
                </tr>
              </thead>
              <tbody>
                {types.map((type) => (
                  <tr key={type} className="align-top">
                    <td className="py-2.5 pr-3">{s.types[type]}</td>
                    <td className="py-1">
                      <ValidatedInput
                        value={naming.types[type]}
                        parse={parseType}
                        onCommit={(name) => setNaming({ types: { ...naming.types, [type]: name } })}
                        ariaLabel={s.shortAria(s.types[type])}
                        mono
                      />
                    </td>
                    <td
                      translate="no"
                      className="py-2.5 pl-4 font-mono text-xs break-words text-slate-600 dark:text-slate-400"
                    >
                      {type === 'pve'
                        ? `${hostName(config, 1)}${count > 1 ? ' …' : ''}`
                        : devices
                            .filter((d) => d.type === type)
                            .map((d) => d.name)
                            .join(', ')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </PanelRow>
        </SubPanel>
      )}
    </FormSection>
  );
}
