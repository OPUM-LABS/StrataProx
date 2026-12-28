import { unusedDisks, type RealUse } from '../../engine/realStorage.ts';
import { useT } from '../../i18n/index.ts';
import { useProject } from '../../store/projectStore.ts';
import { RealRow } from './RealRow.tsx';
import { useDisksText } from './useDisksText.ts';

/** What is really in one server: the system, each storage, the pools, and disks nobody uses. */
export function RealServer({
  node,
  host,
  uses,
  toneOf,
}: {
  node: number;
  host: string;
  uses: readonly RealUse[];
  toneOf: (u: RealUse) => string;
}) {
  const servers = useProject((s) => s.servers);
  const t = useT();
  const r = t.storage.real;
  const text = useDisksText();
  const free = unusedDisks(servers, node);
  return (
    <section
      aria-label={host}
      className="@container rounded-sm border border-slate-300 bg-white px-4 py-2 dark:border-slate-700 dark:bg-slate-900"
    >
      <h4 translate="no" className="font-mono text-sm font-semibold">
        {host}
      </h4>
      <ul className="divide-y divide-slate-200 dark:divide-slate-800">
        {uses.map((u) => (
          <RealRow
            key={`${u.kind} ${u.name}`}
            use={u}
            tone={toneOf(u)}
            name={
              u.kind === 'system' ? (
                t.storage.disks.system
              ) : (
                <span translate="no" className="font-mono">
                  {u.kind === 'ceph'
                    ? 'Ceph'
                    : u.storages.join(', ') || (u.kind === 'folder' && u.path) || u.name}
                </span>
              )
            }
          >
            {u.guests.length > 0 && (
              <span className="text-[13px] text-slate-600 dark:text-slate-400">
                {` · ${r.containers(u.guests.length)}`}
              </span>
            )}
          </RealRow>
        ))}
      </ul>
      {free.length > 0 && (
        <p className="pb-1 text-[13px] text-slate-600 dark:text-slate-400">
          {r.unused(text(free))}
        </p>
      )}
    </section>
  );
}
