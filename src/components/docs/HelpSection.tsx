// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { hasService } from '../../lib/service.ts';
import { Plus, Trash2 } from 'lucide-react';
import type { ReactNode } from 'react';
import { MESSAGES } from '../../i18n/messages.ts';
import { useLocale, useT } from '../../i18n/index.ts';
import {
  HELPERS,
  HELP_PLACES,
  MAX_OTHER_HELP,
  type Help,
  type Helper,
} from '../../model/schema.ts';
import { useProject } from '../../store/projectStore.ts';
import { Button } from '../ui/Button.tsx';
import { Field, inputClass } from '../ui/Field.tsx';
import { FormSection } from '../ui/FormSection.tsx';

const NOBODY: Help = { people: {}, others: [], places: {} };

/** Whom to call and where things are, as it stands on the emergency sheet. */
export function HelpSection({ folded }: { folded: boolean }) {
  const t = useT().output.docs.help;
  // As on the sheet, in the language of the page.
  const sheet = MESSAGES[useLocale()].engine.report.emergency.contacts;
  const help = useProject((s) => s.config.report.help) ?? NOBODY;
  const encrypted = useProject(
    (s) => s.config.backup.solution.includes('pbs') && s.config.backup.encrypt,
  );
  const update = useProject((s) => s.updateReport);
  const set = (patch: Partial<Help>) => update({ help: { ...help, ...patch } });
  const person = (id: Helper, patch: Partial<{ name: string; phone: string }>) =>
    set({
      people: { ...help.people, [id]: { name: '', phone: '', ...help.people[id], ...patch } },
    });
  const other = (i: number, patch: Partial<Help['others'][number]>) =>
    set({ others: help.others.map((o, k) => (k === i ? { ...o, ...patch } : o)) });

  return (
    <FormSection id="docs-set-help" title={t.title} description={t.intro} startsFolded={folded}>
      <div className="flex flex-col gap-4">
        {HELPERS.map((id) => (
          <Person
            key={id}
            title={sheet.people[id]}
            name={help.people[id]?.name ?? ''}
            phone={help.people[id]?.phone ?? ''}
            onChange={(patch) => person(id, patch)}
          />
        ))}
        {help.others.map((o, i) => (
          <Person
            key={i}
            title={o.role}
            role={
              <div className="flex items-end gap-2">
                <Field label={t.role} className="min-w-0 flex-1">
                  {(id) => (
                    <input
                      id={id}
                      className={inputClass}
                      maxLength={80}
                      placeholder={t.rolePlaceholder}
                      value={o.role}
                      onChange={(e) => other(i, { role: e.target.value })}
                    />
                  )}
                </Field>
                <Button
                  variant="danger"
                  icon={<Trash2 className="h-4 w-4" aria-hidden />}
                  aria-label={t.remove(o.role || t.role)}
                  title={t.remove(o.role || t.role)}
                  onClick={() => set({ others: help.others.filter((_, k) => k !== i) })}
                />
              </div>
            }
            name={o.name}
            phone={o.phone}
            onChange={(patch) => other(i, patch)}
          />
        ))}
        {help.others.length < MAX_OTHER_HELP && (
          <div>
            <Button
              icon={<Plus className="h-4 w-4" aria-hidden />}
              onClick={() => set({ others: [...help.others, { role: '', name: '', phone: '' }] })}
            >
              {t.add}
            </Button>
          </div>
        )}
      </div>
      <fieldset className="flex flex-col gap-3 border-t border-slate-200 pt-4 dark:border-slate-800">
        <legend className="sr-only">{t.placesTitle}</legend>
        <p className="text-sm font-semibold" aria-hidden>
          {t.placesTitle}
        </p>
        <p className="text-xs text-slate-600 dark:text-slate-400">{t.placesHint}</p>
        {HELP_PLACES.filter(
          (p) =>
            (p !== 'backupKey' || encrypted || help.places.backupKey) &&
            (p !== 'strataprox' || hasService || help.places.strataprox),
        ).map((p) => (
          <Field key={p} label={sheet.places[p]}>
            {(id) => (
              <input
                id={id}
                className={inputClass}
                maxLength={200}
                value={help.places[p] ?? ''}
                onChange={(e) => set({ places: { ...help.places, [p]: e.target.value } })}
              />
            )}
          </Field>
        ))}
      </fieldset>
    </FormSection>
  );
}

function Person({
  title,
  role,
  name,
  phone,
  onChange,
}: {
  title: string;
  /** In place of the title, when it is entered too. */
  role?: ReactNode;
  name: string;
  phone: string;
  onChange: (patch: { name?: string; phone?: string }) => void;
}) {
  const t = useT().output.docs.help;
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className={role ? 'sr-only' : 'mb-1.5 text-sm font-semibold'}>
        {title || t.role}
      </legend>
      {role}
      <div className="grid grid-cols-2 gap-3">
        <Field label={t.name}>
          {(id) => (
            <input
              id={id}
              className={inputClass}
              maxLength={120}
              autoComplete="off"
              value={name}
              onChange={(e) => onChange({ name: e.target.value })}
            />
          )}
        </Field>
        <Field label={t.phone}>
          {(id) => (
            <input
              id={id}
              type="tel"
              className={inputClass}
              maxLength={60}
              autoComplete="off"
              value={phone}
              onChange={(e) => onChange({ phone: e.target.value })}
            />
          )}
        </Field>
      </div>
    </fieldset>
  );
}
