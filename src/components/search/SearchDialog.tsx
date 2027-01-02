// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import {
  BookOpen,
  Box,
  FileText,
  ListChecks,
  type LucideIcon,
  Search,
  Server,
  SlidersHorizontal,
  SquareTerminal,
  Zap,
} from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { builtConfig } from '../../engine/asBuilt.ts';
import { isBuilt } from '../../engine/changePicture.ts';
import {
  grouped,
  search,
  searchEntries,
  type SearchEntry,
  type SearchGroup,
} from '../../engine/search.ts';
import { useDeploymentPlan } from '../../engine/useDeploymentPlan.ts';
import { useLocale, useT } from '../../i18n/index.ts';
import { goToElement, showField } from '../../lib/focusField.ts';
import { canDeploy, hasService, isAdmin } from '../../lib/service.ts';
import { hasCeph } from '../../model/extraStorage.ts';
import { templatesOf } from '../../engine/deviceChoice.ts';
import { FOR_ALL } from '../../lib/snippetTypes.ts';
import { useAccess } from '../../store/access.ts';
import { useLibraryIndex } from '../../store/projectLibrary.ts';
import { useProject } from '../../store/projectStore.ts';
import { lookUpSnippets, useSnippets } from '../../store/snippets.ts';
import { useServerViews } from '../operation/useServerViews.ts';

export interface SearchAction {
  id: string;
  title: string;
  words: string;
  run: () => void;
}

const ICONS: Record<SearchGroup, LucideIcon> = {
  action: Zap,
  server: Server,
  guest: Box,
  setting: SlidersHorizontal,
  page: FileText,
  step: ListChecks,
  guide: BookOpen,
  snippet: SquareTerminal,
};

/**
 * Search over settings, guests, pages, plan steps and actions (PLAN.md v1.37). Mounted only
 * while open, so the index is built when it is needed. Arrow keys choose, Enter opens.
 */
export function SearchDialog({
  actions,
  onClose,
}: {
  actions: SearchAction[];
  onClose: () => void;
}) {
  const t = useT().common.search;
  const locale = useLocale();
  const design = useProject((s) => s.config);
  const deployed = useProject((s) => s.deployed);
  // Set up, its first steps are no answer any more.
  const config = useMemo(() => builtConfig(design, { deployed }), [design, deployed]);
  const guests = useProject((s) => s.guests);
  const services = useProject((s) => s.services);
  const built = useProject((s) => isBuilt(s.config, s.servers, s.checklistState, s.deployed));
  const plan = useDeploymentPlan();
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const dialog = useRef<HTMLDialogElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const listId = useId();

  useEffect(() => {
    const el = dialog.current!;
    if (!el.open) el.showModal();
  }, []);

  const kept = useSnippets();
  const { activeId } = useLibraryIndex();
  const customer = useAccess().projects[activeId]?.customer;
  useEffect(() => {
    // Without them the rest is found all the same.
    lookUpSnippets().catch(() => undefined);
  }, []);
  /** For everybody, and of the customer of the open project. */
  const snippets = useMemo(
    () =>
      (kept?.snippets ?? [])
        .filter((s) => s.customer === FOR_ALL || s.customer === customer)
        .map((s): SearchEntry => ({
          ...{ id: `snippet-${s.id}`, group: 'snippet', title: s.title, place: s.tags.join(', ') },
          words: `snippet ${s.note ?? ''} ${s.text.slice(0, 300)}`,
          target: { kind: 'page', hash: '#/snippets', selectors: [`[data-snippet="${s.id}"]`] },
        })),
    [kept, customer],
  );
  const views = useServerViews();
  const hosts = useMemo(
    () =>
      views.map((v) => ({
        ...{ node: v.node, host: v.host },
        words: [
          ...[v.label, v.address, v.facts?.hardware.serial, v.facts?.hardware.vendor],
          v.facts?.hardware.product,
        ]
          .filter(Boolean)
          .join(' '),
      })),
    [views],
  );
  /** They are no guests, but somebody looks for them by their name all the same. */
  const servers = useProject((s) => s.servers);
  const isTemplate = useT().guests.check.template;
  const templates = useMemo(
    () =>
      (templatesOf(servers) ?? []).map((x): SearchEntry => ({
        ...{ id: `template-${x.id}`, group: 'guest', title: `${x.id} (${x.name})` },
        ...{ place: isTemplate(x.node), words: 'template vorlage' },
        target: { kind: 'page', hash: '#/guests', selectors: ['[data-section="guests-check"]'] },
      })),
    [servers, isTemplate],
  );
  const entries = useMemo(
    () => [
      ...actions.map((a): SearchEntry => ({
        id: `action-${a.id}`,
        group: 'action',
        title: a.title,
        place: '',
        words: a.words,
        target: { kind: 'run', run: a.run },
      })),
      ...snippets,
      ...templates,
      ...searchEntries(
        config,
        guests,
        plan,
        locale,
        {
          ...{
            service: hasService,
            deploy: canDeploy,
            admin: hasService && isAdmin,
            built,
            ceph: hasCeph(config),
          },
        },
        built ? hosts : [],
        services,
      ),
    ],
    [actions, snippets, templates, config, guests, plan, locale, built, hosts, services],
  );
  const groups = useMemo(() => grouped(search(entries, query)), [entries, query]);
  const shown = groups.flatMap(([, items]) => items);
  const current = shown[Math.min(active, shown.length - 1)];
  const optionId = (e: SearchEntry) => `${listId}-${e.id.replace(/[^\w-]/g, '_')}`;

  useEffect(() => {
    list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [current]);

  const open = ({ target }: SearchEntry) => {
    // Closed first: the browser hands the focus back, then the target takes it.
    dialog.current!.close();
    if (target.kind === 'run') target.run();
    else if (target.kind === 'field') showField(target.step, target.field, target.via);
    else goToElement(target.hash, target.selectors);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.nativeEvent.isComposing || shown.length === 0) return;
    const at = Math.min(active, shown.length - 1);
    if (e.key === 'ArrowDown') setActive((at + 1) % shown.length);
    else if (e.key === 'ArrowUp') setActive((at - 1 + shown.length) % shown.length);
    else if (e.key === 'Enter') open(current!);
    else return;
    e.preventDefault();
  };

  return (
    <dialog
      ref={dialog}
      data-search
      onClose={onClose}
      onClick={(e) => e.target === dialog.current && dialog.current.close()}
      aria-label={t.open}
      className="mx-auto mt-[12vh] mb-auto w-[min(40rem,calc(100vw-2rem))] rounded-md border border-slate-300 bg-white p-0 text-slate-900 backdrop:bg-slate-950/60 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
    >
      <div className="flex max-h-[70vh] flex-col">
        <div className="flex items-center gap-3 border-b border-slate-200 px-4 focus-within:shadow-[inset_0_-2px_0_var(--color-accent-500)] dark:border-slate-800">
          <Search className="h-4 w-4 shrink-0 text-slate-600 dark:text-slate-400" aria-hidden />
          <input
            autoFocus
            type="text"
            role="combobox"
            aria-label={t.open}
            aria-expanded={shown.length > 0}
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={current && optionId(current)}
            autoComplete="off"
            spellCheck={false}
            placeholder={t.placeholder}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActive(0);
            }}
            onKeyDown={onKeyDown}
            className="min-w-0 flex-1 bg-transparent py-3.5 text-base outline-none placeholder:text-slate-500 dark:placeholder:text-slate-400"
          />
          <button
            type="button"
            onClick={() => dialog.current!.close()}
            aria-label={t.close}
            className="rounded-sm border border-slate-300 px-1.5 py-0.5 font-mono text-xs text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-400 dark:hover:bg-slate-800"
          >
            Esc
          </button>
        </div>
        <p role="status" className="sr-only">
          {query.trim() && (shown.length > 0 ? t.results(shown.length) : t.none(query.trim()))}
        </p>
        <div
          ref={list}
          id={listId}
          role="listbox"
          aria-label={t.open}
          className="overflow-y-auto empty:hidden"
        >
          {groups.map(([group, items]) => {
            const Icon = ICONS[group];
            return (
              <div key={group} role="group" aria-labelledby={`${listId}-${group}`}>
                <p
                  id={`${listId}-${group}`}
                  className="px-4 pt-3 pb-1 text-xs font-semibold text-slate-600 dark:text-slate-400"
                >
                  {t.groups[group]}
                </p>
                {items.map((e) => (
                  <div
                    key={e.id}
                    id={optionId(e)}
                    role="option"
                    aria-selected={e === current}
                    onClick={() => open(e)}
                    onPointerMove={() => e !== current && setActive(shown.indexOf(e))}
                    className={`flex cursor-pointer items-start gap-3 border-l-2 px-4 py-2 ${
                      e === current
                        ? 'border-accent-500 bg-slate-100 dark:bg-slate-800'
                        : 'border-transparent'
                    }`}
                  >
                    <Icon
                      className="mt-0.5 h-4 w-4 shrink-0 text-slate-600 dark:text-slate-400"
                      aria-hidden
                    />
                    <span className="min-w-0 flex-1 text-sm">
                      {e.title}
                      {(e.off || e.later) && (
                        <span className="block text-xs text-slate-600 dark:text-slate-400">
                          {e.off ? t.off : t.later}
                        </span>
                      )}
                    </span>
                    {e.place && (
                      <span className="hidden max-w-[45%] shrink-0 pt-0.5 text-right text-xs text-slate-600 sm:block dark:text-slate-400">
                        {e.place}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            );
          })}
        </div>
        {query.trim() && shown.length === 0 && (
          <div className="px-4 py-5 text-sm">
            <p>{t.none(query.trim())}</p>
            <p className="mt-1 text-slate-600 dark:text-slate-400">{t.noneHint}</p>
          </div>
        )}
      </div>
    </dialog>
  );
}
