// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { MESSAGES } from '../i18n/messages.ts';
import { sq } from './setupScript.ts';

/**
 * Bash of the cluster script for a backup server that still has encrypted backups after the
 * cluster was lost: which key they need, and that key from the paper or the file someone kept.
 * A new key would leave them unreadable, so it is made only when nothing is encrypted yet, or
 * when someone says so. The old key is never shown, and lies only for a moment in a file, as
 * `pvesm` takes it from one.
 */

type Texts = (typeof MESSAGES)['en']['engine']['clusterScript'];

// Bash's own ${…}, apart from those of the template below.
const IN_APP = '${STRATAPROX_ASK:-}';
const KEY_FILE = '${STRATAPROX_ROOT:-}/etc/pve/priv/storage/pbs1.enc';

const msg = (format: string, ...args: string[]) => ['msg', sq(format), ...args].join(' ');

const functions = (t: Texts) => String.raw`
key_exists() { [ -e "${KEY_FILE}" ]; }
# old_backups: how many backups pbs1 has, how many are encrypted, the fingerprints of their keys.
old_backups() {
  pvesh get "/nodes/$FIRST/storage/pbs1/content" --content backup --output-format json 2>/dev/null |
    perl -MJSON::PP -0777 -e 'my $d = eval { decode_json(<STDIN> // "") };
      exit 1 unless ref $d eq "ARRAY";
      my @e = grep { $_->{encrypted} } @$d;
      my %f = map { lc $_->{encrypted} => 1 } @e;
      print join(" ", scalar @$d, scalar @e, grep { $_ ne "1" } sort keys %f), "\n"'
}
# read_key: the key in stdin on one line, then its fingerprint. 3 = there is none, 4 = it has a password.
read_key() {
  perl -MJSON::PP -0777 -e 'my ($k) = (<STDIN> // "") =~ /(\{.*\})/s;
    my $d = eval { decode_json($k // "") };
    exit 3 unless ref $d eq "HASH" && $d->{data};
    exit 4 if $d->{kdf};
    print JSON::PP->new->canonical->encode($d), "\n", lc($d->{fingerprint} // ""), "\n"'
}
count() { printf '%s' "$2" | tr -dc "$1" | wc -c; }
# use_old_key: asks for the key of OLD_PRINTS until one fits; fails when nobody has it.
use_old_key() {
  local text more got print code file
  while :; do
    KIND=secret ask ${sq(t.ask.oldKey)}
    text="$ANSWER"
    [ -n "$text" ] || return 1
    if [ -z "${IN_APP}" ]; then
      # In a terminal a printed key arrives line by line, up to the bracket that closes it.
      while { [[ "$text" == -----BEGIN* ]] && [[ "$text" != *'{'* ]]; } ||
        [ "$(count '{' "$text")" -gt "$(count '}' "$text")" ]; do
        read -r -s more || break
        text+="$more"
      done
      # What comes after it, such as its QR code, is no answer to the next question.
      if [ -t 0 ]; then while read -r -s -t 1 more; do :; done; fi
      if [[ "$text" == /* ]] && [ -r "$text" ]; then text="$(cat "$text")"; fi
    fi
    code=0
    got="$(printf '%s' "$text" | read_key)" || code=$?
    if [ "$code" -eq 4 ]; then ${msg(t.msg.oldKeyLocked)}; continue; fi
    if [ "$code" -ne 0 ]; then ${msg(t.msg.oldKeyBad)}; continue; fi
    # An old key may not know its own fingerprint; then nothing can be compared.
    print="$(printf '%s\n' "$got" | sed -n 2p)"
    if [ -n "$print" ] && [ -n "$OLD_PRINTS" ] && [[ " $OLD_PRINTS " != *" $print "* ]]; then
      ${msg(t.msg.oldKeyOther, '"$(printf %.23s "$print")"', '"$(printf %.23s "$OLD_PRINTS")"')}
      continue
    fi
    # /run is in memory.
    file="$(umask 077; mktemp /run/strataprox-key.XXXXXX 2>/dev/null || mktemp)"
    printf '%s\n' "$got" | sed -n 1p >"$file"
    code=0
    run "$FIRST" pvesm set pbs1 --encryption-key "$file" || code=$?
    rm -f "$file"
    [ "$code" -eq 0 ] || return "$code"
    ${msg(t.msg.oldKeyUsed)}
    if [[ "$OLD_PRINTS" == *' '* ]]; then ${msg(t.msg.oldKeySeveral)}; fi
    return 0
  done
}
`;

/** The key for the storage pbs1; `make` are the commands that make a new one. */
export function encryptionKeyLines(t: Texts, make: string[]): string[] {
  const { msg: m, later } = t;
  const fresh = (indent: string) => make.map((l) => indent + l);
  return [
    ...functions(t).trim().split('\n'),
    'if key_exists; then',
    `  ${msg(m.keyExists)}`,
    'elif [ "$APPLY" -eq 0 ] && ! storage_exists pbs1; then',
    ...fresh('  '),
    'else',
    '  OLD="$(old_backups)" || OLD=unknown',
    '  read -r OLD_ALL OLD_LOCKED OLD_PRINTS <<<"$OLD"',
    '  if [ "$OLD" = unknown ]; then',
    `    ${msg(m.oldUnknown)}`,
    `    LATER+=(${sq(later.oldKey)})`,
    '  elif [ "$OLD_LOCKED" -eq 0 ]; then',
    ...fresh('    '),
    '  else',
    `    ${msg(m.oldLocked, '"$OLD_ALL"', '"$OLD_LOCKED"')}`,
    '    if [ "$APPLY" -eq 0 ]; then',
    '      CHANGES=$((CHANGES + 1))',
    `      ${msg(m.oldKeyWould)}`,
    '    elif ! use_old_key; then',
    `      if confirm ${sq(m.askNewKey)} "$OLD_LOCKED"; then`,
    ...fresh('        '),
    '      else',
    `        LATER+=(${sq(later.oldKey)})`,
    '      fi',
    '    fi',
    '  fi',
    'fi',
  ];
}

/** Before the backup job is made: without its key it would write backups anyone can read. */
export const jobWaitsLines = (t: Texts): string[] => [
  '  elif [ "$APPLY" -eq 1 ] && ! key_exists; then',
  `    ${msg(t.msg.jobWaits)}`,
];
