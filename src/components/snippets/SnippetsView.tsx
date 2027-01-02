// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { Plus } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { allNodes } from '../../engine/networkRenderer.ts';
import { needsServer, planValues } from '../../engine/snippets.ts';
import { useNetworkPlan } from '../../engine/useNetworkPlan.ts';
import { useT } from '../../i18n/index.ts';
import { customerName } from '../../lib/rightsText.ts';
import { localDay } from '../../lib/routines.ts';
import { hasService } from '../../lib/service.ts';
import { ServiceFailure } from '../../lib/serviceApi.ts';
import { FOR_ALL, type ListedSnippet, type SnippetDraft } from '../../lib/snippetTypes.ts';
import { useAccess } from '../../store/access.ts';
import { useShown } from '../../store/asItRuns.ts';
import { useLibraryIndex } from '../../store/projectLibrary.ts';
import { useProject } from '../../store/projectStore.ts';
import { lookUpSnippets, removeSnippet, saveSnippet, useSnippets } from '../../store/snippets.ts';
import { Banner } from '../ui/Banner.tsx';
import { Box } from '../ui/Box.tsx';
import { Button } from '../ui/Button.tsx';
import { Field, inputClass } from '../ui/Field.tsx';
import { SnippetCard } from './SnippetCard.tsx';
import { SnippetForm } from './SnippetForm.tsx';

/** From so many on they can be searched. */
const MANY = 5;
const EXAMPLE = `ssh root@{server-ip} "journalctl -p err --since today --no-pager | tail -n 50"`;

/** Commands somebody keeps, for the customer of the open project and for all of them. */
export function SnippetsView() {
  const T = useT();
  const t = T.snippets;
  const errors = T.service.failures;
  const name = useProject((s) => s.config.meta.name);
  const { config } = useShown();
  const plan = useNetworkPlan();
  const { activeId } = useLibraryIndex();
  const access = useAccess();
  const list = useSnippets();
  const customer = access.projects[activeId]?.customer ?? '';
  const theirs = access.customers.find((c) => c.id === customer);
  const theirName = theirs ? customerName(theirs, T) : '';
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [tag, setTag] = useState('');
  /** A server by its number; 0 = every one. */
  const [server, setServer] = useState(1);
  const [writing, setWriting] = useState<SnippetDraft | null>(null);
  const why = (e: unknown) => errors[e instanceof ServiceFailure ? e.code : 'offline'];
  useEffect(() => {
    let gone = false;
    lookUpSnippets().catch(
      (e: unknown) => !gone && setError(errors[e instanceof ServiceFailure ? e.code : 'offline']),
    );
    return () => {
      gone = true;
    };
  }, [errors]);
  const nodes = useMemo(() => allNodes(config), [config]);
  const values = useMemo(() => {
    const chosen = server === 0 ? nodes : nodes.filter((n) => n.index === server);
    return (chosen.length > 0 ? chosen : nodes.slice(0, 1)).map((n) =>
      planValues(config, plan, n.index, localDay()),
    );
  }, [config, plan, nodes, server]);
  /** Only what belongs to this project, and what is for everybody. */
  const here = (list?.snippets ?? []).filter((s) => [FOR_ALL, customer].includes(s.customer));
  const tags = [...new Set(here.flatMap((s) => s.tags))].sort((a, b) => a.localeCompare(b));
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const shown = here.filter((s) => {
    const text = [s.title, s.text, s.note ?? '', ...s.tags].join(' ').toLowerCase();
    return (!tag || s.tags.includes(tag)) && words.every((w) => text.includes(w));
  });
  // The one somebody writes on stays, whatever is looked for, and if a colleague deleted it meanwhile.
  const rows: { id: string; snippet?: ListedSnippet }[] = here
    .filter((s) => shown.includes(s) || s.id === writing?.id)
    .map((s) => ({ id: s.id, snippet: s }));
  if (writing?.id && !rows.some((r) => r.id === writing.id)) rows.push({ id: writing.id });
  const whose = [
    ...(list?.forAll === 'edit' ? [{ id: FOR_ALL, name: t.form.allCustomers }] : []),
    ...(theirs?.right === 'edit' ? [{ id: customer, name: theirName }] : []),
  ];
  const begin = (more: Partial<SnippetDraft> = {}) =>
    setWriting({ ...{ customer: whose[0]!.id, title: '', text: '', note: '', tags: [] }, ...more });
  const edit = ({ id, at, note, ...s }: ListedSnippet) =>
    setWriting({
      ...{ id, base: at, note: note ?? '', customer: s.customer },
      ...{ title: s.title, text: s.text, tags: s.tags },
    });
  const form = writing && (
    <SnippetForm
      key={writing.id ?? 'new'}
      draft={writing}
      whose={whose}
      values={values[0]!}
      onClose={() => setWriting(null)}
      onSave={(draft) =>
        saveSnippet(draft).then(
          () => {
            setWriting(null);
            return null;
          },
          (e: unknown) => why(e),
        )
      }
    />
  );
  return (
    <div className="flex flex-col gap-6">
      <header>
        <p className="font-mono text-xs text-accent-700 dark:text-accent-400">{name}</p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight">{t.title}</h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          {t.intro} {t.runs}
        </p>
      </header>
      {!hasService && <p className="text-sm">{t.onlyService}</p>}
      {error && <Banner tone="error" title={error} onDismiss={() => setError(null)} />}
      {list && (
        <>
          {whose.length > 0 && !writing && (
            <div className="flex flex-wrap gap-2">
              <Button
                variant="primary"
                icon={<Plus className="h-4 w-4" aria-hidden />}
                onClick={() => begin()}
              >
                {t.add}
              </Button>
              {here.length === 0 && (
                <Button
                  onClick={() =>
                    begin({ title: t.exampleTitle, text: EXAMPLE, note: t.exampleNote })
                  }
                >
                  {t.example}
                </Button>
              )}
            </div>
          )}
          {writing && !writing.id && <Box title={t.form.new}>{form}</Box>}
          {here.length === 0 && !writing && <p className="text-sm">{t.none}</p>}
          {here.length > 0 && (
            <div className="flex flex-wrap items-end gap-x-6 gap-y-3">
              {nodes.length > 1 && here.some((s) => needsServer(s.text)) && (
                <Field label={t.fillFor}>
                  {(id) => (
                    <select
                      id={id}
                      value={server}
                      onChange={(e) => setServer(Number(e.target.value))}
                      className={`${inputClass} w-auto!`}
                    >
                      {nodes.map((n) => (
                        <option key={n.index} value={n.index}>
                          {n.hostname}
                        </option>
                      ))}
                      <option value={0}>{t.eachServer}</option>
                    </select>
                  )}
                </Field>
              )}
              {here.length >= MANY && (
                <input
                  type="search"
                  aria-label={t.find}
                  placeholder={t.find}
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  className={`${inputClass} max-w-72`}
                />
              )}
              {tags.length > 0 && (
                <div className="flex flex-wrap gap-1.5" role="group" aria-label={t.onlyTag}>
                  {['', ...tags].map((x) => (
                    <button
                      key={x}
                      type="button"
                      aria-pressed={tag === x}
                      onClick={() => setTag(x)}
                      className={`cursor-pointer rounded-sm border px-2 py-1 text-[13px] focus-visible:outline-2 focus-visible:outline-accent-500 ${tag === x ? 'border-accent-500 bg-accent-500/10 font-semibold' : 'border-slate-300 hover:bg-slate-100 dark:border-slate-600 dark:hover:bg-slate-800'}`}
                    >
                      {x || t.every}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
          {here.length > 0 && rows.length === 0 && <p className="text-sm">{t.noneFor}</p>}
          <ul className="flex flex-col gap-4">
            {rows.map(({ id, snippet: s }) =>
              !s || writing?.id === id ? (
                <li key={id}>
                  <Box title={s?.title ?? writing?.title}>{form}</Box>
                </li>
              ) : (
                <SnippetCard
                  key={id}
                  snippet={s}
                  servers={values}
                  about={
                    access.customers.length < 2
                      ? ''
                      : s.customer === FOR_ALL
                        ? t.forAll
                        : t.only(theirName)
                  }
                  onTag={setTag}
                  onEdit={() => edit(s)}
                  onRemove={() => {
                    if (!window.confirm(t.removeConfirm(s.title))) return;
                    setError(null);
                    removeSnippet(s.id).catch((e: unknown) => setError(why(e)));
                  }}
                />
              ),
            )}
          </ul>
        </>
      )}
    </div>
  );
}
