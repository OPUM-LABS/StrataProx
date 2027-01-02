// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { MESSAGES } from '../i18n/messages.ts';
import type { Locale } from '../i18n/types.ts';
import type { ProjectConfig } from '../model/schema.ts';
import { joinCommand } from './clusterScript.ts';
import type { NetworkPlan } from './networkGenerator.ts';
import { allNodes, roleIp, type NodeInfo } from './networkRenderer.ts';
import { sq } from './setupScript.ts';

/**
 * Lets one server join the cluster without typing a password (PLAN.md v2.0 item 5). The
 * first server has this server's public key by then, as it would get it by joining anyway,
 * and `firstHostKey` is the one confirmed in the app; so `--use_ssh` needs no answer.
 */
export function renderJoinScript(
  config: ProjectConfig,
  plan: NetworkPlan,
  node: NodeInfo,
  firstHostKey: string,
  locale: Locale = 'en',
): string {
  const { join: t } = MESSAGES[locale].engine.clusterScript;
  const { msg } = MESSAGES[locale].engine.script;
  const first = allNodes(config)[0]!;
  const address = roleIp(plan, 'management', first) ?? first.fqdn;
  const command = joinCommand(config, plan, node, ' --use_ssh');
  return `#!/usr/bin/env bash
set -euo pipefail
CLUSTER=${sq(config.cluster.clusterName)}
HOST=${sq(node.hostname)}
say() { local f="$1"; shift; printf "$f\\n" "$@"; }
[ "$(hostname -s)" = "$HOST" ] || { say ${sq(msg.wrongHost)} "$HOST" "$(hostname -s)" >&2; exit 1; }
# What it looks through is read to its end first: a pipe that closes early ends the script.
quorate() { grep -qE '^Quorate: +Yes' <<< "$(pvecm status 2>/dev/null)"; }
if pvecm status >/dev/null 2>&1; then
  NAME="$(pvecm status | awk -F': *' '/^Name:/ && !n++ { print $2 }')"
  [ "$NAME" = "$CLUSTER" ] || { say ${sq(t.other)} "$NAME" "$CLUSTER" >&2; exit 1; }
else
  KNOWN="\${STRATAPROX_ROOT:-}/root/.ssh/known_hosts"
  LINE=${sq(`${address} ${firstHostKey}`)}
  install -d -m 0700 "$(dirname "$KNOWN")"
  grep -qxF "$LINE" "$KNOWN" 2>/dev/null || printf '%s\\n' "$LINE" >>"$KNOWN"
  say ${sq(msg.running)} ${sq(command)}
  ${command}
fi
say ${sq(t.wait)}
for _ in $(seq 60); do
  if quorate; then say ${sq(t.done)} "$HOST" "$CLUSTER"; exit 0; fi
  sleep 2
done
say ${sq(t.failed)} >&2
exit 1
`;
}
