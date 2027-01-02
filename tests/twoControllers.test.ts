// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { billOfMaterials } from '../src/engine/billOfMaterials.ts';
import { deviceCables } from '../src/engine/cables.ts';
import { deviceFaces } from '../src/engine/devicePorts.ts';
import { simulateFailure } from '../src/engine/failures.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { switchFaces } from '../src/engine/switchFaces.ts';
import { SAMPLES } from '../src/model/samples.ts';
import { withNasControllers } from '../src/model/storageEdit.ts';

/** Sven, round 29: the switch for two controllers changed nothing in the plan. */
const nas = () => {
  const s = SAMPLES.map((x) => x.build().config).find((c) => c.storage.primary === 'shared-file' && c.network.switch.redundantSwitches)!; // prettier-ignore
  return withNasControllers(s, false);
};

describe('a NAS with two controllers', () => {
  const one = nas();
  const two = withNasControllers(one, true);
  const faceOf = (c: typeof one) =>
    deviceFaces(c, planNetwork(c), switchFaces(c, planNetwork(c), {}, 'en', true)).find((d) => d.key.startsWith('nas-'))!; // prettier-ignore
  it('has two ports for each, one at every switch, and no bond over both', () => {
    expect(deviceCables(one, planNetwork(one)).find((r) => r.device === 'nas')!.count).toBe(2);
    expect(deviceCables(two, planNetwork(two)).find((r) => r.device === 'nas')!.count).toBe(4);
    const { links } = faceOf(two);
    expect(links.map((l) => l.ports.map((p) => p.n))).toEqual([[1, 2], [3, 4]]); // prettier-ignore
    for (const l of links) expect(new Set(l.ports.map((p) => p.on)).size).toBe(2);
    expect(links[1]!.ports[0]!.cable.port).toBe('Port 3, controller 2');
  });
  it('carries the same networks to both, as the other one takes the address over', () => {
    const rows = faceOf(two).links.flatMap((l) => l.ports.map((p) => p.cable.row!));
    expect(rows).toHaveLength(4);
    expect(new Set(rows.map((r) => `${r.untagged}|${r.tagged.join()}`)).size).toBe(1);
  });
  it('is ordered as one, and says whether the other can take over', () => {
    expect(JSON.stringify(billOfMaterials(two, planNetwork(two), 'en'))).toContain('with two controllers'); // prettier-ignore
    const says = (c: typeof one) => JSON.stringify(simulateFailure(c, planNetwork(c), { kind: 'storage', controller: true }, 'en')); // prettier-ignore
    expect(says(two)).toContain('it has cables of its own');
    const key = faceOf(two).key;
    const bundled = { ...two, network: { ...two.network, devicePorts: { [key]: { count: 2, bonds: [{ ports: [1, 2] }] } } } }; // prettier-ignore
    expect(says(bundled)).toContain('no cable of its own');
    // Switching it on once more arranges them anew.
    expect(withNasControllers(bundled, true).network.devicePorts).toBeUndefined();
  });
});
