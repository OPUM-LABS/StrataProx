import type { ProjectConfig, SwitchId } from '../model/schema.ts';
import type { ServerFacts } from '../model/serverFacts.ts';
import { planNetwork } from './networkGenerator.ts';
import { switchFaces } from './switchFaces.ts';

/**
 * On a switch somebody has arranged, a cable that comes later gets a free port from StrataProx. That
 * port is written down as well: otherwise it would change as soon as another one gets free. Pure.
 */
export function withPlacesKept(
  c: ProjectConfig,
  servers: Record<string, ServerFacts> = {},
): ProjectConfig {
  const all = c.switchFaces;
  if (!all || !Object.values(all.faces).some((f) => f?.place)) return c;
  const faces = { ...all.faces };
  let more = false;
  for (const face of switchFaces(c, planNetwork(c), servers)) {
    const told = all.faces[face.id];
    if (!told?.place) continue;
    const at = new Map(
      face.ports.flatMap((p) => (p.cable ? [[p.number, p.cable.key] as const] : [])),
    );
    // A cable that is not there has no claim on a port somebody else has got meanwhile.
    const kept = Object.entries(told.place).filter(([key, port]) => (at.get(port) ?? key) === key);
    const place = { ...Object.fromEntries(kept), ...Object.fromEntries([...at].map(([port, key]) => [key, port])) }; // prettier-ignore
    const same =
      Object.keys(place).length === Object.keys(told.place).length &&
      Object.entries(place).every(([key, port]) => told.place![key] === port);
    if (same) continue;
    more = true;
    faces[face.id as SwitchId] = { ...told, place };
  }
  return more ? { ...c, switchFaces: { ...all, faces } } : c;
}
