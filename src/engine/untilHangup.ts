// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

/**
 * Lines of bash that run a command and end it as soon as StrataProx hangs up: a read that was
 * stopped, or StrataProx itself. sshd ends then, and with it the parent of this script; the command
 * would go on for minutes, for nobody, and keep the next read out. `timeout` runs it as a group of
 * its own and hands a signal on to all of it. Its exit code is in `code` afterwards.
 *
 * Only for what changes nothing: a script that sets something up must never be cut off.
 */
export const untilHangup = (
  seconds: number,
  command: string,
): string => `timeout -k 5 ${seconds} ${command} < /dev/null 9>&- &
run=$!
watch=
if kill -0 "$PPID" 2> /dev/null; then
  ( while kill -0 "$PPID"; do sleep 1; done; kill "$run" ) < /dev/null > /dev/null 2>&1 9>&- &
  watch=$!
fi
wait "$run"; code=$?
[ -z "$watch" ] || kill "$watch" 2> /dev/null
`;
