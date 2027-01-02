// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { plainName, type ProjectLabel } from '../src/lib/ownNumbers.ts';
import { gzipSync } from 'node:zlib';
import { COLLECTOR_SCRIPT } from '../src/engine/collectorScript.ts';
import { PORTS_SCRIPT } from './portsScript.ts';

/**
 * What the installer ISO gets so that it reads a machine before it installs one (PLAN.md, “Read the
 * servers”). Proxmox's own files stay as they are: one small archive beside them, and two words in
 * the start menu. It is unpacked over the installer's start system; its `init` adds one line to
 * Proxmox's, which adds one to the script that begins the automated installation. Where those lines
 * are not found, as in a version to come, nothing is added and the ISO installs as always.
 *
 * On the machine everything is only read; it runs in memory, before any disk is touched.
 */

/** In the ISO. */
export const READER_IMAGE = '/boot/strataprox.img';
export const GRUB_CONFIG = '/boot/grub/grub.cfg';
/** The kernel starts this instead of the installer's `/init`, which it then becomes. */
const INIT = '/strataprox/init';

export interface ReaderTarget {
  host: string;
  port: number;
  token: string;
  /** SHA-256 of the certificate, in any spelling. */
  fingerprint: string;
  /** The tag of the network StrataProx is reached in; null = untagged. */
  vlan: number | null;
  /** Shown on the screen: a stick does not say of which project it is. */
  label?: ProjectLabel | null;
}

const init = `#!/bin/sh
# Adds one line to Proxmox's own init and hands over to it. Not found: nothing changes.
/bin/sed -i 's|^\\( *\\)echo "switching root from initrd.*|. /strataprox/hook\\n&|' /init
exec /init
`;

/** Runs in Proxmox's init, once the installer's system is there and before it starts. */
const hook = `cp -r /strataprox /mnt/.installer-mp/strataprox &&
  sed -i 's#^/usr/bin/proxmox-low-level-installer dump-env#/bin/bash /strataprox/read.sh || true\\n&#' /mnt/.installer-mp/usr/sbin/unconfigured.sh
`;

const read = `#!/bin/bash
# StrataProx: reads this machine, reports it, and says how it goes on. It writes to no disk.
cd /strataprox || exit 0
say() { echo; echo "===== StrataProx ====="; printf '%s\\n' "$@"; echo "======================"; echo; }
project=$(cat ./project 2>/dev/null)
say \${project:+"$project"} "Reading this machine. Nothing on its disks is changed."
timeout 180 bash ./collect.sh --out /run/strataprox.json
if [ ! -s /run/strataprox.json ]; then
  say "This machine could not be read. It goes on with the installer."
  exit 0
fi
# The network StrataProx is in has a tag: a card of its own for it, only for this moment.
tagged=()
if [ -s ./vlan ]; then
  vlan=$(cat ./vlan)
  for nic in /sys/class/net/*; do
    name=\${nic##*/}
    [ -e "$nic/device" ] && [ "$(cat "$nic/carrier" 2>/dev/null)" = 1 ] || continue
    link="spx\${#tagged[@]}"
    ip link add link "$name" name "$link" type vlan id "$vlan" && ip link set "$link" up || continue
    tagged+=("$link")
    timeout 25 dhclient -1 "$link" >/dev/null 2>&1
  done
fi
python3 -I ./send.py
result=$?
if [ $result = 11 ]; then
  say \${project:+"$project"} "StrataProx has read this machine. Nothing was changed." \\
    "It stays on, so that you can find out which port is which:" \\
    "in StrataProx under Networking, Server ports. There you also switch it off."
  python3 -I ./ports.py
  result=$?
fi
for link in "\${tagged[@]}"; do dhclient -r "$link" >/dev/null 2>&1; ip link del "$link" 2>/dev/null; done
case $result in
  10)
    say \${project:+"$project"} "StrataProx has read this machine. Nothing was changed." \\
      "It switches itself off now. You can take the stick out and start the next one."
    sleep 5; sync; echo o > /proc/sysrq-trigger; sleep 60 ;;
  3) say "Something with another certificate answers as StrataProx: nothing was sent." \\
      "Was its certificate renewed? Then build a new ISO." ;;
  4) say "StrataProx was not reached. Is the cable in, and is there a DHCP server?" ;;
  5) say "StrataProx did not take this report. Is this ISO of a project that is gone?" ;;
esac
exit 0
`;

const send = `import hashlib, http.client, json, ssl, sys, time
c = json.load(open('/strataprox/config.json'))
body = open('/run/strataprox.json', 'rb').read()
context = ssl.create_default_context()
context.check_hostname = False
context.verify_mode = ssl.CERT_NONE
# A port can take a while until it lets something through.
for left in range(5, -1, -1):
    try:
        h = http.client.HTTPSConnection(c['host'], c['port'], timeout=20, context=context)
        h.connect()
        # Before anything is sent: is it the StrataProx that built this ISO?
        if hashlib.sha256(h.sock.getpeercert(True)).hexdigest() != c['fingerprint']:
            sys.exit(3)
        h.request('POST', '/install/read', body, {'Authorization': 'Bearer ' + c['token'], 'Content-Type': 'application/json', 'X-StrataProx-Can': 'stay'})
        r = h.getresponse()
        answer = r.read()
        if r.status != 200:
            print('StrataProx says', r.status)
            sys.exit(5)
        sys.exit({'off': 10, 'stay': 11}.get(json.loads(answer).get('then'), 0))
    except (OSError, http.client.HTTPException) as e:
        print('StrataProx not reached:', e)
        if left:
            time.sleep(5)
sys.exit(4)
`;

/** One file of the archive; a folder has no `data`. */
interface Packed {
  path: string;
  mode: number;
  data?: Buffer;
}

/** A cpio archive as the Linux kernel unpacks it at its start (“newc”). */
export function cpio(files: readonly Packed[]): Buffer {
  const pad = (n: number) => Buffer.alloc((4 - (n % 4)) % 4);
  const entry = ({ path, mode, data }: Packed, inode: number) => {
    const body = data ?? Buffer.alloc(0);
    const name = Buffer.from(`${path}\0`);
    const fields = [inode, mode, 0, 0, 1, 0, body.length, 0, 0, 0, 0, name.length, 0];
    const head = Buffer.from(
      `070701${fields.map((f) => f.toString(16).toUpperCase().padStart(8, '0')).join('')}`,
    );
    return [head, name, pad(head.length + name.length), body, pad(body.length)];
  };
  return Buffer.concat([
    ...files.flatMap((f, i) => entry(f, i + 1)),
    ...entry({ path: 'TRAILER!!!', mode: 0 }, 0),
  ]);
}

const FOLDER = 0o40755;
const PROGRAM = 0o100755;
/** The token is in it, so nobody but root reads it there. */
const FILE = 0o100600;

/** The archive for the ISO, to be loaded after the installer's own. */
export function readerImage(target: ReaderTarget): Buffer {
  const { host, port, token, fingerprint, vlan, label } = target;
  const config = {
    ...{ host, port, token },
    fingerprint: fingerprint.replaceAll(':', '').toLowerCase(),
  };
  const files: Record<string, string> = {
    ...{ hook, 'send.py': send, 'ports.py': PORTS_SCRIPT, 'config.json': JSON.stringify(config) },
    ...{ 'collect.sh': COLLECTOR_SCRIPT, vlan: vlan === null ? '' : String(vlan) },
    project: label ? `Project ${label.code} ${plainName(label.name)}`.trim() : '',
  };
  return gzipSync(
    cpio([
      { path: 'strataprox', mode: FOLDER },
      { path: 'strataprox/init', mode: PROGRAM, data: Buffer.from(init) },
      { path: 'strataprox/read.sh', mode: PROGRAM, data: Buffer.from(read) },
      ...Object.entries(files).map(([name, text]) => ({
        path: `strataprox/${name}`,
        mode: FILE,
        data: Buffer.from(text),
      })),
    ]),
  );
}

/**
 * The start menu with the archive in each entry that installs by itself; null when there is none
 * as it is known here, so that the ISO stays as Proxmox's tool made it.
 */
export function menuWithReader(menu: string): string | null {
  const lines = menu.split('\n');
  let found = false;
  for (let i = 0; i < lines.length; i++) {
    if (!/^\s*linux(efi)?\s.*\bproxmox-start-auto-installer\b/.test(lines[i]!)) continue;
    // Its archive stands below, before the entry ends.
    const at = lines.findIndex((l, n) => n > i && /^\s*(initrd(efi)?\s|\}|menuentry\b)/.test(l));
    if (at < 0 || !/^\s*initrd/.test(lines[at]!)) continue;
    if (lines[i]!.includes('rdinit=')) continue;
    lines[i] = `${lines[i]!.trimEnd()} rdinit=${INIT}`;
    lines[at] = `${lines[at]!.trimEnd()} ${READER_IMAGE}`;
    found = true;
  }
  return found ? lines.join('\n') : null;
}
