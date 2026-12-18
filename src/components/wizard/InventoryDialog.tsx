import { ArrowRight, Check, Info, ServerCog } from 'lucide-react';
import { useId, useMemo, useRef, useState } from 'react';
import {
  compareInventory,
  INVENTORY_COMMAND,
  parseInventory,
  type InventoryLine,
} from '../../engine/inventory.ts';
import { allNodes } from '../../engine/networkRenderer.ts';
import { useLocale, useT } from '../../i18n/index.ts';
import { useProject } from '../../store/projectStore.ts';
import { Button } from '../ui/Button.tsx';
import { CodeBlock } from '../ui/CodeBlock.tsx';
import { inputClass } from '../ui/Field.tsx';

const LINE_ICON: Record<InventoryLine['kind'], { icon: typeof Check; className: string }> = {
  change: { icon: ArrowRight, className: 'text-accent-600 dark:text-accent-400' },
  same: { icon: Check, className: 'text-emerald-600 dark:text-emerald-400' },
  note: { icon: Info, className: 'text-slate-500 dark:text-slate-400' },
};

/** "Read from server" button with the inventory dialog (PLAN.md v1.3 item 3). */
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
        className="m-auto w-[min(44rem,calc(100vw-2rem))] rounded-xl border border-slate-200 bg-white p-0 text-slate-900 shadow-2xl backdrop:bg-slate-950/60 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
      >
        {open && <InventoryForm onClose={() => ref.current?.close()} />}
      </dialog>
    </>
  );
}

function InventoryForm({ onClose }: { onClose: () => void }) {
  const t = useT();
  const s = t.wizard.inventory;
  const locale = useLocale();
  const config = useProject((st) => st.config);
  const apply = useProject((st) => st.applyInventory);
  const nodes = useMemo(() => allNodes(config), [config]);
  const [selected, setSelected] = useState(1);
  const node = Math.min(selected, nodes.length);
  const [text, setText] = useState('');
  const [applied, setApplied] = useState<string | null>(null);
  const pasteId = useId();

  const parsed = useMemo(() => parseInventory(text), [text]);
  const report = useMemo(
    () => (parsed.ok ? compareInventory(config, node, parsed.value, locale) : null),
    [parsed, config, node, locale],
  );

  const onPaste = (value: string) => {
    setText(value);
    setApplied(null);
    const p = parseInventory(value);
    if (p.ok) {
      const host = nodes.find((n) => n.hostname === p.value.host || n.fqdn === p.value.host);
      if (host) setSelected(host.index);
    }
  };

  const pill = (active: boolean) =>
    `rounded-md px-2.5 py-1 font-mono text-xs ${
      active
        ? 'bg-white font-semibold shadow-sm dark:bg-slate-800'
        : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
    }`;

  return (
    <div className="flex max-h-[calc(100vh-4rem)] flex-col gap-4 overflow-y-auto p-5">
      <header>
        <h2 id="inventory-title" className="text-base font-semibold">
          {s.title}
        </h2>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">{s.intro}</p>
      </header>

      {nodes.length > 1 && (
        <div
          role="group"
          aria-label={s.server}
          className="flex flex-wrap gap-1 self-start rounded-lg bg-slate-100 p-1 dark:bg-slate-950"
        >
          {nodes.map((n) => (
            <button
              key={n.index}
              type="button"
              aria-pressed={n.index === node}
              className={pill(n.index === node)}
              onClick={() => setSelected(n.index)}
            >
              {n.hostname}
            </button>
          ))}
        </div>
      )}

      <CodeBlock title={s.command} description={s.commandHint} code={INVENTORY_COMMAND} />

      <div className="flex flex-col gap-1.5">
        <label htmlFor={pasteId} className="text-sm font-medium">
          {s.paste(nodes[node - 1]?.hostname ?? '')}
        </label>
        <textarea
          id={pasteId}
          value={text}
          onChange={(e) => onPaste(e.target.value)}
          rows={6}
          spellCheck={false}
          placeholder={s.placeholder}
          className={`${inputClass} font-mono text-xs`}
        />
      </div>

      <div aria-live="polite" className="flex flex-col gap-2">
        {applied && (
          <p className="rounded-md bg-emerald-50 px-3 py-2 text-sm text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300">
            {s.applied(applied)}
          </p>
        )}
        {!parsed.ok && parsed.error !== 'empty' && (
          <p className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950/50 dark:text-red-300">
            {s.errors[parsed.error]}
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
      </div>

      <footer className="flex flex-wrap justify-end gap-2">
        <Button variant="ghost" onClick={onClose}>
          {s.close}
        </Button>
        <Button
          variant="primary"
          disabled={!parsed.ok || !report || report.changes === 0}
          onClick={() => {
            if (!parsed.ok) return;
            apply(node, parsed.value);
            setApplied(nodes[node - 1]?.hostname ?? '');
            setText('');
          }}
        >
          {report && report.changes > 0 ? s.apply(report.changes) : s.nothingToApply}
        </Button>
      </footer>
    </div>
  );
}
