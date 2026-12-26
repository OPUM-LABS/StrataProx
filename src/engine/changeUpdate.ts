/**
 * The commands of a step that is different in the target. The deployment plan creates things; on
 * a running cluster they are there already, and creating them again fails or makes a second one
 * (two backup jobs a day). So a `create` of something the old plan had becomes its change. Pure.
 */

interface Texts {
  /** After the command that lists the backup jobs. */
  jobId: string;
  /** Before removing the storage entry of a backup server. */
  keepKey: string;
  storageStays: string;
  keyBack: string;
  removed: (line: string) => string;
}

/** What a command creates, and how the same thing is changed; null = it creates nothing. */
function created(line: string, t: Texts): { what: string; change: string[] } | null {
  const job = /^pvesh create \/cluster\/backup (--.*)$/.exec(line);
  if (job)
    return {
      what: 'backup-job',
      change: [
        `pvesh get /cluster/backup   ${t.jobId}`,
        `pvesh set /cluster/backup/<JOB-ID> ${job[1]}`,
      ],
    };
  const pbs = /^proxmox-backup-manager ((?:[a-z]+-)?[a-z]+) create (\S+) ?(.*)$/.exec(line);
  if (pbs)
    return {
      what: `pbs ${pbs[1]} ${pbs[2]}`,
      change: [`proxmox-backup-manager ${pbs[1]} update ${pbs[2]} ${pbs[3]}`.trimEnd()],
    };
  const notify =
    /^pvesh create (\/cluster\/notifications\/(?:endpoints\/\w+|matchers)) --name (\S+) ?(.*)$/.exec(
      line,
    );
  if (notify)
    return {
      what: `${notify[1]} ${notify[2]}`,
      change: [`pvesh set ${notify[1]}/${notify[2]} ${notify[3]}`.trimEnd()],
    };
  // The address and datastore of an entry are fixed: it is made anew.
  const entry = /^pvesm add pbs (\S+) /.exec(line);
  if (entry) {
    const id = entry[1]!;
    return {
      what: `pvesm ${id}`,
      change: [
        `cp /etc/pve/priv/storage/${id}.enc /root/${id}.enc   ${t.keepKey}`,
        `pvesm remove ${id}   ${t.storageStays}`,
        line,
        `pvesm set ${id} --encryption-key /root/${id}.enc   ${t.keyBack}`,
      ],
    };
  }
  return null;
}

/** The lines to run now, and those no longer planned as comments. */
export function changedCommands(before: string, after: string, t: Texts): string[] {
  const was = before.split('\n').filter((l) => l.trim());
  const is = after.split('\n').filter((l) => l.trim());
  // The module for Ceph's mails was planned without a mail server, so nobody can have set it up.
  if (
    was.some(
      (l) =>
        l.startsWith('ceph config set mgr mgr/alerts/') &&
        /<SMTP-SERVER>|<[A-Z-]*MAIL[A-Z-]*>/.test(l),
    )
  )
    return is;
  const old = new Set(was.flatMap((l) => created(l, t)?.what ?? []));
  const replaced = new Set<string>();
  const now = is
    .filter((l) => !was.includes(l))
    .flatMap((l) => {
      const c = created(l, t);
      if (!c || !old.has(c.what)) return [l];
      replaced.add(c.what);
      return c.change;
    });
  const gone = was.filter((l) => {
    const c = created(l, t);
    return !is.includes(l) && !(c && replaced.has(c.what));
  });
  return [...now, ...gone.map(t.removed)];
}
