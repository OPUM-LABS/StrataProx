// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { backupJobs } from './backupJobs.ts';
import { bom } from './bom.ts';
import { racks } from './racks.ts';
import { switchFaces } from './switchFaces.ts';
import { change } from './change.ts';
import { firewall } from './firewall.ts';
import { checklist } from './checklist.ts';
import { clusterImport } from './clusterImport.ts';
import { clusterScript } from './clusterScript.ts';
import { confirm } from './confirm.ts';
import { diskScript } from './diskScript.ts';
import { pbsScript } from './pbsScript.ts';
import { restoreScript } from './restoreScript.ts';
import { install } from './install.ts';
import { guestCreate } from './guestCreate.ts';
import { inventory } from './inventory.ts';
import { markdown } from './markdown.ts';
import { backupState } from './backupState.ts';
import { lineHelp } from './lineHelp.ts';
import { forecast } from './forecast.ts';
import { look } from './look.ts';
import { storageFill } from './storageFill.ts';
import { verify } from './verify.ts';
import { network } from './network.ts';
import { qdevice } from './qdevice.ts';
import { report } from './report.ts';
import { router } from './router.ts';
import { script } from './script.ts';
import { summary } from './summary.ts';
import { topology } from './topology.ts';
import type { engine as en } from '../../en/engine/index.ts';
import type { Translation } from '../../types.ts';

export const engine: Translation<typeof en> = {
  backupJobs,
  bom,
  racks,
  switchFaces,
  change,
  firewall,
  checklist,
  clusterImport,
  clusterScript,
  confirm,
  diskScript,
  pbsScript,
  restoreScript,
  router,
  guestCreate,
  install,
  inventory,
  markdown,
  network,
  qdevice,
  report,
  script,
  summary,
  topology,
  backupState,
  lineHelp,
  forecast,
  look,
  storageFill,
  verify,
};
