import { omit } from '../lib/omit.ts';
import { configForNode } from './nicNames.ts';
import { networkSwitches, switchId } from './switches.ts';
import type { CableKind, ProjectConfig, SwitchId, SwitchPlug } from './schema.ts';

/**
 * RJ45 or SFP+: at 10 GbE devices come with either, and a cable for the one does not go into the
 * other. So it is asked once, where somebody says what there is; what nobody has said yet follows
 * the others, and until then it is planned with slots. Pure.
 */

/** With a module for the RJ45 cable, the port is a slot all the same. */
const plugOfChoice = ({
  kind,
  module,
}: {
  kind?: CableKind | undefined;
  module?: true | undefined;
}): SwitchPlug => (kind === 'copper' && !module ? 'rj45' : 'sfp');

/** Where the servers have ports with 10 GbE: `group.position`, by server with ports of its own. */
const tenRefs = (groups: ProjectConfig['network']['nicGroups']): string[] =>
  groups.flatMap((g, i) =>
    g.speed === '10G' ? Array.from({ length: g.count }, (_, p) => `${i}.${p}`) : [],
  );

export const serversHaveTen = (c: ProjectConfig): boolean =>
  Array.from({ length: Math.max(1, c.cluster.nodeCount) }, (_, i) => i + 1).some((n) =>
    configForNode(c, n).network.nicGroups.some((g) => g.speed === '10G'),
  );

/** What somebody said of the servers, there or at each of their ports. */
export function serversJack(c: ProjectConfig): SwitchPlug | null {
  const said = c.network.jacks?.servers;
  if (said) return said;
  const refs = tenRefs(c.network.nicGroups);
  const choices = refs.map((r) => c.network.cables?.[r]);
  const plugs = new Set(choices.map((x) => x?.kind && plugOfChoice(x)));
  const [one] = plugs;
  return refs.length > 0 && plugs.size === 1 && one ? one : null;
}
export const switchJack = (c: ProjectConfig, id: SwitchId): SwitchPlug | null =>
  c.network.jacks?.switches?.[id] ?? null;

const anySwitch = (c: ProjectConfig): SwitchPlug | null =>
  networkSwitches(c).flatMap((i) => switchJack(c, switchId(i)) ?? [])[0] ?? null;

/** Of a cluster that runs, its cables are known: nothing is guessed from one to the other. */
const follows = (c: ProjectConfig): boolean => c.meta.running !== true;

/** As it is planned. */
export const plannedServersJack = (c: ProjectConfig): SwitchPlug =>
  (follows(c) ? (serversJack(c) ?? anySwitch(c)) : null) ?? 'sfp';
export const plannedSwitchJack = (c: ProjectConfig, id: SwitchId): SwitchPlug =>
  switchJack(c, id) ?? (follows(c) ? (serversJack(c) ?? anySwitch(c)) : null) ?? 'sfp';

/** There are such ports, and nobody has said of any of them which they are. */
export const jackOpen = (c: ProjectConfig): boolean =>
  c.meta.running !== true && serversHaveTen(c) && serversJack(c) === null && anySwitch(c) === null;

/** What somebody says of the servers; what was chosen for single ports against it goes. */
export function withServersJack(c: ProjectConfig, plug: SwitchPlug | null): ProjectConfig {
  const fit = <T extends Pick<ProjectConfig['network'], 'cables' | 'nicGroups'>>(part: T): T => {
    const refs = new Set(tenRefs(part.nicGroups));
    const cables = Object.fromEntries(
      Object.entries(part.cables ?? {}).flatMap(([ref, x]) => {
        if (!refs.has(ref) || !x.kind || plugOfChoice(x) === plug) return [[ref, x]];
        const rest = omit(x, 'kind', 'module');
        return Object.keys(rest).length > 0 ? [[ref, rest]] : [];
      }),
    );
    const next: T = { ...part, cables };
    if (Object.keys(cables).length === 0) Reflect.deleteProperty(next, 'cables');
    return next;
  };
  const network = fit(c.network);
  if (network.nodePorts)
    network.nodePorts = Object.fromEntries(
      Object.entries(network.nodePorts).map(([n, own]) => [n, fit(own)]),
    );
  return withJacks({ ...c, network }, { ...c.network.jacks, servers: plug ?? undefined });
}

export function withSwitchJack(
  c: ProjectConfig,
  ids: readonly SwitchId[],
  plug: SwitchPlug | null,
): ProjectConfig {
  const switches = { ...c.network.jacks?.switches };
  for (const id of ids)
    if (plug) switches[id] = plug;
    else delete switches[id];
  const next = withJacks(c, { ...c.network.jacks, switches });
  const faces = { ...c.switchFaces?.faces };
  // What was said of single ports before goes with it.
  for (const id of ids) {
    const face = faces[id];
    if (!face?.plugs) continue;
    const speeds = face.groups.flatMap((g) => Array.from({ length: g.count }, () => g.speed));
    const plugs = Object.fromEntries(
      Object.entries(face.plugs).filter(
        ([n]) => (face.speeds?.[n] ?? speeds[Number(n) - 1]) !== '10G',
      ),
    );
    const rest = omit(face, 'plugs');
    faces[id] = Object.keys(plugs).length > 0 ? { ...rest, plugs } : rest;
  }
  return c.switchFaces ? { ...next, switchFaces: { ...c.switchFaces, faces } } : next;
}

type Jacks = NonNullable<ProjectConfig['network']['jacks']>;
function withJacks(
  c: ProjectConfig,
  { servers, switches }: { servers?: SwitchPlug | undefined; switches?: Jacks['switches'] },
): ProjectConfig {
  const some = switches && Object.keys(switches).length > 0;
  const network = omit(c.network, 'jacks');
  if (!servers && !some) return { ...c, network };
  return {
    ...c,
    network: { ...network, jacks: { ...(servers && { servers }), ...(some && { switches }) } },
  };
}
