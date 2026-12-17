import type { PortLink, PortRole } from './schema.ts';

/** Where a port goes: an existing link (index), a new link, the full mesh, or nowhere. */
export type PortTarget = number | 'new' | 'mesh' | 'none';

/** Index of the link holding `ref`, 'mesh' for a mesh port, 'none' when unassigned. */
export function portTarget(layout: PortLink[], ref: string): PortTarget {
  const i = layout.findIndex((l) => l.ports.includes(ref));
  if (i < 0) return 'none';
  return layout[i]!.mesh ? 'mesh' : i;
}

/** Moves port `ref` to `target`; links left without ports disappear. */
export function movePort(layout: PortLink[], ref: string, target: PortTarget): PortLink[] {
  let next = layout.map((l) => ({ ...l, ports: l.ports.filter((r) => r !== ref) }));
  if (typeof target === 'number') {
    next = next.map((l, i) => (i === target ? { ...l, ports: [...l.ports, ref] } : l));
  } else if (target === 'mesh') {
    const i = next.findIndex((l) => l.mesh);
    if (i >= 0) next[i] = { ...next[i]!, ports: [...next[i]!.ports, ref] };
    else next.push({ ports: [ref], roles: [], mesh: true });
  } else if (target === 'new') {
    next.push({ ports: [ref], roles: [] });
  }
  return next.filter((l) => l.ports.length > 0);
}

/** Toggles `role` on link `index`; each role is carried by one link only, so it moves. */
export function toggleRole(layout: PortLink[], index: number, role: PortRole): PortLink[] {
  const on = !layout[index]?.roles.includes(role);
  return layout.map((l, i) => ({
    ...l,
    roles: i === index && on ? [...l.roles, role] : l.roles.filter((r) => r !== role),
  }));
}

export function setBondMode(
  layout: PortLink[],
  index: number,
  bondMode: NonNullable<PortLink['bondMode']>,
): PortLink[] {
  return layout.map((l, i) => (i === index ? { ...l, bondMode } : l));
}
