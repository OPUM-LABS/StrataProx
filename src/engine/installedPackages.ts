import { arr, num, obj, str, type Json } from './collector.ts';

/** The packages the collector read, by machine (the raw read, as they stay out of the projects). Pure. */

export interface InstalledPackage {
  name: string;
  version: string;
  /** What the makers' lists are about. */
  source: string;
  sourceVersion: string;
  /** `nodejs:18` of AlmaLinux and Rocky Linux. */
  module?: string;
  /** Who built it; only rpm tells. */
  vendor?: string;
}
export interface PackageList {
  /** Of a container; missing = the server itself. */
  id?: number;
  /** `debian`, `13`, `trixie`, as in /etc/os-release. */
  os: string;
  version: string;
  codename: string;
  kind: 'dpkg' | 'apk' | 'rpm' | null;
  docker: boolean;
  /** A VM; it has a kernel of its own: /proc/version and `uname -r`. */
  vm?: true;
  kernel?: string;
  uname?: string;
  /** Why a VM told nothing. */
  failed?: 'agent' | 'refused' | 'files';
  packages: InstalledPackage[];
}

/** Names and versions go into the page and are compared, so only what they may consist of. */
const LINE =
  /^([A-Za-z0-9@_][\w.+@-]*) ([\w.+:~^-]+) ([A-Za-z0-9@_][\w.+@-]*) ([\w.+:~^-]+)(?: ([\w.+:~-]+) ([\w.,()+-]{1,64}))?$/;

/** null = the collector was too old for it, or could not read them. */
export function packageLists(root: Record<string, Json>): PackageList[] | null {
  if (!Array.isArray(root.packages)) return null;
  // A database of rpm needs another program, so it comes apart.
  const rpm = new Map(
    arr(root.rpm)
      .map(obj)
      .map((m) => [num(m.id), str(m.list)]),
  );
  return arr(root.packages)
    .map(obj)
    .map((m) => {
      const other = m.kind ? undefined : rpm.get(num(m.id));
      const kind = other === undefined ? str(m.kind) : 'rpm';
      return {
        ...(num(m.id) ? { id: num(m.id)! } : {}),
        os: str(m.ID).toLowerCase().slice(0, 64),
        version: str(m.VERSION_ID).slice(0, 64),
        codename: str(m.VERSION_CODENAME).toLowerCase().slice(0, 64),
        kind: kind === 'dpkg' || kind === 'apk' || kind === 'rpm' ? kind : null,
        docker: m.docker === true,
        ...(m.vm === true
          ? {
              vm: true as const,
              kernel: str(m.kernel).slice(0, 400),
              uname: /^[\w.+~-]{1,100}$/.exec(str(m.uname))?.[0] ?? '',
            }
          : {}),
        ...(m.failed
          ? {
              failed:
                m.failed === 'agent' || m.failed === 'refused' ? m.failed : ('files' as const),
            }
          : {}),
        packages: (other ?? str(m.list))
          .split('\n')
          .flatMap((l) => {
            const p = LINE.exec(l);
            return p
              ? [
                  {
                    ...{ name: p[1]!, version: p[2]!, source: p[3]!, sourceVersion: p[4]! },
                    ...(p[5] && p[5] !== '-' ? { module: p[5] } : {}),
                    ...(p[6] ? { vendor: p[6] } : {}),
                  },
                ]
              : [];
          })
          .slice(0, 20_000),
      };
    });
}
