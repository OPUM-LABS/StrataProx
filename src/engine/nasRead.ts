// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { Json } from './collector.ts';

/**
 * A NAS tells only its version and those of its apps. Nothing is installed there: the key itself is
 * bound to this one line of commands, whoever uses it. What it prints becomes a read like that of a
 * server. Pure.
 */

export const NAS_MAKERS = ['truenas', 'synology', 'qnap'] as const;
export type NasMaker = (typeof NAS_MAKERS)[number];

export interface NasApp {
  /** As its maker calls it: “Hyper Backup”. */
  name: string;
  version: string;
  /** Not of the maker of the NAS: nobody here has a list for it. */
  foreign?: true;
}
export interface NasFacts {
  maker: NasMaker;
  /** `DSM`, `QTS`, `QuTS hero`, `TrueNAS`, `TrueNAS CORE`. */
  system: string;
  /** `7.2.2-72806-9`, `5.2.8.3350 build 20251216`, `25.10.9`. */
  version: string;
  /** null = not read. */
  apps: NasApp[] | null;
  /** Containers of Docker can run there; nobody looks into them. */
  docker: boolean;
}

/** Goes up when the line changes: then the key has to be put there anew. */
export const NAS_LINE_VERSION = 'nas-1';

/**
 * For `sh -c '…'` inside of `command="…"`: no single quotes, and double ones only with a backslash.
 * Of the settings of QNAP only four lines are shown, as the file also holds passwords.
 */
const LINE = [
  `echo strataprox-${NAS_LINE_VERSION}`,
  'hostname',
  'echo =synology',
  // The empty line ends a file whose last line has no end.
  'cat /etc.defaults/VERSION',
  'echo',
  'for f in /var/packages/*/INFO; do [ -r $f ] && echo =app && grep -E "^(package|displayname|version|maintainer)=" $f; done',
  'echo =qnap',
  'for f in /etc/config/uLinux.conf /etc/default_config/uLinux.conf; do [ -r $f ] && sed -n "/^.System/,/^.[A-Z].*]/p" $f | grep -E "^(Version|Number|Build Number) *=" && break; done',
  'grep -q " zfs " /proc/mounts && echo =zfs',
  'echo =qpkg',
  'grep -E "^([[]|(Display_Name|Version|Author) *=)" /etc/config/qpkg.conf',
  'echo =truenas',
  'cat /etc/version',
  'echo',
  '[ -d /mnt/.ix-apps ] && echo =ix-apps',
  'echo =end',
].join('; ');

/** What goes into the list of keys of an account on the NAS. */
export function nasKeyLine(publicKey: string): string {
  if (!/^ssh-ed25519 [A-Za-z0-9+/=]+$/.test(publicKey)) throw new Error('Not an ed25519 key');
  return `restrict,command="sh -c '${LINE.replaceAll('"', '\\"')}' 2>/dev/null" ${publicKey} strataprox-nas`;
}

export const NAS_FILENAME = 'strataprox-nas.sh';

/** Puts the key into the account that runs it. TrueNAS keeps its keys itself, so not there. */
export const nasSetup = (publicKey: string): string => `#!/bin/sh
# StrataProx: lets StrataProx see the versions on this NAS, and nothing else. For the account that runs it.
set -eu
no() { echo "strataprox-no $1"; exit 5; }
{ [ -r /etc.defaults/VERSION ] || [ -d /etc/config ]; } || {
  if [ -r /etc/version ] && grep -qi truenas /etc/version /etc/os-release 2> /dev/null; then no truenas; fi
  no nas; }
[ -d "$HOME" ] && [ -w "$HOME" ] || no home
# With a folder others may write to, the SSH server takes no key from it.
case "$(ls -ldL "$HOME")" in ?????w*|????????w*) no homeOpen ;; esac
umask 077
[ -d "$HOME/.ssh" ] || mkdir "$HOME/.ssh"
keys=$HOME/.ssh/authorized_keys
touch "$keys"
rest=$(grep -v ' strataprox-nas$' "$keys" || true)
{ [ -z "$rest" ] || printf '%s\\n' "$rest"; cat <<'STRATAPROX_KEY'
${nasKeyLine(publicKey)}
STRATAPROX_KEY
} > "$keys"
chmod 700 "$HOME/.ssh"; chmod 600 "$keys"
echo "StrataProx can see the versions on this NAS now."
`;

export const nasRemoval = (): string => `#!/bin/sh
keys=$HOME/.ssh/authorized_keys
[ -f "$keys" ] || { echo "$keys is missing, so nothing was taken away." >&2; exit 1; }
rest=$(grep -v ' strataprox-nas$' "$keys" || true)
if [ -n "$rest" ]; then printf '%s\\n' "$rest" > "$keys"; else : > "$keys"; fi
echo "The key is removed."
`;

/** `7.2.2-72806-9`, as Synology writes it in its advisories. */
function dsmVersion(v: Record<string, string>): string {
  const product =
    v.productversion ||
    [v.major ?? v.majorversion, v.minor ?? v.minorversion, v.micro === '0' ? '' : v.micro]
      .filter(Boolean)
      .join('.');
  const fix = v.smallfixnumber && v.smallfixnumber !== '0' ? `-${v.smallfixnumber}` : '';
  return product && v.buildnumber ? `${product}-${v.buildnumber}${fix}` : '';
}

const pairs = (lines: readonly string[]) =>
  Object.fromEntries(
    lines.flatMap((l) => {
      const m = /^([\w ]+?) *= *"?(.*?)"?\s*$/.exec(l);
      return m ? [[m[1]!, m[2]!.slice(0, 200)]] : [];
    }),
  );

/** `TrueNAS-SCALE-24.04.2`, `25.10.9` or `TrueNAS-13.0-U6.1 (3a5a…)`. */
function trueNasVersion(text: string): Pick<NasFacts, 'system' | 'version'> | null {
  const v = /(?:^|-)(\d+\.\d+(?:[.-][\w.]+)*)/.exec(text.trim())?.[1];
  return v ? { system: Number.parseInt(v) < 20 ? 'TrueNAS CORE' : 'TrueNAS', version: v } : null;
}

export function nasFactsOf(text: string): { host: string; facts: NasFacts } | null {
  const lines = text.split(/\r?\n/);
  if (lines[0] !== `strataprox-${NAS_LINE_VERSION}` || !lines.includes('=end')) return null;
  const host = (lines[1] ?? '').startsWith('=') ? '' : (lines[1] ?? '').trim().slice(0, 253);
  const parts: { name: string; lines: string[] }[] = [];
  for (const l of lines.slice(1))
    if (l.startsWith('=')) parts.push({ name: l.slice(1), lines: [] });
    else parts.at(-1)?.lines.push(l);
  const of = (name: string) => parts.find((p) => p.name === name)?.lines ?? [];
  const has = (name: string) => parts.some((p) => p.name === name);

  const dsm = dsmVersion(pairs(of('synology')));
  if (dsm) {
    const apps = parts
      .filter((p) => p.name === 'app')
      .map((p) => pairs(p.lines))
      .filter((a) => a.version && (a.displayname || a.package));
    const docker = apps.some((a) => /^(?:ContainerManager|Docker)$/.test(a.package ?? ''));
    return {
      host,
      facts: {
        ...{ maker: 'synology', system: 'DSM', version: dsm, docker },
        apps: apps.length === 0 ? null : apps.map((a) => ({
          name: a.displayname || a.package!,
          version: a.version!,
          ...(/synology/i.test(a.maintainer ?? '') ? {} : { foreign: true as const }),
        })), // prettier-ignore
      },
    };
  }
  const q = pairs(of('qnap'));
  if (q.Version && /^[hc]?\d+(?:\.\d+)+$/i.test(q.Version)) {
    const system = /^c/i.test(q.Version)
      ? 'QuTScloud'
      : /^h/i.test(q.Version) || has('zfs')
        ? 'QuTS hero'
        : 'QTS';
    const number = q.Number && !/\.\d+\.\d+\.\d+$/.test(q.Version) ? `.${q.Number}` : '';
    const build = /^\d{8}$/.test(q['Build Number'] ?? '') ? ` build ${q['Build Number']}` : '';
    const apps: Record<string, string>[] = [];
    let section: string[] = [];
    const done = () => {
      const a = pairs(section);
      if (a.Version && (a.Display_Name || a.id)) apps.push(a);
    };
    for (const l of of('qpkg')) {
      const id = /^\[(.+)\]\s*$/.exec(l)?.[1];
      if (id) {
        done();
        section = [`id = ${id}`];
      } else section.push(l);
    }
    done();
    return {
      host,
      facts: {
        ...{
          maker: 'qnap',
          system,
          version: `${q.Version.replace(/^[hc]/i, '')}${number}${build}`,
        },
        docker: apps.some((a) => a.id === 'container-station'),
        apps: apps.length === 0 ? null : apps.map((a) => ({
          name: a.Display_Name || a.id!,
          version: a.Version!,
          ...(/qnap/i.test(a.Author ?? '') ? {} : { foreign: true as const }),
        })), // prettier-ignore
      },
    };
  }
  const nas = trueNasVersion(of('truenas').find((l) => /\d/.test(l)) ?? '');
  return nas ? { host, facts: { maker: 'truenas', ...nas, apps: null, docker: has('ix-apps') } } : null; // prettier-ignore
}

const SYSTEMS: readonly { system: string; maker: NasMaker; form: RegExp }[] = [
  { system: 'DSM', maker: 'synology', form: /^\d+\.\d+(?:\.\d+)?-\d{4,6}(?:-\d{1,2})?$/ },
  { system: 'QTS', maker: 'qnap', form: /^\d+\.\d+\.\d+(?:\.\d+)?(?: build \d{8})?$/ },
  { system: 'QuTS hero', maker: 'qnap', form: /^\d+\.\d+\.\d+(?:\.\d+)?(?: build \d{8})?$/ },
  { system: 'TrueNAS', maker: 'truenas', form: /^\d{2}\.\d{2}(?:\.\d+)*$/ },
  { system: 'TrueNAS CORE', maker: 'truenas', form: /^1\d\.\d(?:-U\d+(?:\.\d+)?)?$/ },
];
export const NAS_SYSTEMS = SYSTEMS.map((s) => s.system);

/** What somebody typed from the page of the NAS; null = it does not look like a version of it. */
export function nasByHand(system: string, typed: string): NasFacts | null {
  const s = SYSTEMS.find((x) => x.system === system);
  const version = typed
    .trim()
    .replace(/^(?:DSM|QTS|QuTS hero|TrueNAS(?:[ -](?:SCALE|CORE))?)[ -]*/i, '')
    .replace(/^h/i, '')
    .replace(/\s*[Uu]pdate\s*(\d+)$/, '-$1')
    .replace(/\s*\(?(\d{4})\/?(\d{2})\/?(\d{2})\)?$/, ' build $1$2$3')
    .replace(/\s*build\s*build\s*/i, ' build ')
    .replace(/\s+/g, ' ');
  return s?.form.test(version)
    ? { maker: s.maker, system, version, apps: null, docker: false }
    : null;
}

/** As the service keeps it. */
export const nasRoot = (host: string, facts: NasFacts, at: string): Record<string, Json> => ({
  strataprox: 'nas',
  version: 1,
  collectedAt: at,
  system: { hostname: host },
  nas: facts,
});
