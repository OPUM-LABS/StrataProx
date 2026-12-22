import type { ChangeBlocker } from '../../engine/changePlan.ts';
import { useT } from '../../i18n/index.ts';

/** Why a change cannot work, and the ways out. */
export function Blocker({ blocker }: { blocker: ChangeBlocker }) {
  const b = useT().engine.change.blocked;
  const [text, ways] =
    blocker.kind === 'ceph-copies'
      ? [
          b.cephCopies(blocker.hosts.join(', '), blocker.stays, blocker.size),
          [
            b.addServer,
            // One copy is no way out: a single failure would lose the data.
            ...(blocker.stays >= 2 ? [b.fewerCopies(blocker.stays, blocker.size)] : []),
          ],
        ]
      : [
          b.cephMonitors(blocker.host),
          [b.repairHost(blocker.host), b.restoreMonitor, b.newCluster],
        ];
  return (
    <>
      <p>{text}</p>
      <p className="mt-2 font-medium">{b.wayOut}</p>
      <ul className="mt-1 list-disc pl-5">
        {ways.map((w) => (
          <li key={w}>{w}</li>
        ))}
      </ul>
    </>
  );
}
