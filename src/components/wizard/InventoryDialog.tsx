import { ArrowRight, Check, Info, ServerCog, X } from 'lucide-react';
import { useId, useMemo, useRef, useState } from 'react';
import { readCollectorFile } from '../../engine/collector.ts';
import type { InventoryLine } from '../../engine/inventory.ts';
import { isNewer, type LoadedRead, withRead } from '../../engine/loadedReads.ts';
import { allNodes } from '../../engine/networkRenderer.ts';
import { compareServer, identity, matchNode, serversNamed } from '../../engine/serverImport.ts';
import { MAX_NODES } from '../../model/schema.ts';
import { useDateLocale, useLocale, useT } from '../../i18n/index.ts';
import type { ServerFacts } from '../../model/serverFacts.ts';
import { projectStore, useProject } from '../../store/projectStore.ts';
import { Button } from '../ui/Button.tsx';
import { ReadPanel } from '../service/ReadPanel.tsx';

const LINE_ICON: Record<InventoryLine['kind'], { icon: typeof Check; className: string }> = {
  change: { icon: ArrowRight, className: 'text-accent-600 dark:text-accent-400' },
  same: { icon: Check, className: 'text-emerald-600 dark:text-emerald-400' },
  note: { icon: Info, className: 'text-slate-500 dark:text-slate-400' },
};

/** "Read from servers" button with the collector dialog (PLAN.md v1.4 item 1). */
export function InventoryButton() {
  const t = useT();
  const ref = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        icon={<ServerCog className="h-4 w-4" />}
        onClick={() => {
          setOpen(true);
          ref.current?.showModal();
        }}
      >
        {t.wizard.inventory.open}
      </Button>
      <dialog
        ref={ref}
        onClose={() => setOpen(false)}
        aria-labelledby="inventory-title"
        className="m-auto w-[min(48rem,calc(100vw-2rem))] rounded-xl border border-slate-200 bg-white p-0 text-slate-900 backdrop:bg-slate-950/60 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
      >
        {open && (
          <div className="flex max-h-[calc(100vh-4rem)] flex-col gap-4 overflow-y-auto p-5">
            <header>
              <h2 id="inventory-title" className="text-base font-semibold">
                {t.wizard.inventory.title}
              </h2>
              <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                {t.wizard.inventory.intro}
              </p>
            </header>
            <CollectorPanel />
            <footer className="flex justify-end">
              <Button variant="ghost" onClick={() => ref.current?.close()}>
                {t.wizard.inventory.close}
              </Button>
            </footer>
          </div>
        )}
      </dialog>
    </>
  );
}

let nextId = 1;

/** This very read is the one in the project. */
const isKept = (kept: ServerFacts | undefined, facts: ServerFacts) =>
  kept !== undefined && kept.host === facts.host && kept.collectedAt === facts.collectedAt;

/** When a server was read, on a line of its own; nothing when the file does not tell. */
function ReadAt({ facts }: { facts: ServerFacts }) {
  const t = useT().wizard.inventory;
  const dates = useDateLocale();
  if (!Date.parse(facts.collectedAt)) return null;
  return (
    <time dateTime={facts.collectedAt} className="block text-xs font-medium">
      {t.readAt(
        new Date(facts.collectedAt).toLocaleString(dates, {
          dateStyle: 'medium',
          timeStyle: 'short',
        }),
      )}
    </time>
  );
}

/** Script, file drop, paste and the loaded servers: used in the dialog and the Servers step. */
export function CollectorPanel() {
  const t = useT();
  const s = t.wizard.inventory;
  const locale = useLocale();
  const config = useProject((st) => st.config);
  const servers = useProject((st) => st.servers);
  const applyServer = useProject((st) => st.applyServer);
  const forgetServer = useProject((st) => st.forgetServer);
  const updateCluster = useProject((st) => st.updateCluster);
  const nodes = useMemo(() => allNodes(config), [config]);
  const [loaded, setLoaded] = useState<LoadedRead[]>([]);

  const add = (items: { source: string; text: string }[]) => {
    // A bundle (--hosts, --cluster) holds several servers: one card each.
    const reads = items.flatMap(({ source, text }) =>
      readCollectorFile(text).map(({ host, parse }): LoadedRead => ({
        id: nextId++,
        source: host ? `${host} · ${source}` : source,
        host: parse.ok ? parse.value.host : host,
        parse,
        node: null,
        applied: false,
      })),
    );
    setLoaded((prev) => reads.reduce(withRead, prev));
    // Where the plan says the same, there is nothing to decide: the project gets the newer read.
    for (const { parse } of reads) {
      if (!parse.ok) continue;
      const now = projectStore.getState();
      const node = matchNode(now.config, parse.value);
      const before = node === null ? undefined : now.servers[String(node)];
      if (
        node !== null &&
        !(before && !before.outdated && isNewer(before, parse.value)) &&
        compareServer(now.config, node, parse.value, now.servers, locale).changes === 0
      )
        now.storeServer(node, parse.value);
    }
  };

  const update = (id: number, patch: Partial<LoadedRead>) =>
    setLoaded((prev) => prev.map((l) => (l.id === id ? { ...l, ...patch } : l)));

  /** The planned server a loaded file is: chosen by hand, else matched. */
  const nodeOf = (l: LoadedRead): number | null =>
    l.parse.ok
      ? l.node !== null && l.node <= nodes.length
        ? l.node
        : matchNode(config, l.parse.value)
      : null;

  const apply = (l: LoadedRead, node: number) => {
    if (!l.parse.ok) return;
    applyServer(node, l.parse.value);
    update(l.id, { applied: true });
  };

  const pending = loaded.flatMap((l) => {
    const node = nodeOf(l);
    return node !== null &&
      !l.applied &&
      l.parse.ok &&
      !(
        isKept(servers[String(node)], l.parse.value) &&
        compareServer(config, node, l.parse.value, servers, locale).changes === 0
      )
      ? [{ loaded: l, node }]
      : [];
  });
  // More servers read than planned: offer to plan them all.
  const hosts = new Set([
    ...loaded.flatMap((l) => (l.parse.ok ? [l.parse.value.host] : [])),
    ...Object.values(servers).map((f) => f.host),
  ]);
  const wanted = Math.min(MAX_NODES, serversNamed(config, [...hosts]));
  const stored = Object.entries(servers)
    .map(([k, f]) => ({ node: Number(k), facts: f }))
    .filter((x) => x.node <= nodes.length)
    .sort((a, b) => a.node - b.node);

  return (
    <div className="flex flex-col gap-4">
      {stored.length > 0 && (
        <section aria-label={s.collected} className="flex flex-col gap-1">
          <h3 className="text-sm font-medium">{s.collected}</h3>
          <ul className="flex flex-col gap-1 text-sm">
            {stored.map(({ node, facts }) => (
              <li key={node} className="flex items-start gap-2">
                <Check
                  className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400"
                  aria-hidden
                />
                <span className="min-w-0 flex-1 break-words">
                  <span className="font-mono">{nodes[node - 1]?.hostname}</span>
                  {' · '}
                  {identity(facts, locale)}
                  <ReadAt facts={facts} />
                </span>
                <Button
                  variant="ghost"
                  className="!px-1.5 !py-0.5"
                  aria-label={s.forget(nodes[node - 1]?.hostname ?? '')}
                  icon={<X className="h-3.5 w-3.5" />}
                  onClick={() => forgetServer(node)}
                />
              </li>
            ))}
          </ul>
        </section>
      )}

      <ReadPanel onLoad={add} />

      {wanted > nodes.length && (
        <div className="flex flex-wrap items-center gap-3 rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
          <span className="flex-1">{s.moreServers(wanted, nodes.length)}</span>
          <Button
            onClick={() =>
              updateCluster(
                wanted > 1
                  ? { deployment: 'cluster', nodeCount: wanted }
                  : { deployment: 'standalone', nodeCount: 1 },
              )
            }
          >
            {s.planServers(wanted)}
          </Button>
        </div>
      )}

      <div aria-live="polite" className="flex flex-col gap-3">
        {loaded.map((l) => (
          <LoadedServer
            key={l.id}
            loaded={l}
            nodes={nodes.map((n) => ({ index: n.index, hostname: n.hostname }))}
            node={nodeOf(l)}
            onNode={(node) => update(l.id, { node, applied: false })}
            onApply={(node) => apply(l, node)}
            onRemove={() => setLoaded((prev) => prev.filter((x) => x.id !== l.id))}
          />
        ))}
      </div>

      {pending.length > 1 && (
        <div className="flex justify-end">
          <Button
            variant="primary"
            onClick={() =>
              [...pending].sort((a, b) => a.node - b.node).forEach((p) => apply(p.loaded, p.node))
            }
          >
            {s.applyAll(pending.length)}
          </Button>
        </div>
      )}
    </div>
  );
}

function LoadedServer({
  loaded,
  node,
  nodes,
  onNode,
  onApply,
  onRemove,
}: {
  loaded: LoadedRead;
  node: number | null;
  nodes: { index: number; hostname: string }[];
  onNode: (node: number) => void;
  onApply: (node: number) => void;
  onRemove: () => void;
}) {
  const t = useT();
  const s = t.wizard.inventory;
  const locale = useLocale();
  const config = useProject((st) => st.config);
  const servers = useProject((st) => st.servers);
  const selectId = useId();
  const { parse } = loaded;
  const facts: ServerFacts | null = parse.ok ? parse.value : null;
  const report = useMemo(
    () => (facts && node !== null ? compareServer(config, node, facts, servers, locale) : null),
    [facts, node, config, servers, locale],
  );
  const inProject = node === null ? undefined : servers[String(node)];
  const kept = facts !== null && isKept(inProject, facts);
  const newer = facts && inProject && !inProject.outdated && isNewer(inProject, facts);

  return (
    <section
      aria-label={facts?.host || loaded.source}
      className="flex flex-col gap-2 rounded-lg border border-slate-200 p-3 dark:border-slate-700"
    >
      <header className="flex flex-wrap items-start gap-2">
        <div className="min-w-0 flex-1">
          <h3 className="font-mono text-sm font-semibold">{facts?.host || loaded.source}</h3>
          {facts && (
            <p className="text-xs break-words text-slate-600 dark:text-slate-400">
              {identity(facts, locale)}
              <ReadAt facts={facts} />
            </p>
          )}
        </div>
        {facts && (
          <div className="flex items-center gap-2">
            <label htmlFor={selectId} className="text-xs text-slate-600 dark:text-slate-400">
              {s.loadAs}
            </label>
            <select
              id={selectId}
              value={node ?? ''}
              onChange={(e) => onNode(Number(e.target.value))}
              className="rounded-md border border-slate-300 bg-white px-2 py-1 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
            >
              {node === null && <option value="">{s.choose}</option>}
              {nodes.map((n) => (
                <option key={n.index} value={n.index}>
                  {n.hostname}
                </option>
              ))}
            </select>
          </div>
        )}
        <Button
          variant="ghost"
          className="!px-1.5 !py-0.5"
          aria-label={s.remove(facts?.host || loaded.source)}
          icon={<X className="h-3.5 w-3.5" />}
          onClick={onRemove}
        />
      </header>

      {!parse.ok && (
        <p className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950/50 dark:text-red-300">
          {parse.error === 'unreachable'
            ? s.errors.unreachable(parse.detail ?? '')
            : s.errors[parse.error]}
        </p>
      )}

      {loaded.olderLeftOut && <p className="text-sm">{s.olderLeftOut}</p>}
      {newer && <p className="text-sm">{s.newerThere}</p>}

      {loaded.applied && (
        <p className="rounded-md bg-emerald-50 px-3 py-2 text-sm text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300">
          {s.applied(nodes[(node ?? 1) - 1]?.hostname ?? '')}
        </p>
      )}

      {report && (
        <ul className="flex flex-col gap-1.5 text-sm">
          {report.lines.map((l, i) => {
            const { icon: Icon, className } = LINE_ICON[l.kind];
            return (
              <li key={i} className="flex items-start gap-2">
                <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${className}`} aria-hidden />
                <span className="sr-only">{s.kind[l.kind]}: </span>
                <span className="break-words">{l.text}</span>
              </li>
            );
          })}
        </ul>
      )}

      {report && report.changes === 0 && kept
        ? !loaded.applied && (
            <p className="text-sm text-emerald-800 dark:text-emerald-300">{s.kept}</p>
          )
        : report && (
            <div className="flex justify-end">
              <Button variant="primary" onClick={() => node !== null && onApply(node)}>
                {report.changes > 0 ? s.apply(report.changes) : s.useRead}
              </Button>
            </div>
          )}
    </section>
  );
}
