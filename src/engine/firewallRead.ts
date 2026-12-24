import type { Json } from './collector.ts';

/**
 * OPNsense and pfSense tell their version, that of the FreeBSD below, and the list of packages.
 * Nothing is installed there: the key itself is bound to this one line of commands, like on a NAS.
 * Both write the keys of an account from their own settings, so the line is put in on their page.
 * Pure.
 */

export const FIREWALL_MAKERS = ['opnsense', 'pfsense'] as const;
export type FirewallMaker = (typeof FIREWALL_MAKERS)[number];

export interface FirewallFacts {
  maker: FirewallMaker;
  /** OPNsense comes as community and business edition, pfSense as CE and Plus. */
  edition: 'community' | 'business' | 'ce' | 'plus' | 'development';
  /** `26.7.10p2`, `26.1.11_10`; `2.8.1`, `2.4.4-p3`, `26.07`. */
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
export function firewallKeyLine(publicKey: string): string {
  if (!/^ssh-ed25519 [A-Za-z0-9+/=]+$/.test(publicKey)) throw new Error('Not an ed25519 key');
  return `restrict,command="sh -c '${LINE.replace(/(?<!\\)"/g, '\\"')}'" ${publicKey} strataprox-firewall`;
}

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

export const FIREWALL_SYSTEMS = ['OPNsense', 'pfSense'];

/** What somebody typed from the page of the firewall; null = it does not look like a version of it. */
export function firewallByHand(system: string, typed: string): FirewallFacts | null {
  const text = typed.trim().replace(/^(?:OPNsense|pfSense(?:[ -]?(?:Plus|CE|\+))?)[ -]*/i, '');
  const rest = { running: '', kernel: '', base: '', packages: null };
  if (system === 'OPNsense') {
    const version = /^(\d{2}\.\d{1,2}(?:\.\d+)?(?:p\d+)?(?:_\d+)?)(?:-amd64)?$/.exec(text)?.[1];
    const edition = version && opnEdition(version);
    return version && edition ? { maker: 'opnsense', edition, version, ...rest } : null;
  }
  if (system !== 'pfSense' || !/^\d+\.\d+(?:\.\d+)?(?:-RELEASE)?(?:-p\d+)?$/i.test(text)) return null; // prettier-ignore
  const own = pfSense(text.replace(/-RELEASE/i, ''), /-p(\d+)$/i.exec(text)?.[1] ?? '');
  return own && own.edition !== 'development' ? { maker: 'pfsense', ...own, ...rest } : null;
}

/** `OPNsense 26.7.10p2`, `pfSense Plus 26.07`, `OPNsense Business 26.10.0p1`. */
export const firewallName = ({ maker, edition, version }: FirewallFacts): string =>
  maker === 'opnsense'
    ? `OPNsense ${edition === 'business' ? 'Business ' : ''}${version}`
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
