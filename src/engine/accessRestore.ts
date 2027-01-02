// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { MESSAGES } from '../i18n/messages.ts';
import type { Locale } from '../i18n/types.ts';
import type { AccessFacts, KeptAccess } from '../model/accessFacts.ts';
import { CLUSTER_FW_PATH } from './firewall.ts';
import { sq } from './setupScript.ts';

/**
 * The part of the restore script that puts firewall rules and permissions back. It adds what is
 * missing and changes nothing that is there; the firewall stays off, as wrong rules lock people
 * out. Passwords, second factors and the values of API tokens were never read, so they are named
 * at the end. Every value goes through `sq`, as a project can come from a file.
 */

const ROOT = '${STRATAPROX_ROOT:-}';
const msg = (format: string, ...args: string[]) => ['msg', sq(format), ...args].join(' ');
const call = (...args: (string | number)[]) => args.map((a) => sq(String(a))).join(' ');

/** Switched off: whoever looks at the rules switches it on. */
export const firewallOff = (text: string): string =>
  text.replace(/^(\s*enable\s*:\s*)1\s*$/gim, '$10');

const HELPERS = String.raw`
UCFG="ROOTetc/pve/user.cfg"
# known KIND ID, member GROUP USER, granted DOWN PATH WHO ROLE: what is there already.
known() { [ -r "$UCFG" ] && awk -F: -v k="$1" -v i="$2" '$1 == k && $2 == i { f = 1 } END { exit !f }' "$UCFG"; }
member() { [ -r "$UCFG" ] && awk -F: -v g="$1" -v u="$2" '$1 == "group" && $2 == g && index("," $3 ",", "," u ",") { f = 1 } END { exit !f }' "$UCFG"; }
granted() { [ -r "$UCFG" ] && awk -F: -v d="$1" -v p="$2" -v w="$3" -v r="$4" '$1 == "acl" && $2 == d && $3 == p && index("," $4 ",", "," w ",") && index("," $5 ",", "," r ",") { f = 1 } END { exit !f }' "$UCFG"; }
realm_there() { grep -qE "^[a-z]+: *$1 *$" "ROOTetc/pve/domains.cfg" 2>/dev/null; }
want() { PLAN+=("$(printf '%q ' "$@")"); printf '> %s\n' "$*"; }
rules_file() {
  local f="ROOT$1"
  if [ -s "$f" ] && [ "$(cat "$f")" = "$2" ]; then return 0; fi
`
  .replaceAll('ROOTetc', `${ROOT}/etc`)
  .replaceAll('ROOT$1', `${ROOT}$1`);

/** Commands for what a read showed; those that need a secret are in `later`. */
function permissions(a: AccessFacts, later: string[]): string[] {
  const out: string[] = [];
  const groupsOf = (user: string) => a.groups.filter((g) => g.users.includes(user)).map((g) => g.id); // prettier-ignore
  for (const r of a.realms) {
    const options = r.options.flatMap((o) => [`--${o.key}`, o.value]);
    out.push(`realm_there ${sq(r.id)} || want ${call('pveum', 'realm', 'add', r.id, '--type', r.type, ...options)}`); // prettier-ignore
    if (r.options.some((o) => o.key === 'bind_dn')) later.push(`pveum realm modify ${r.id} --password <PASSWORD>`); // prettier-ignore
    if (r.type === 'openid') later.push(`pveum realm modify ${r.id} --client-key <KEY>`);
  }
  for (const r of a.roles)
    out.push(`known role ${sq(r.id)} || want ${call('pveum', 'role', 'add', r.id, '--privs', r.privs.join(','))}`); // prettier-ignore
  for (const g of a.groups)
    out.push(`known group ${sq(g.id)} || want ${call('pveum', 'group', 'add', g.id)}`);
  for (const u of a.users) {
    const groups = groupsOf(u.id);
    if (u.id !== 'root@pam') {
      out.push(
        `if ! known user ${sq(u.id)}; then`,
        `  want ${call('pveum', 'user', 'add', u.id, '--enable', u.on ? 1 : 0, ...(u.until ? ['--expire', u.until] : []))}`, // prettier-ignore
        'fi',
      );
      if (u.on && u.id.endsWith('@pve')) later.push(`pveum passwd ${u.id}`);
      if (u.on && u.id.endsWith('@pam')) later.push(`adduser ${u.id.slice(0, -4)}`);
    }
    for (const g of groups)
      out.push(`member ${call(g, u.id)} || want ${call('pveum', 'user', 'modify', u.id, '--groups', g, '--append', 1)}`); // prettier-ignore
  }
  for (const p of a.pools) {
    out.push(`known pool ${sq(p.id)} || want ${call('pveum', 'pool', 'add', p.id)}`);
  }
  for (const x of a.acl) {
    const down = x.down ? 1 : 0;
    const token = x.who.includes('!');
    const kind = token ? '--tokens' : x.who.startsWith('@') ? '--groups' : '--users';
    const who = x.who.replace(/^@/, '');
    const args = ['pveum', 'acl', 'modify', x.path, kind, who, '--roles', x.role, '--propagate', down]; // prettier-ignore
    // Its token has to be made first, and that shows a new secret.
    if (token)
      later.push(args.map((s) => (/^[\w./@!-]+$/.test(String(s)) ? s : sq(String(s)))).join(' ')); // prettier-ignore
    else out.push(`granted ${call(down, x.path, x.who, x.role)} || want ${call(...args)}`);
  }
  const tokens = a.tokens.map((t) => {
    const [user, name] = t.id.split('!');
    return `pveum user token add ${user} ${name} --privsep ${t.privsep ? 1 : 0}`;
  });
  // Before their permissions.
  later.unshift(...tokens);
  return out;
}

export function accessSection(
  kept: KeptAccess | undefined,
  hosts: readonly string[],
  locale: Locale,
): string[] {
  if (!kept || (!kept.access && !kept.rules)) return [];
  const t = MESSAGES[locale].engine.restoreScript;
  const m = t.access;
  const later: string[] = [];
  const { rules, access } = kept;
  const files = rules
    ? [
        ...(rules.cluster ? [`rules_file ${CLUSTER_FW_PATH} ${sq(firewallOff(rules.cluster).trimEnd())}`] : []), // prettier-ignore
        ...rules.hosts
          .filter((h) => hosts.includes(h.host))
          .map((h) => `rules_file ${sq(`/etc/pve/nodes/${h.host}/host.fw`)} ${sq(h.text.trimEnd())}`), // prettier-ignore
        ...rules.guests.map(
          (g) =>
            `if [ "$APPLY" -eq 0 ] || is_there ${g.id}; then rules_file /etc/pve/firewall/${g.id}.fw ${sq(g.text.trimEnd())}; fi`, // prettier-ignore
        ),
      ]
    : [];
  const commands = access ? permissions(access, later) : [];
  return [
    '',
    `# --- ${t.sections.access}`,
    `section ${sq(t.sections.access)}`,
    'PLAN=() FILES=() TEXTS=()',
    ...HELPERS.trim().split('\n'),
    '  if [ -s "$f" ]; then',
    '    # The one from the plan is replaced while it is off; any other stays.',
    `    if [ "$1" != ${CLUSTER_FW_PATH} ] || grep -qiE '^[[:space:]]*enable[[:space:]]*:[[:space:]]*1' "$f"; then ${msg(m.fileThere, '"$1"')}; return 0; fi`,
    '  fi',
    '  FILES+=("$1") TEXTS+=("$2")',
    '  printf \'> %s\\n\' "$1"',
    '}',
    ...commands,
    ...files,
    'if [ $((${#PLAN[@]} + ${#FILES[@]})) -eq 0 ]; then',
    `  ${msg(m.nothing)}`,
    'elif [ "$APPLY" -eq 0 ]; then',
    '  CHANGES=$((CHANGES + ${#PLAN[@]} + ${#FILES[@]}))',
    `elif ! confirm ${sq(m.ask)} "\${#PLAN[@]}" "\${#FILES[@]}"; then`,
    `  ${msg(m.notNow)}`,
    'else',
    '  for c in ${PLAN[@]+"${PLAN[@]}"}; do',
    '    # Written with %q above, so every word stays one word.',
    `    if eval "$c" </dev/null; then CHANGES=$((CHANGES + 1)); else ${msg(m.failed, '"$c"')}; fi`,
    '  done',
    '  i=0',
    '  while [ "$i" -lt "${#FILES[@]}" ]; do',
    `    f="${ROOT}\${FILES[$i]}"`,
    '    mkdir -p "$(dirname "$f")"',
    `    if [ -s "$f" ]; then cp "$f" "${ROOT}/root/strataprox-$(basename "$f").before"; fi`,
    '    printf \'%s\\n\' "${TEXTS[$i]}" >"$f"',
    '    i=$((i + 1)) CHANGES=$((CHANGES + 1))',
    '  done',
    `  if [ "\${#FILES[@]}" -gt 0 ]; then ${msg(m.off)}; fi`,
    'fi',
    ...(later.length > 0 ? [msg(m.later), ...later.map((l) => `printf '!   %s\\n' ${sq(l)}`)] : []),
    ...((access?.users.length ?? 0) > 0 ? [msg(m.factors)] : []),
  ];
}
