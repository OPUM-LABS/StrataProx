// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { haReadiness } from '../src/engine/haReadiness.ts';
import { evaluate, fingerprint, registry } from '../src/engine/rulesEngine.ts';
import { derive } from '../src/model/derive.ts';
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
  const singleBoot = cleanConfig({ storage: { bootDisk: 'single' } });
  const finding = hit(singleBoot, 'spof.boot-disk')!;
  const accept = (fingerprint: string, id = 'spof.boot-disk') => ({
    [id]: { reason: 'Lab', acceptedAt: '2026-01-01T00:00:00.000Z', fingerprint },
  });

  it('accepts a warning whose fingerprint matches', () => {
    expect(finding.severity).toBe('warning');
    const e = evaluate(singleBoot, accept(finding.fingerprint));
    const f = e.findings.find((x) => x.ruleId === 'spof.boot-disk')!;
    expect(f.status).toBe('accepted');
    expect(e.counts.accepted).toBe(1);
    expect(e.counts.warning).toBe(0);
    expect(e.byStep.storage.warning).toBe(0);
  });

  it('accepted risks cost half the penalty', () => {
    const open = evaluate(singleBoot).score;
    const accepted = evaluate(singleBoot, accept(finding.fingerprint)).score;
    expect(accepted - open).toBe(4);
  });

  it('voids the acceptance when the triggering inputs change', () => {
    const f = evaluate(singleBoot, accept('severity=warning;bootDisk=other')).findings.find(
      (x) => x.ruleId === 'spof.boot-disk',
    )!;
    expect(f.status).toBe('open');
    expect(f.acceptanceVoided).toBe(true);
  });

  it('lets someone accept a critical finding, at half its points', () => {
    const twoNodeCeph = cleanConfig(nodes(2, { qdevice: 'available' }));
    const critical = hit(twoNodeCeph, 'ceph.min-nodes')!;
    expect(critical.severity).toBe('critical');
    expect(critical.overridable).toBe(true);
    const e = evaluate(twoNodeCeph, accept(critical.fingerprint, 'ceph.min-nodes'));
    const f = e.findings.find((x) => x.ruleId === 'ceph.min-nodes')!;
    expect(f.status).toBe('accepted');
    expect(f.severity).toBe('critical');
    expect(e.counts.critical).toBe(0);
    expect(e.counts.accepted).toBe(1);
    expect(e.score - evaluate(twoNodeCeph).score).toBe(12);
    // Somebody answers for it: it no longer waits, but it is said.
    expect(haReadiness(twoNodeCeph, derive(twoNodeCeph), e)).toMatchObject({
      status: 'ready',
      detail: expect.stringContaining('1 critical risk is accepted.') as string,
    });
  });

  it('asks again when an accepted warning has become critical', () => {
    const twoNodeCeph = cleanConfig(nodes(2, { qdevice: 'available' }));
    const now = hit(twoNodeCeph, 'ceph.min-nodes')!.fingerprint;
    const before = now.replace('severity=critical', 'severity=warning');
    expect(before).not.toBe(now);
    const e = evaluate(twoNodeCeph, accept(before, 'ceph.min-nodes'));
    const f = e.findings.find((x) => x.ruleId === 'ceph.min-nodes')!;
    expect(f).toMatchObject({ status: 'open', acceptanceVoided: true });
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
