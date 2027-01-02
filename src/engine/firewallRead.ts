// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { Json } from './collector.ts';
import { uniFiOf } from './unifi.ts';

/**
 * OPNsense and pfSense tell their version, that of the FreeBSD below, and the list of packages.
 * Nothing is installed there: the key itself is bound to this one line of commands, like on a NAS.
 * Both write the keys of an account from their own settings, so the line is put in on their page.
 * Pure.
 */

export type FirewallMaker = 'opnsense' | 'pfsense' | 'ipfire' | 'unifi';

export interface FirewallFacts {
  maker: FirewallMaker;
  /** OPNsense comes as community and business edition, pfSense as CE and Plus; the others as one. */
  edition: 'community' | 'business' | 'ce' | 'plus' | 'development' | 'only';
  /** Of UniFi: which device or application (engine/unifi.ts). */
  model?: string;
  /** `26.7.10p2`, `26.1.11_10`; `2.8.1`, `2.4.4-p3`, `26.07`; `2.29-core207`; `5.1.31`. */
  version: string;
  /** `15.1-RELEASE-p7`; '' = not told. The kernel that runs, the one installed, and the rest. */
  running: string;
  kernel: string;
  base: string;
  /** null = not read. */
  packages: { name: string; version: string }[] | null;
}

/** Goes up when the line changes: then the key has to be put there anew. */
export const FIREWALL_LINE_VERSION = 'firewall-1';

/**
 * For `sh -c '…'` inside of `command="…"`: no single quotes, and double ones only with a backslash.
 * The account can have `csh`, which does not know `2>`: so errors are sent away inside of `sh`, and
 * there is no exclamation mark.
 */
const LINE = [
  'exec 2>/dev/null',
  `echo strataprox-${FIREWALL_LINE_VERSION}`,
  'hostname',
  'echo =opnsense',
  'grep -E "CORE_(NAME|PKGVERSION)" /usr/local/opnsense/version/core',
  'if [ -d /usr/local/share/pfSense ] || grep -q pfSense /etc/platform; then echo =pfsense; cat /etc/version; echo; echo =patch; cat /etc/version.patch /etc/versionpatch; echo; fi',
  'echo =running',
  'uname -r',
  'echo =kernel',
  'freebsd-version -k',
  'echo =base',
  'freebsd-version -u',
  'echo =packages',
  'for p in /usr/local/sbin/pkg-static /usr/local/sbin/pkg /usr/sbin/pkg; do [ -x $p ] && $p query \\"%n %v\\" && break; done',
  // Whatever comes last need not end its line.
  'echo',
  'echo =end',
].join('; ');

/** What goes into the field for the keys of an account on the firewall. */
export const firewallKeyLine = (publicKey: string): string => bound(publicKey, LINE);
function bound(publicKey: string, line: string): string {
  if (!/^ssh-ed25519 [A-Za-z0-9+/=]+$/.test(publicKey)) throw new Error('Not an ed25519 key');
  return `restrict,command="sh -c '${line.replace(/(?<!\\)"/g, '\\"')}'" ${publicKey} strataprox-firewall`;
}

/** IPFire is a small Linux, and has its keys in a file like any other. */
const IPFIRE_LINE = [
  'exec 2>/dev/null',
  `echo strataprox-${FIREWALL_LINE_VERSION}`,
  'hostname',
  'echo =ipfire',
  'cat /etc/system-release',
  'echo',
  'echo =core',
  'cat /opt/pakfire/db/core/mine',
  'echo',
  'echo =end',
].join('; ');

export const IPFIRE_FILENAME = 'strataprox-ipfire.sh';
const KEYS = '/root/.ssh/authorized_keys';

/** Puts the key into the account of root, the only one that may use SSH there. */
export const ipFireSetup = (publicKey: string): string => `#!/bin/sh
# StrataProx: lets StrataProx see the version of this IPFire, and nothing else.
set -eu
[ -d /opt/pakfire ] || { echo "strataprox-no ipfire"; exit 5; }
umask 077
[ -d /root/.ssh ] || mkdir /root/.ssh
touch ${KEYS}
rest=$(grep -v ' strataprox-firewall$' ${KEYS} || true)
{ [ -z "$rest" ] || printf '%s\\n' "$rest"; cat <<'STRATAPROX_KEY'
${bound(publicKey, IPFIRE_LINE)}
STRATAPROX_KEY
} > ${KEYS}
chmod 700 /root/.ssh; chmod 600 ${KEYS}
echo "StrataProx can see the version of this IPFire now."
`;

export const ipFireRemoval = (): string => `#!/bin/sh
[ -f ${KEYS} ] || { echo "${KEYS} is missing, so nothing was taken away." >&2; exit 1; }
rest=$(grep -v ' strataprox-firewall$' ${KEYS} || true)
if [ -n "$rest" ]; then printf '%s\\n' "$rest" > ${KEYS}; else : > ${KEYS}; fi
echo "The key is removed."
`;

const MAX_PACKAGES = 5000;
const RELEASE = /^\d+\.\d+-[A-Z0-9]+(?:-p\d+)?/;

/** `2.4.4-RELEASE` with the patch 3, `26.07-RELEASE`; what is no release has no advisories. */
function pfSense(text: string, patch: string): Pick<FirewallFacts, 'edition' | 'version'> | null {
  const m = /^(\d+\.\d+(?:\.\d+)?)(?:-([A-Z]+[\w.-]*))?/.exec(text.trim());
  if (!m) return null;
  const [, version = '', kind = 'RELEASE'] = m;
  const p = /^\d+$/.test(patch) && patch !== '0' ? patch : /-p(\d+)$/.exec(kind)?.[1];
  if (!kind.startsWith('RELEASE')) return { edition: 'development', version: `${version}-${kind}` };
  return {
    edition: Number.parseInt(version) >= 20 ? 'plus' : 'ce',
    version: version + (p ? `-p${p}` : ''),
  };
}

/** “IPFire 2.29 (x86_64) - Core Update 207”; the number of the core update may come by itself. */
function ipFire(text: string, core: string): Pick<FirewallFacts, 'edition' | 'version'> | null {
  const line = /\b(\d\.\d{1,3})\b/.exec(text)?.[1];
  const update = /^\d{1,4}$/.exec(core)?.[0] ?? /core[- ]?(?:update[- ]?)?(\d{1,4})\b/i.exec(text)?.[1]; // prettier-ignore
  return line && update ? { edition: 'only', version: `${line}-core${update}` } : null;
}

/** The year and the month say which edition it is: .1 and .7 for all, .4 and .10 for business. */
export function opnEdition(version: string): 'community' | 'business' | null {
  const month = /^\d{2}\.(\d{1,2})(?=$|[._p]\d)/.exec(version)?.[1];
  return month === '1' || month === '7'
    ? 'community'
    : month === '4' || month === '10'
      ? 'business'
      : null;
}

export function firewallFactsOf(text: string): { host: string; facts: FirewallFacts } | null {
  const lines = text.split(/\r?\n/);
  if (lines[0] !== `strataprox-${FIREWALL_LINE_VERSION}` || !lines.includes('=end')) return null;
  const host = (lines[1] ?? '').startsWith('=') ? '' : (lines[1] ?? '').trim().slice(0, 253);
  const parts = new Map<string, string[]>();
  let part: string[] = [];
  for (const l of lines.slice(1))
    if (/^=[a-z]+$/.test(l)) parts.set(l.slice(1), (part = []));
    else part.push(l);
  const first = (name: string) => (parts.get(name) ?? []).find((l) => l.trim())?.trim() ?? '';
  const release = (name: string) => RELEASE.exec(first(name))?.[0] ?? '';
  const core = /"CORE_PKGVERSION" *: *"([\w.]{1,40})"/.exec((parts.get('opnsense') ?? []).join('\n'))?.[1]; // prettier-ignore
  const own: Pick<FirewallFacts, 'maker' | 'edition' | 'version'> | null = core
    ? { maker: 'opnsense', edition: opnEdition(core) ?? 'development', version: core }
    : parts.has('ipfire')
      ? ((p) => p && { maker: 'ipfire', ...p })(ipFire(first('ipfire'), first('core')))
      : ((p) => p && { maker: 'pfsense', ...p })(pfSense(first('pfsense'), first('patch')));
  if (!own) return null;
  const packages = (parts.get('packages') ?? []).slice(0, MAX_PACKAGES).flatMap((l) => {
    const m = /^([\w.+-]{1,100}) ([\w.+,*~-]{1,80})$/.exec(l.trim());
    return m ? [{ name: m[1]!, version: m[2]! }] : [];
  });
  return {
    host,
    facts: {
      ...own,
      ...{ running: release('running'), kernel: release('kernel'), base: release('base') },
      packages: packages.length > 0 ? packages : null,
    },
  };
}

export const FIREWALL_SYSTEMS = ['OPNsense', 'pfSense', 'IPFire'];

/** What somebody typed from the page of the firewall; null = it does not look like a version of it. */
export function firewallByHand(system: string, typed: string): FirewallFacts | null {
  const text = typed.trim().replace(/^(?:OPNsense|pfSense(?:[ -]?(?:Plus|CE|\+))?)[ -]*/i, '');
  const rest = { running: '', kernel: '', base: '', packages: null };
  if (system === 'OPNsense') {
    const version = /^(\d{2}\.\d{1,2}(?:\.\d+)?(?:p\d+)?(?:_\d+)?)(?:-amd64)?$/.exec(text)?.[1];
    const edition = version && opnEdition(version);
    return version && edition ? { maker: 'opnsense', edition, version, ...rest } : null;
  }
  if (system === 'IPFire') {
    const own = ipFire(text.replace(/^IPFire /i, ''), '');
    return own && { maker: 'ipfire', ...own, ...rest };
  }
  if (uniFiOf(system)) {
    const version = /^v?(\d{1,2}\.\d{1,3}\.\d{1,4})$/.exec(text.replace(/^UniFi (?:OS|Network|Protect|Access|Talk) /i, ''))?.[1]; // prettier-ignore
    return version ? { maker: 'unifi', edition: 'only', model: system, version, ...rest } : null;
  }
  if (system !== 'pfSense' || !/^\d+\.\d+(?:\.\d+)?(?:-RELEASE)?(?:-p\d+)?$/i.test(text)) return null; // prettier-ignore
  const own = pfSense(text.replace(/-RELEASE/i, ''), /-p(\d+)$/i.exec(text)?.[1] ?? '');
  return own && own.edition !== 'development' ? { maker: 'pfsense', ...own, ...rest } : null;
}

/** `IPFire 2.29 Core Update 207`, as it calls itself. */
export const ipFireName = (version: string): string =>
  `IPFire ${version.replace('-core', ' Core Update ')}`;

/** `OPNsense 26.7.10p2`, `pfSense Plus 26.07`, `OPNsense Business 26.10.0p1`. */
export const firewallName = ({ maker, edition, model, version }: FirewallFacts): string =>
  maker === 'opnsense'
    ? `OPNsense ${edition === 'business' ? 'Business ' : ''}${version}`
    : maker === 'ipfire'
      ? ipFireName(version)
      : maker === 'unifi'
        ? `${model} ${version}`
        : `pfSense ${edition === 'plus' ? 'Plus ' : edition === 'ce' ? 'CE ' : ''}${version}`;

/** As the service keeps it. */
export const firewallRoot = (host: string, facts: FirewallFacts, at: string) =>
  ({
    strataprox: 'firewall',
    version: 1,
    collectedAt: at,
    system: { hostname: host },
    firewall: facts,
  }) as unknown as Record<string, Json>;
