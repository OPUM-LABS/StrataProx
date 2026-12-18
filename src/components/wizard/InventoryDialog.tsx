import { ArrowRight, Check, FileUp, Info, ServerCog, X } from 'lucide-react';
import { useId, useMemo, useRef, useState } from 'react';
import { readCollectorFile, type CollectorParse } from '../../engine/collector.ts';
import { COLLECTOR_FILENAME, COLLECTOR_SCRIPT } from '../../engine/collectorScript.ts';
import type { InventoryLine } from '../../engine/inventory.ts';
import { allNodes } from '../../engine/networkRenderer.ts';
import { compareServer, identity, matchNode, splitHostname } from '../../engine/serverImport.ts';
import { MAX_NODES } from '../../model/schema.ts';
import { useLocale, useT } from '../../i18n/index.ts';
import type { ServerFacts } from '../../model/serverFacts.ts';
import { useProject } from '../../store/projectStore.ts';
import { Button } from '../ui/Button.tsx';
import { CodeBlock } from '../ui/CodeBlock.tsx';
import { inputClass } from '../ui/Field.tsx';

const LINE_ICON: Record<InventoryLine['kind'], { icon: typeof Check; className: string }> = {
  change: { icon: ArrowRight, className: 'text-accent-600 dark:text-accent-400' },
  same: { icon: Check, className: 'text-emerald-600 dark:text-emerald-400' },
  note: { icon: Info, className: 'text-slate-500 dark:text-slate-400' },
};

/** One loaded collector file (or paste). */
interface Loaded {
  id: number;
  source: string;
  parse: CollectorParse;
  /** Planned server chosen by hand; null = matched by host name or number. */
  node: number | null;
  applied: boolean;
}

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
        className="m-auto w-[min(48rem,calc(100vw-2rem))] rounded-xl border border-slate-200 bg-white p-0 text-slate-900 shadow-2xl backdrop:bg-slate-950/60 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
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
  const [loaded, setLoaded] = useState<Loaded[]>([]);
  const [paste, setPaste] = useState('');
  const [dragging, setDragging] = useState(false);
  const fileId = useId();
  const pasteId = useId();

  const add = (items: { source: string; text: string }[]) =>
    setLoaded((prev) => {
      const next = [...prev];
      for (const { source, text } of items) {
        // A bundle (--hosts, --cluster) holds several servers: one card each.
        for (const { host, parse } of readCollectorFile(text))
          next.push({
            id: nextId++,
            source: host ? `${host} · ${source}` : source,
            parse,
            node: null,
            applied: false,
          });
      }
      return next;
    });

  const addFiles = async (files: FileList | null) => {
    if (!files) return;
    add(await Promise.all([...files].map(async (f) => ({ source: f.name, text: await f.text() }))));
  };

  const update = (id: number, patch: Partial<Loaded>) =>
    setLoaded((prev) => prev.map((l) => (l.id === id ? { ...l, ...patch } : l)));

  /** The planned server a loaded file is: chosen by hand, else matched. */
  const nodeOf = (l: Loaded): number | null =>
    l.parse.ok
      ? l.node !== null && l.node <= nodes.length
        ? l.node
        : matchNode(config, l.parse.value)
      : null;

  const apply = (l: Loaded, node: number) => {
    if (!l.parse.ok) return;
    applyServer(node, l.parse.value);
    update(l.id, { applied: true });
  };

  const pending = loaded.flatMap((l) => {
    const node = nodeOf(l);
    return node !== null && !l.applied ? [{ loaded: l, node }] : [];
  });
  // More servers read than planned: offer to plan them all.
  const hosts = new Set([
    ...loaded.flatMap((l) => (l.parse.ok ? [l.parse.value.host] : [])),
    ...Object.values(servers).map((f) => f.host),
  ]);
  const numbered = [...hosts].map((h) => splitHostname(h)?.number ?? 0);
  const wanted = Math.min(MAX_NODES, Math.max(hosts.size, ...numbered));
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

      <CodeBlock
        title={s.script}
        description={s.scriptHint(COLLECTOR_FILENAME)}
        code={COLLECTOR_SCRIPT}
        filename={COLLECTOR_FILENAME}
        foldable
      />

      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          void addFiles(e.dataTransfer.files);
        }}
        className={`flex flex-col items-center gap-2 rounded-lg border-2 border-dashed px-4 py-5 text-center text-sm ${
          dragging
            ? 'border-accent-500 bg-accent-50 dark:bg-accent-950/30'
            : 'border-slate-300 dark:border-slate-700'
        }`}
      >
        <FileUp className="h-5 w-5 text-slate-500" aria-hidden />
        <p>{s.drop}</p>
        <label
          htmlFor={fileId}
          className="cursor-pointer rounded-md border border-slate-300 bg-white px-3 py-1.5 font-medium hover:bg-slate-100 focus-within:outline-2 focus-within:outline-accent-500 dark:border-slate-700 dark:bg-slate-900 dark:hover:bg-slate-800"
        >
          {s.choose}
          <input
            id={fileId}
            type="file"
            accept=".json,application/json"
            multiple
            className="sr-only"
            onChange={(e) => {
              void addFiles(e.target.files);
              e.target.value = '';
            }}
          />
        </label>
      </div>

      <div className="flex flex-col gap-1.5">
        <label htmlFor={pasteId} className="text-sm font-medium">
          {s.paste}
        </label>
        <textarea
          id={pasteId}
          value={paste}
          onChange={(e) => setPaste(e.target.value)}
          rows={3}
          spellCheck={false}
          placeholder='{"strataprox":"collector", …}'
          className={`${inputClass} font-mono text-xs`}
        />
        <div>
          <Button
            disabled={paste.trim() === ''}
            onClick={() => {
              add([{ source: s.pasted, text: paste }]);
              setPaste('');
            }}
          >
            {s.read}
          </Button>
        </div>
      </div>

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
  loaded: Loaded;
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

      {report && (
        <div className="flex justify-end">
          <Button
            variant="primary"
            disabled={report.changes === 0}
            onClick={() => node !== null && onApply(node)}
          >
            {report.changes > 0 ? s.apply(report.changes) : s.nothingToApply}
          </Button>
        </div>
      )}
    </section>
  );
}
