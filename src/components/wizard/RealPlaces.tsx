import { ArrowDownToLine } from 'lucide-react';
import { withRealDisks, type SharedPlace } from '../../engine/realStorage.ts';
import { useT } from '../../i18n/index.ts';
import type { PlanStorage } from '../../model/extraStorage.ts';
import type { DiskSet } from '../../model/schema.ts';
import { useProject } from '../../store/projectStore.ts';
import { Banner } from '../ui/Banner.tsx';
import { Button } from '../ui/Button.tsx';
import { Explained } from '../ui/Explained.tsx';
import { RealRow } from './RealRow.tsx';
import { useDisksText } from './useDisksText.ts';
import { useReal } from './useReal.ts';

/** So many containers are named; the others are behind the number. */
const NAMED = 5;
const muted = 'text-[13px] text-slate-600 dark:text-slate-400';

/** The servers have other disks than the design says: they can be taken over. */
export function OtherDisks() {
  const { differ } = useReal();
  const servers = useProject((s) => s.servers);
  const change = useProject((s) => s.changeStorages);
  const t = useT();
  const r = t.storage.real;
  const text = useDisksText();
  const say = (s: DiskSet) =>
    text(Array.from({ length: s.disks }, () => ({ sizeTb: s.sizeTb, media: s.media, bus: '' })));
  if (differ.length === 0) return null;
  return (
    <Banner tone="info" title={r.differs}>
      <ul className="list-disc pl-5 text-sm">
        {differ.map((d) => (
          <li key={`${d.id} ${d.node}`}>
            <span className="font-mono">{d.id}</span>{' '}
            {r.difference(d.host, say(d.real), d.design ? say(d.design) : '')}
          </li>
        ))}
      </ul>
      <Button
        className="mt-2"
        variant="primary"
        icon={<ArrowDownToLine className="h-4 w-4" aria-hidden />}
        // It says what is there and changes nothing on the servers.
        onClick={() => change((c) => withRealDisks(c, servers), true)}
      >
        {r.take}
      </Button>
    </Banner>
  );
}

/** A storage on each of its servers, as the last read found it. */
export function OnEachServer({ p }: { p: PlanStorage }) {
  const { uses } = useReal();
  const r = useT().storage.real;
  const mine = [...uses.values()].flat().filter((u) => u.storages.includes(p.id));
  if (mine.length === 0) return null;
  return (
    <section className="@container border-t border-slate-200 px-4 py-2 dark:border-slate-800">
      <h4 className="text-sm font-medium text-slate-700 dark:text-slate-200">{r.asRead}</h4>
      <ul className="divide-y divide-slate-200 dark:divide-slate-800">
        {mine.map((u) => (
          <RealRow
            key={u.node}
            use={u}
            name={
              <span translate="no" className="font-mono">
                {u.host}
              </span>
            }
          />
        ))}
      </ul>
    </section>
  );
}

/** A pair of containers often has one name: it is said once. */
function named(guests: SharedPlace['on'][number]['guests']): [names: string, more: number] {
  const names = [...new Set(guests.map((g) => g.name || String(g.id)))];
  return [names.slice(0, NAMED).join(', '), Math.max(0, names.length - NAMED)];
}

/** Pools and folders of the servers that Proxmox VE knows nothing of: shown, not planned. */
export function BesideProxmox() {
  const { beside } = useReal();
  const r = useT().storage.real;
  if (beside.length === 0) return null;
  return (
    <div className="flex flex-col gap-3">
      <div>
        <h3 className="text-sm font-semibold">{r.beside}</h3>
        <p className={muted}>{r.besideText}</p>
      </div>
      {beside.map((b) => (
        <Place key={`${b.kind} ${b.name}`} place={b} />
      ))}
    </div>
  );
}

function Place({ place }: { place: SharedPlace }) {
  const t = useT();
  const r = t.storage.real;
  const { toneOf } = useReal();
  const used = place.on.some((u) => u.guests.length > 0);
  return (
    <article
      aria-label={place.name}
      data-pool={place.name}
      className="rounded-sm border border-slate-300 bg-white dark:border-slate-700 dark:bg-slate-900"
    >
      <header className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 pt-3">
        <span
          aria-hidden
          className={`h-4 w-4 shrink-0 rounded-xs border-2 ${toneOf(place.on[0]!)}`}
        />
        <h4 translate="no" className="font-mono font-semibold wrap-anywhere">
          {place.name}
        </h4>
        <span className="text-sm">{r.kinds[place.kind]}</span>
        {used && (
          <Explained text={r.noBackupText} className={`cursor-help ${muted}`}>
            {r.noBackup}
          </Explained>
        )}
      </header>
      <ul className="@container divide-y divide-slate-200 px-4 pb-2 dark:divide-slate-800">
        {place.on.map((u) => (
          <RealRow
            key={u.node}
            use={u}
            name={
              <span translate="no" className="font-mono">
                {u.host}
              </span>
            }
          >
            {u.guests.length > 0 && (
              <span className={`block ${muted}`}>{r.usedBy(...named(u.guests))}</span>
            )}
          </RealRow>
        ))}
      </ul>
    </article>
  );
}
