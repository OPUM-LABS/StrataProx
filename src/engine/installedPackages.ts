import { arr, num, obj, str, type Json } from './collector.ts';

/** The packages the collector read, by machine (the raw read, as they stay out of the projects). Pure. */

export interface InstalledPackage {
  name: string;
  version: string;
  /** What the makers' lists are about. */
  source: string;
  sourceVersion: string;
}
export interface PackageList {
  /** Of a container; missing = the server itself. */
  id?: number;
  /** `debian`, `13`, `trixie`, as in /etc/os-release. */
  os: string;
  version: string;
  codename: string;
  kind: 'dpkg' | 'apk' | null;
  docker: boolean;
  packages: InstalledPackage[];
}

/** Names and versions go into the page and are compared, so only what they may consist of. */
const LINE = /^([A-Za-z0-9@_][\w.+@-]*) ([\w.+:~-]+) ([A-Za-z0-9@_][\w.+@-]*) ([\w.+:~-]+)$/;

/** null = the collector was too old for it, or could not read them. */
export function packageLists(root: Record<string, Json>): PackageList[] | null {
  if (!Array.isArray(root.packages)) return null;
  return arr(root.packages)
    .map(obj)
    .map((m) => {
      const kind = str(m.kind);
      return {
        ...(num(m.id) ? { id: num(m.id)! } : {}),
        os: str(m.ID).toLowerCase().slice(0, 64),
        version: str(m.VERSION_ID).slice(0, 64),
        codename: str(m.VERSION_CODENAME).toLowerCase().slice(0, 64),
        kind: kind === 'dpkg' || kind === 'apk' ? kind : null,
        docker: m.docker === true,
        packages: str(m.list)
          .split('\n')
          .flatMap((l) => {
            const p = LINE.exec(l);
            return p ? [{ name: p[1]!, version: p[2]!, source: p[3]!, sourceVersion: p[4]! }] : [];
          })
          .slice(0, 20_000),
      };
    });
}
