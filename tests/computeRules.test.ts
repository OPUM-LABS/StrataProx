// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { computeSizing } from '../src/engine/computeSizing.ts';
import { evaluate } from '../src/engine/rulesEngine.ts';
import { createDefaultProject } from '../src/model/defaults.ts';
import { ProjectDataSchema, type ProjectConfig } from '../src/model/schema.ts';
import { cleanConfig } from './helpers.ts';

const hit = (config: ProjectConfig, id: string) =>
  evaluate(config, {}).findings.find((f) => f.ruleId === id);

/** Clean 3-node Ceph HA cluster with 32 cores and 128 GB per server and the given load. */
function load(share: (guestRam: number, afterFailure: number) => number, vcpu = 0): ProjectConfig {
  const config = cleanConfig({
    cluster: {
      compute: { coresPerSocket: 32, ramPerNodeGb: 128, plannedVcpu: vcpu, plannedRamGb: 0 },
    },
  });
  const s = computeSizing(config);
  config.cluster.compute.plannedRamGb = Math.round(share(s.guestRamGb, s.guestRamAfterFailureGb!));
  return config;
}

describe('compute rules', () => {
  it('stay quiet without numbers and with a comfortable load', () => {
    const empty = cleanConfig();
    const ok = load((_, after) => after * 0.7, 96);
    for (const id of ['compute.ram-fit', 'compute.ha-headroom', 'compute.vcpu-ratio']) {
      expect(hit(empty, id)).toBeUndefined();
      expect(hit(ok, id)).toBeUndefined();
    }
  });

  it('flags a load that does not fit with one server down (critical) or barely fits (warning)', () => {
    expect(
      hit(
        load((_, after) => after * 1.2),
        'compute.ha-headroom',
      )?.severity,
    ).toBe('critical');
    expect(
      hit(
        load((_, after) => after * 0.95),
        'compute.ha-headroom',
      )?.severity,
    ).toBe('warning');
  });

  it('flags a load that does not fit at all, without a second HA finding', () => {
    const config = load((all) => all * 1.1);
    expect(hit(config, 'compute.ram-fit')?.severity).toBe('critical');
    expect(hit(config, 'compute.ha-headroom')).toBeUndefined();
    expect(
      hit(
        load((all) => all * 0.95),
        'compute.ram-fit',
      )?.severity,
    ).toBe('warning');
  });

  it('notes a high vCPU ratio with one server down and warns above 8 : 1', () => {
    // 2 servers × 32 cores remain: 160 vCPU = 2.5 : 1, 320 = 5 : 1, 640 = 10 : 1.
    expect(
      hit(
        load((_, a) => a * 0.5, 160),
        'compute.vcpu-ratio',
      ),
    ).toBeUndefined();
    expect(
      hit(
        load((_, a) => a * 0.5, 320),
        'compute.vcpu-ratio',
      )?.severity,
    ).toBe('info');
    expect(
      hit(
        load((_, a) => a * 0.5, 640),
        'compute.vcpu-ratio',
      )?.severity,
    ).toBe('warning');
  });

  it('ignores the failure case without HA', () => {
    const config = load((_, after) => after * 1.2);
    config.cluster.haRequired = false;
    expect(hit(config, 'compute.ha-headroom')).toBeUndefined();
  });

  it('loads projects saved before compute sizing existed', () => {
    const old = structuredClone(createDefaultProject()) as unknown as {
      config: { cluster: Record<string, unknown> };
    };
    delete old.config.cluster.compute;
    const parsed = ProjectDataSchema.parse(old);
    expect(parsed.config.cluster.compute).toEqual({
      coresPerSocket: 0,
      socketsPerNode: 1,
      ramPerNodeGb: 0,
      plannedVcpu: 0,
      plannedRamGb: 0,
    });
  });
});
