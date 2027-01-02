// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * What more than one page or paper tells is worked out in one place. Most of what testers found in
 * round 28 were two places that worked out the same thing, one of them with a little less of what is
 * known. Whoever needs such a fact asks the function named here; a new one that two places tell goes
 * on this list.
 */
const ONE_PLACE: { what: string; raw: RegExp; ask: string; allowed: string[] }[] = [
  {
    what: 'the design check of a project',
    raw: /(?<![\w.])evaluate\(/,
    ask: 'checkOf or checkOfRunning (engine/designCheck.ts), on a page useEvaluation',
    allowed: [
      'engine/designCheck.ts',
      'engine/rulesEngine.ts',
      // Two designs beside each other, without what was accepted or read.
      'engine/changePlan.ts',
      'model/samples.ts',
    ],
  },
  {
    what: 'which warnings somebody has to do something about',
    raw: /status === 'open' && (?:\w+\.live && )?\w+\.severity !== 'info'/,
    ask: 'isOpenWarning (engine/designCheck.ts)',
    allowed: ['engine/designCheck.ts'],
  },
  {
    what: 'the tasks and when they are due',
    raw: /(?<![\w.])routinesOf\(/,
    ask: 'tasksOf and neverDone (lib/routines.ts), on a page useTasksOf or useRoutines',
    allowed: ['lib/routines.ts'],
  },
  {
    what: 'whether the guests fit on the storage, with those still to come',
    raw: /(?<![\w.])(?:stillToCome|cephFill)\(/,
    ask: 'guestSpace (engine/guestSpace.ts)',
    allowed: [
      'engine/guestSpace.ts',
      'engine/moves.ts',
      'engine/storageFill.ts',
      // How many they are, and how much memory and backup they need; not whether they fit.
      ...['engine/guestLoad.ts', 'engine/backupGuests.ts', 'engine/compareWords.ts'],
      ...['lib/projectHome.ts', 'engine/report/build.ts'],
      ...['components/guests/GuestList.tsx', 'engine/rules/cluster.rules.ts'],
      // A light in the drawing: how full it is.
      'engine/topologyLive.ts',
    ],
  },
  {
    what: 'how much data the guests are, all of them together',
    raw: /(?<![\w.])(?:guestDataTb|allGuestsTb)\(/,
    ask: '`compute.counted` of the design (engine/guestLoad.ts), or backupDataTb for what the backups hold',
    allowed: [
      ...['engine/guestLoad.ts', 'engine/guestSpace.ts'],
      // Asks whether the number somebody typed in is too small for the list.
      'engine/rules/storage.rules.ts',
    ],
  },
  {
    what: 'the data a paper names for a storage',
    raw: /counted\?\.mainTb/,
    ask: 'dataSaid (engine/storageCapacity.ts)',
    // The button that takes the number over into the design.
    allowed: ['engine/storageCapacity.ts', 'components/wizard/GuestData.tsx'],
  },
  {
    what: 'whether a step of a disk is done',
    raw: /(?<![\w.])swapOf\(change/,
    ask: 'repairProof (engine/repairProof.ts)',
    allowed: [
      ...['engine/repairProof.ts', 'engine/diskRoles.ts'],
      // The names and serial numbers of the disks, for the commands and for the history.
      ...['engine/changePlan.ts', 'store/projectStore.ts'],
    ],
  },
  {
    what: 'whether a change that was given up is settled',
    raw: /(?<![\w.])putBack\(|points\?\.\[leftKey\(\w+\)\]\?\.settled/,
    ask: 'leftStand or isLeftOver (engine/changeLog.ts)',
    allowed: ['engine/changeLog.ts', 'engine/putBack.ts'],
  },
  {
    what: 'whether the backup jobs on the servers are those of the design',
    raw: /\bf\.backupJobs\b|\)\[0\]\?\.backupJobs/,
    ask: 'jobsApart (engine/jobsApart.ts)',
    allowed: ['engine/jobsApart.ts'],
  },
  {
    what: 'the votes of a QDevice nobody reaches',
    raw: /(?<!function )qdeviceReached\(/,
    ask: 'qdeviceVotesGone (engine/switchNet.ts)',
    allowed: ['engine/switchNet.ts', 'engine/switchFailure.ts'],
  },
  {
    what: 'the clock of a paper',
    raw: /Date\.now\(\)/,
    ask: 'the `now` of its context (engine/report/context.ts)',
    allowed: [
      ...everyFile().filter((f) => !f.startsWith('engine/report/')),
      // Only where a paper begins.
      'engine/report/build.ts',
    ],
  },
  {
    what: 'the VLAN and the subnet of the remote maintenance',
    raw: /(?<!'network\.)\boob\??\.(?:subnet|vlan)\b/,
    ask: 'maintenanceNet or inManagement (model/maintenance.ts)',
    allowed: [
      'model/maintenance.ts',
      // Where it is entered, read or moved.
      ...['model/freeStart.ts', 'engine/clusterImport.ts'],
      ...['components/wizard/OobNetworkRow.tsx', 'components/wizard/sectionInfos.ts'],
      'store/projectStore.ts',
      // The plan of its ports, which has asked already.
      ...['engine/oobPlan.ts', 'engine/checklistGenerator.ts'],
      // Only after `inManagement` has said that it is one of its own.
      ...['engine/networks.ts', 'engine/networkUse.ts', 'engine/serverNets.ts', 'engine/router.ts'],
      ...['engine/guestVlans.ts', 'engine/clusterFit.ts', 'engine/addressPlan.ts'],
      ...['engine/portVlans.ts', 'engine/whatChanged.ts'],
    ],
  },
  {
    what: 'the guests on a bridge that no server has',
    raw: /function guestsOn\w*\(\s*\{?\s*(?:project|servers)/,
    ask: 'guestsOnBridge (engine/onServers.ts)',
    allowed: ['engine/onServers.ts'],
  },
];

function everyFile(dir = 'src', under = ''): string[] {
  return readdirSync(join(dir, under), { withFileTypes: true }).flatMap((e) => {
    const at = under ? `${under}/${e.name}` : e.name;
    return e.isDirectory() ? everyFile(dir, at) : /\.tsx?$/.test(e.name) ? [at] : [];
  });
}

describe('one place knows', () => {
  const files = everyFile().map((f) => ({ f, text: readFileSync(join('src', f), 'utf8') }));
  for (const { what, raw, ask, allowed } of ONE_PLACE)
    it(what, () => {
      const others = files.filter((x) => !allowed.includes(x.f) && raw.test(x.text)).map((x) => x.f); // prettier-ignore
      expect(others, `ask ${ask}`).toEqual([]);
    });
});
