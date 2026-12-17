import { describe, expect, it } from 'vitest';
import { evaluate, fingerprint, registry } from '../src/engine/rulesEngine.ts';
import { ProjectConfigSchema } from '../src/model/schema.ts';
import { cleanConfig, nodes } from './helpers.ts';

const hit = (config: ReturnType<typeof cleanConfig>, id: string) =>
  evaluate(config).findings.find((f) => f.ruleId === id);

describe('registry', () => {
  it('has unique, well-formed rule ids', () => {
    const ids = registry.map((r) => r.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(id).toMatch(/^[a-z]+\.[a-z0-9-]+$/);
  });

  it('the clean baseline is a valid config with no critical or warning findings', () => {
    const c = cleanConfig();
    expect(ProjectConfigSchema.safeParse(c).success).toBe(true);
    const e = evaluate(c);
    expect(e.findings.filter((f) => f.severity !== 'info').map((f) => f.ruleId)).toEqual([]);
    expect(e.score).toBe(100);
  });
});

describe('scoring and counts', () => {
  it('subtracts 25 per critical and 8 per warning', () => {
    // backup none (critical) + single boot disk (warning)
    const e = evaluate(
      cleanConfig({ backup: { solution: 'none' }, storage: { bootDisk: 'single' } }),
    );
    expect(e.counts).toMatchObject({ critical: 1, warning: 1 });
    expect(e.score).toBe(100 - 25 - 8);
    expect(e.byStep.backup.critical).toBe(1);
    expect(e.byStep.storage.warning).toBe(1);
  });

  it('sorts findings by severity', () => {
    const e = evaluate(
      cleanConfig({ backup: { solution: 'none' }, storage: { bootDisk: 'single' } }),
    );
    const order = e.findings.map((f) => f.severity);
    expect(order).toEqual(
      [...order].sort(
        (a, b) =>
          ['critical', 'warning', 'info'].indexOf(a) - ['critical', 'warning', 'info'].indexOf(b),
      ),
    );
  });
});

describe('risk acceptance', () => {
  const twoNodeCeph = cleanConfig(nodes(2, { qdevice: 'available' }));
  const finding = hit(twoNodeCeph, 'ceph.min-nodes')!;

  it('accepts a finding whose fingerprint matches', () => {
    const e = evaluate(twoNodeCeph, {
      'ceph.min-nodes': {
        reason: 'Lab',
        acceptedAt: '2026-01-01T00:00:00.000Z',
        fingerprint: finding.fingerprint,
      },
    });
    const f = e.findings.find((x) => x.ruleId === 'ceph.min-nodes')!;
    expect(f.status).toBe('accepted');
    expect(e.counts.accepted).toBe(1);
    expect(e.counts.critical).toBe(0);
    expect(e.byStep.cluster.critical).toBe(0);
  });

  it('accepted risks cost half the penalty', () => {
    const open = evaluate(twoNodeCeph).score;
    const accepted = evaluate(twoNodeCeph, {
      'ceph.min-nodes': {
        reason: 'Lab',
        acceptedAt: '2026-01-01T00:00:00.000Z',
        fingerprint: finding.fingerprint,
      },
    }).score;
    expect(accepted - open).toBeGreaterThanOrEqual(12);
    expect(accepted - open).toBeLessThanOrEqual(13);
  });

  it('voids the acceptance when the triggering inputs change', () => {
    const oneNode = cleanConfig(nodes(1, { haRequired: false }));
    const e = evaluate(oneNode, {
      'ceph.min-nodes': {
        reason: 'Lab',
        acceptedAt: '2026-01-01T00:00:00.000Z',
        fingerprint: finding.fingerprint,
      },
    });
    const f = e.findings.find((x) => x.ruleId === 'ceph.min-nodes')!;
    expect(f.status).toBe('open');
    expect(f.acceptanceVoided).toBe(true);
  });

  it('never accepts non-overridable findings', () => {
    const c = cleanConfig(nodes(1));
    const f = hit(c, 'quorum.ha-single-node')!;
    expect(f.overridable).toBe(false);
    const e = evaluate(c, {
      'quorum.ha-single-node': {
        reason: 'x',
        acceptedAt: '2026-01-01T00:00:00.000Z',
        fingerprint: f.fingerprint,
      },
    });
    expect(e.findings.find((x) => x.ruleId === 'quorum.ha-single-node')!.status).toBe('open');
  });

  it('fingerprints are order-independent and include severity', () => {
    expect(fingerprint('warning', { a: 1, b: true })).toBe(
      fingerprint('warning', { b: true, a: 1 }),
    );
    expect(fingerprint('warning', { a: 1 })).not.toBe(fingerprint('critical', { a: 1 }));
  });
});
