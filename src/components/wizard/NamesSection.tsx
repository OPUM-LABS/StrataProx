import { useT } from '../../i18n/index.ts';
import { allNodes, ownAddresses, roleIp } from '../../engine/networkRenderer.ts';
import { useNetworkPlan } from '../../engine/useNetworkPlan.ts';
import { toHash } from '../../lib/hashNav.ts';
import { zodParser } from '../../lib/parsers.ts';
import { without } from '../../lib/records.ts';
import { derive } from '../../model/derive.ts';
import { namePattern, patternName, withPattern } from '../../model/naming.ts';
import { MAX_NODES, NamePatternSchema, NetworkSchema } from '../../model/schema.ts';
import { useProject } from '../../store/projectStore.ts';
import { Field } from '../ui/Field.tsx';
import { Fold } from '../ui/Fold.tsx';
import { FormSection } from '../ui/FormSection.tsx';
import { NumberStepper } from '../ui/NumberStepper.tsx';
import { PanelRow, SubPanel } from '../ui/SubPanel.tsx';
import { ValidatedInput } from '../ui/ValidatedInput.tsx';
import { DeviceNameInput } from './DeviceNameInput.tsx';
import { DeviceNames } from './DeviceNames.tsx';
import { DeviceAddresses } from './DeviceAddresses.tsx';
import { NicNames } from './NicNames.tsx';
import { OwnServers } from './OwnServers.tsx';
import { nicNamesGiven } from './sectionInfos.ts';

const parsePattern = (text: string) => zodParser(NamePatternSchema)(text.trim().toLowerCase());
const parseDomain = zodParser(NetworkSchema.shape.addressing.shape.domain);

const EXAMPLES = ['pve#', 'pve##', 'abc-pve-###', '{room}-pve##'];
/**
 * “Names & addresses”: one pattern for servers and devices, counted up (PLAN.md v1.23), and the
 * address each of them has in the networks.
 */
export function NamesSection() {
  const t = useT();
  const s = t.wizard.names;
  const config = useProject((st) => st.config);
  const updateNetwork = useProject((st) => st.updateNetwork);
  const updateAddressing = useProject((st) => st.updateAddressing);
  const plan = useNetworkPlan();
  const running = useProject((st) => st.config.meta.running === true);
  const { network } = config;
  const { naming, addressing: a } = network;
  const n = t.wizard.network;
  const { summary } = t.wizard.guide;
  const pattern = namePattern(config);
  const count = derive(config).nodeCount;
  const nodes = Array.from({ length: count }, (_, i) => i + 1);
  const hasOwn = nodes.some((n) => naming.own[String(n)] !== undefined);
  const servers = allNodes(config);
  /** The first and the last one, as they come out. */
  const example = [...new Set([servers[0]!, servers.at(-1)!])]
    .map((x) => `${x.hostname} = ${roleIp(plan, 'management', x) ?? '?'}`)
    .join(count > 2 ? ' … ' : ', ');
  const ownRows = servers
    .filter((x) => x.own)
    .map((x) => ({
      node: x.index,
      host: x.hostname,
      lines: ownAddresses(config, plan, x).map(
        (y) => `${y.roles.map((q) => t.common.labels.trafficRole[q]).join(', ')}: ${y.address}`,
      ),
    }))
    .filter((x) => x.lines.length > 0);
  const given = nicNamesGiven(network);

  const setPattern = (p: string) => updateNetwork(withPattern(network, p));
  const setNaming = (patch: Partial<typeof naming>) =>
    updateNetwork({ naming: { ...naming, ...patch } });
  /** The first server's name with this pattern: easier to read than the pattern. */
  const nameBy = (p: string) =>
    patternName({ ...config, network: { ...network, ...withPattern(network, p) } }, 1);

  return (
    <FormSection id="names" title={s.title} question={s.question}>
      <SubPanel title={s.servers}>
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
                    : 'border-slate-300 hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800'
                }`}
              >
                {nameBy(e)}
              </button>
            ))}
          </div>
        </PanelRow>
        <PanelRow note={example} always>
          <Field
            field="network.addressing.firstHostId"
            label={n.firstHost}
            hint={n.firstHostHint(
              `.${a.firstHostId}${count > 1 && !a.own && !a.hostIds ? ` – .${a.firstHostId + count - 1}` : ''}`,
            )}
          >
            {(id, hint) => (
              <NumberStepper
                id={id}
                describedBy={hint}
                value={a.firstHostId}
                min={1}
                max={254 - MAX_NODES}
                onChange={(firstHostId) => updateAddressing({ firstHostId })}
              />
            )}
          </Field>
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
        <PanelRow cols={1} note={s.ownNote}>
          <details open={hasOwn || count <= 4 || undefined}>
            <summary className="cursor-pointer text-sm font-medium focus-visible:outline-2 focus-visible:outline-accent-500">
              {s.own}
            </summary>
            <ul className="mt-3 grid gap-x-6 gap-y-2 sm:grid-cols-2">
              {nodes.map((n) => (
                <li key={n} className="flex items-start gap-3">
                  <span className="w-16 shrink-0 pt-1.5 text-sm text-slate-600 dark:text-slate-400">
                    {s.server(n)}
                  </span>
                  <div className="min-w-0 flex-1">
                    <DeviceNameInput deviceKey={`server-${n}`} label={s.server(n)} />
                  </div>
                </li>
              ))}
            </ul>
          </details>
        </PanelRow>
      </SubPanel>

      <DeviceNames />
      <OwnServers
        title={t.wizard.ownServers.addresses}
        note={t.wizard.ownServers.addressesNote}
        field="network.addressing.own"
        rows={ownRows}
        onReset={(node) => updateAddressing({ own: without(a.own, node) })}
      />
      <DeviceAddresses />

      <Fold
        title={t.wizard.nicNames.title}
        text={given > 0 ? summary.namesGiven(given) : summary.namesAuto}
      >
        <NicNames />
        {/* What stands there is how the servers are; new names need a restart of each. */}
        {running && (
          <p className="mt-3 text-sm">
            {t.guided.nics.short}{' '}
            <a
              href={toHash({ view: 'nic-names' })}
              className="font-medium text-accent-700 underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-accent-500 dark:text-accent-400"
            >
              {t.guided.nics.open}
            </a>
          </p>
        )}
      </Fold>
    </FormSection>
  );
}
