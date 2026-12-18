import { describe, expect, it } from 'vitest';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { evaluate } from '../src/engine/rulesEngine.ts';
import { diffStorage } from '../src/engine/storageChange.ts';
import { summaryFacts } from '../src/engine/summaryFacts.ts';
import { advancedSummaries } from '../src/components/wizard/outcomes.ts';
import { MESSAGES } from '../src/i18n/messages.ts';
import { derive } from '../src/model/derive.ts';
import { inactiveReason, type InactiveOption } from '../src/model/inactive.ts';
import type { ProjectConfig } from '../src/model/schema.ts';
import { cleanConfig, type DeepPartial } from './helpers.ts';

const single = { cluster: { deployment: 'standalone' as const, nodeCount: 1 } };
const fc = { storage: { primary: 'shared-block' as const, sharedBlockProtocol: 'fc' as const } };
const why = (patch: DeepPartial<ProjectConfig>, o: InactiveOption) =>
  inactiveReason(cleanConfig(patch), o);

describe('options that do nothing, greyed out (v1.13 item 1)', () => {
  it('knows when each option takes effect', () => {
    // Dedicated storage network
    expect(why({}, 'storage.dedicatedStorageNetwork')).toBeNull();
    expect(why(fc, 'storage.dedicatedStorageNetwork')).toBe('hbaOnly');
    expect(
      why(
        { ...single, storage: { primary: 'zfs-replication' } },
        'storage.dedicatedStorageNetwork',
      ),
    ).toBe('noStorageTraffic');
    expect(
      why({ ...single, storage: { primary: 'shared-file' } }, 'storage.dedicatedStorageNetwork'),
    ).toBeNull();
    expect(
      why(
        { storage: { primary: 'ceph', storageTopology: 'full-mesh' } },
        'storage.dedicatedStorageNetwork',
      ),
    ).toBe('fullMesh');
    // Full mesh and its routing
    expect(why({ storage: { primary: 'ceph' } }, 'storage.storageTopology')).toBeNull();
    expect(why({ storage: { primary: 'zfs-replication' } }, 'storage.storageTopology')).toBeNull();
    expect(why({ storage: { primary: 'shared-file' } }, 'storage.meshMode')).toBe(
      'meshNeedsCephOrZfs',
    );
    expect(
      why({ ...single, storage: { primary: 'zfs-replication' } }, 'storage.storageTopology'),
    ).toBe('standalone');
    // Jumbo frames: a cluster migrates over the storage network even with an FC SAN
    expect(why(fc, 'network.jumboFramesStorage')).toBeNull();
    expect(why({ ...single, ...fc }, 'network.jumboFramesStorage')).toBe('hbaOnly');
    // Arrays
    expect(
      why(
        { storage: { primary: 'shared-block', sharedBlockProtocol: 'sas' } },
        'storage.sanMirror',
      ),
    ).toBe('sasOneArray');
    expect(why(fc, 'storage.sanMirror')).toBeNull();
  });

  it('has a reason text for every reason in both languages', () => {
    for (const locale of ['en', 'de'] as const)
      for (const r of [
        'noStorageTraffic',
        'hbaOnly',
        'fullMesh',
        'meshNeedsCephOrZfs',
        'standalone',
        'sasOneArray',
      ] as const)
        expect(MESSAGES[locale].wizard.inactive[r]).toMatch(/\S/);
  });

  it('builds no mesh for a NAS, even when one was saved', () => {
    const c = cleanConfig({ storage: { primary: 'shared-file', storageTopology: 'full-mesh' } });
    expect(derive(c).isFullMesh).toBe(false);
    expect(planNetwork(c).mesh).toBeUndefined();
  });

  it('sets no jumbo frames, reports no dedicated network, raises no finding where they do nothing', () => {
    const c = cleanConfig({
      ...single,
      network: { jumboFramesStorage: true, nicGroups: [{ count: 2, speed: '1G' }] },
      storage: { ...fc.storage, dedicatedStorageNetwork: true },
    });
    const plan = planNetwork(c);
    expect(plan.links.every((l) => l.mtu === 1500)).toBe(true);
    const ids = evaluate(c).findings.map((f) => f.ruleId);
    expect(ids).not.toContain('network.dedicated-storage-ports');
    expect(ids).not.toContain('network.jumbo-frames');
    const storage = summaryFacts(c, plan).find((g) => g.title === 'Storage')!;
    expect(storage.facts.find(([k]) => k === 'Storage network')![1]).not.toMatch(/dedicated/i);
  });

  it('lists no storage network change for a value that does nothing on either side', () => {
    const before = cleanConfig(fc);
    const after = structuredClone(before);
    after.storage.dedicatedStorageNetwork = !before.storage.dedicatedStorageNetwork;
    expect(diffStorage(before, after).unplanned).not.toContain('storageNetwork');
  });

  it('sums up the storage network as it takes effect', () => {
    const sum = (patch: DeepPartial<ProjectConfig>) =>
      advancedSummaries(cleanConfig(patch), MESSAGES.en).storage;
    expect(sum(fc)).toBe('No storage traffic on the network');
    expect(sum({ storage: { primary: 'ceph', storageTopology: 'full-mesh' } })).toBe(
      'Storage on the full mesh',
    );
    expect(sum({ storage: { primary: 'ceph', dedicatedStorageNetwork: true } })).toBe(
      'Dedicated storage network',
    );
  });
});
