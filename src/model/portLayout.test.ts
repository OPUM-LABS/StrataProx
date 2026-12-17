import { describe, expect, it } from 'vitest';
import { movePort, portTarget, setBondMode, toggleRole } from './portLayout.ts';
import type { PortLink } from './schema.ts';

const layout: PortLink[] = [
  { ports: ['0.0', '0.1'], roles: ['frontend', 'management'] },
  { ports: ['1.0'], roles: ['corosync'] },
];

describe('port layout editing', () => {
  it('moves ports between links and drops empty links', () => {
    const next = movePort(layout, '1.0', 0);
    expect(next).toEqual([{ ports: ['0.0', '0.1', '1.0'], roles: ['frontend', 'management'] }]);
    expect(portTarget(next, '1.0')).toBe(0);
  });

  it('creates new links, mesh ports and unassigns', () => {
    let next = movePort(layout, '0.1', 'new');
    expect(next[2]).toEqual({ ports: ['0.1'], roles: [] });
    next = movePort(next, '0.0', 'mesh');
    next = movePort(next, '0.1', 'mesh');
    expect(next.find((l) => l.mesh)?.ports).toEqual(['0.0', '0.1']);
    expect(portTarget(next, '0.0')).toBe('mesh');
    expect(portTarget(movePort(next, '0.0', 'none'), '0.0')).toBe('none');
  });

  it('keeps each role on one link', () => {
    const next = toggleRole(layout, 1, 'management');
    expect(next.map((l) => l.roles)).toEqual([['frontend'], ['corosync', 'management']]);
    expect(toggleRole(next, 1, 'management')[1]?.roles).toEqual(['corosync']);
  });

  it('sets the bond mode of one link', () => {
    expect(setBondMode(layout, 0, 'active-backup')[0]?.bondMode).toBe('active-backup');
    expect(setBondMode(layout, 0, 'active-backup')[1]?.bondMode).toBeUndefined();
  });
});
