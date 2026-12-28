import { SlidersHorizontal, Undo2 } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { allNodes } from '../../engine/networkRenderer.ts';
import { useT } from '../../i18n/index.ts';
import {
  disksOn,
  isLocal,
  planStorages,
  storageDetails,
  storageNodes,
  type PlanStorage,
} from '../../model/extraStorage.ts';
import { withDisksOn } from '../../model/storageEdit.ts';
import { useProject } from '../../store/projectStore.ts';
import { Button } from '../ui/Button.tsx';
import { FormSection } from '../ui/FormSection.tsx';
import { SetCells } from './DiskCells.tsx';
import { EXAMPLE, selectClass } from './diskSets.ts';
import { InventoryButton } from './InventoryDialog.tsx';
import { isInUse } from '../../lib/inUse.ts';
import { RealServer } from './RealServer.tsx';
import { useReal } from './useReal.ts';
import { ServerDisks } from './ServerDisks.tsx';
import { SharedDevice } from './SharedDevice.tsx';
import { storageTone } from './storageTone.ts';

interface InServer {
  p: PlanStorage;
  /** Its place in the list of storages, which gives the colour. */
  at: number;
}

type Node = ReturnType<typeof allNodes>[number];

/** What the storages above put into each server, and where one has other disks. */
export function DisksSection() {
  const config = useProject((s) => s.config);
  const t = useT();
  /** The server whose own disks are being entered. */
  const [open, setOpen] = useState<number | null>(null);
  const d = t.storage.disks;
  /** In a running cluster, each server as it is. */
  const { uses, toneOf } = useReal();
  const inUse = useProject((s) => isInUse(s) && !s.change);
  const shared: InServer[] = planStorages(config).flatMap((p, at) =>
    p.kind === 'shared-file' || p.kind === 'shared-block' ? [{ p, at }] : [],
  );
  const inServers: InServer[] = planStorages(config).flatMap((p, at) =>
    p.kind === 'ceph' || p.kind === 'zfs-replication' || isLocal(p)
      ? storageDetails(config, p).place === 'own'
        ? [{ p, at }]
        : []
      : [],
  );
  /** Servers with the same disks are drawn once; one that is being changed stands alone. */
  const groups = new Map<string, Node[]>();
  for (const n of allNodes(config)) {
    if (uses.has(n.index)) continue;
    const key =
      n.index === open
        ? 'open'
        : JSON.stringify(
            inServers.map(({ p }) =>
              storageNodes(config, p).includes(n.index) ? disksOn(config, p, n.index) : 'none',
            ),
          );
    groups.set(key, [...(groups.get(key) ?? []), n]);
  }
  return (
    <FormSection id="disks" title={t.wizard.guide.titles.disks}>
      <div data-field="storage.ceph.nodes" className="flex flex-col gap-2">
        {shared.length > 0 && <h3 className="text-sm font-semibold">{d.inServers}</h3>}
        {allNodes(config).map(
          (n) =>
            uses.has(n.index) && (
              <RealServer
                key={n.index}
                node={n.index}
                host={n.hostname}
                uses={uses.get(n.index)!}
                toneOf={toneOf}
              />
            ),
        )}
        {inUse && uses.size === 0 && <p className="text-[13px]">{t.storage.real.readAgain}</p>}
        {[...groups.values()].map((nodes) => (
          <Alike
            key={nodes[0]!.index}
            nodes={nodes}
            inServers={inServers}
            open={nodes[0]!.index === open}
            onOpen={allNodes(config).length > 1 ? setOpen : null}
          />
        ))}
      </div>
      <div>
        <InventoryButton />
      </div>
      {shared.length > 0 && (
        <div className="flex flex-col gap-2">
          <h3 className="text-sm font-semibold">{d.beside}</h3>
          <ul className="flex flex-col gap-2">
            {shared.map(({ p, at }) => (
              <SharedDevice key={p.id} p={p} at={at} />
            ))}
          </ul>
        </div>
      )}
    </FormSection>
  );
}

/** Servers with the same disks, and the way to give one of them others. */
function Alike({
  nodes,
  inServers,
  open,
  onOpen,
}: {
  nodes: readonly Node[];
  inServers: readonly InServer[];
  open: boolean;
  /** null = it is the only one of the design. */
  onOpen: ((node: number | null) => void) | null;
}) {
  const config = useProject((s) => s.config);
  const change = useProject((s) => s.changeStorages);
  const d = useT().storage.disks;
  const [first] = nodes;
  const { index: node, hostname } = first!;
  const here = inServers.filter(({ p }) => storageNodes(config, p).includes(node));
  const differs = (p: PlanStorage) =>
    storageDetails(config, p).diskNodes[String(node)] !== undefined;
  return (
    <div className="rounded-sm border border-slate-300 bg-white dark:border-slate-700 dark:bg-slate-900">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2 text-sm">
        <span className="min-w-0">
          {nodes.length > 1 && <span className="font-semibold">{d.same(nodes.length)} </span>}
          <span
            translate="no"
            className={`font-mono wrap-anywhere ${nodes.length > 1 ? '' : 'font-semibold'}`}
          >
            {nodes.map((n) => n.hostname).join(', ')}
          </span>
        </span>
        {here.some(({ p }) => differs(p)) && (
          <span className="rounded-sm bg-slate-200 px-1.5 py-0.5 text-xs dark:bg-slate-800">
            {d.differs}
          </span>
        )}
        {onOpen &&
          here.length > 0 &&
          (nodes.length > 1 ? (
            <select
              aria-label={d.otherIn}
              value=""
              onChange={(e) => onOpen(Number(e.target.value))}
              className={`${selectClass} ml-auto`}
            >
              <option value="">{d.otherIn}</option>
              {nodes.map((n) => (
                <option key={n.index} value={n.index}>
                  {n.hostname}
                </option>
              ))}
            </select>
          ) : (
            <Button
              className="ml-auto px-2! py-1!"
              icon={<SlidersHorizontal className="h-3.5 w-3.5" aria-hidden />}
              aria-expanded={open}
              aria-label={d.otherOn(hostname)}
              onClick={() => onOpen(open ? null : node)}
            >
              {open ? d.close : d.other}
            </Button>
          ))}
      </div>
      <div className="px-3 pb-3">
        <ServerDisks node={node} />
      </div>
      {open && (
        <ul className="divide-y divide-slate-200 border-t border-slate-200 dark:divide-slate-800 dark:border-slate-800">
          {here.map(({ p, at }) => (
            <Row key={p.id} tone={storageTone(at)} name={p.id}>
              <SetCells
                p={p}
                set={disksOn(config, p, node) ?? EXAMPLE}
                where={hostname}
                onChange={(next) => change((c) => withDisksOn(c, p, node, next))}
              />
              {differs(p) && (
                <Button
                  variant="ghost"
                  className="px-2! py-1!"
                  icon={<Undo2 className="h-3.5 w-3.5" aria-hidden />}
                  onClick={() => change((c) => withDisksOn(c, p, node, null))}
                >
                  {d.asOthers}
                </Button>
              )}
            </Row>
          ))}
        </ul>
      )}
    </div>
  );
}

function Row({ tone, name, children }: { tone: string; name: string; children: ReactNode }) {
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-2.5 px-3 py-2.5">
      <span className="flex w-24 min-w-0 items-center gap-2 text-sm font-medium">
        <span aria-hidden className={`h-4 w-4 shrink-0 rounded-xs border-2 ${tone}`} />
        <span className={`min-w-0 wrap-anywhere font-mono`}>{name}</span>
      </span>
      {children}
    </li>
  );
}
