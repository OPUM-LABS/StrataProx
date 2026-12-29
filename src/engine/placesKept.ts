import type { ProjectConfig, SwitchId } from '../model/schema.ts';
import type { ServerFacts } from '../model/serverFacts.ts';
import { planNetwork } from './networkGenerator.ts';
import { switchFaces, type Plugged, type SwitchFace } from './switchFaces.ts';
import { letterOf, switchIndex } from '../model/switches.ts';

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

/**
 * The switches of a running cluster are drawn as they would do while nobody has said which ports
 * they have. An edit must not draw them anew: the switch and the cables that stand there stay
 * where the last printout says. Pure.
 */
export function withSwitchesDrawn(
  before: ProjectConfig,
  after: ProjectConfig,
  servers: Record<string, ServerFacts> = {},
): ProjectConfig {
  const faces = (c: ProjectConfig) =>
    new Map(
      switchFaces(c, planNetwork(c), servers, 'en', true)
        .filter((f) => f.guessed)
        .map((f) => [letterOf(c, switchIndex(f.id)), f] as const),
    );
  const placeIn = (f: SwitchFace) =>
    Object.fromEntries(f.ports.flatMap((p) => (p.cable ? [[p.cable.key, p.number] as const] : [])));
  const rest = { ...after.network.switch };
  delete rest.drawn;
  const plain = { ...after, network: { ...after.network, switch: rest } };
  const was = faces(before);
  const kept = [...faces(plain)].flatMap(([letter, now]) => {
    const old = was.get(letter);
    if (!old || old.cables.length === 0) return [];
    const [from, to] = [placeIn(old), placeIn(now)];
    const same =
      JSON.stringify(old.groups) === JSON.stringify(now.groups) &&
      Object.entries(from).every(([key, at]) => (to[key] ?? at) === at);
    return same ? [] : [[now.id, { groups: old.groups, place: from }] as const];
  });
  if (kept.length === 0) return plain;
  return { ...plain, network: { ...plain.network, switch: { ...rest, drawn: Object.fromEntries(kept) } } }; // prettier-ignore
}

/**
 * A cable that is new or another one now goes where it fits: its old port was right for the old
 * cable. Whoever puts it into a wrong port by hand is told so, StrataProx does not do it itself.
 */
export function withPlacesFitting(
  before: ProjectConfig,
  after: ProjectConfig,
  servers: Record<string, ServerFacts> = {},
): ProjectConfig {
  const all = after.switchFaces;
  if (!all || !Object.values(all.faces).some((f) => f?.place)) return after;
  const looks = (x: Plugged) => `${x.speed} ${x.plug}`;
  const wrong = (c: ProjectConfig) =>
    new Map(
      switchFaces(c, planNetwork(c), servers).map((f) => [
        f.id,
        {
          cables: new Map(f.cables.map((x) => [x.key, looks(x)])),
          bad: f.ports.flatMap((p) => (p.cable && (p.slow || p.misfit) ? [p.cable.key] : [])),
        },
      ]),
    );
  const was = wrong(before);
  let next = after;
  for (const [id, { bad, cables }] of wrong(after)) {
    const place = after.switchFaces?.faces[id]?.place;
    if (!place) continue;
    // Not one somebody has just put there, and not one whose port was changed: that is said.
    const told = before.switchFaces?.faces[id]?.place ?? {};
    const old = was.get(id)?.cables;
    const mine = bad.filter(
      (k) =>
        // One between two switches is made for the ports it is in.
        !/^(?:peer\/|port\.)/.test(k) &&
        place[k] !== undefined &&
        place[k] === told[k] &&
        old?.get(k) !== cables.get(k),
    );
    if (mine.length === 0) continue;
    const rest = Object.fromEntries(Object.entries(place).filter(([k]) => !mine.includes(k)));
    const faces = { ...next.switchFaces!.faces, [id]: { ...next.switchFaces!.faces[id]!, place: rest } }; // prettier-ignore
    const tried = { ...next, switchFaces: { ...next.switchFaces!, faces } };
    // Only when it is better there.
    const now = wrong(tried).get(id)!;
    if (now.bad.length < bad.length) next = tried;
  }
  return next;
}
