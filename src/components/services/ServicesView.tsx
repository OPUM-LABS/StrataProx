// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { Plus, Undo2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { suggest, type Suggestion } from '../../engine/services.ts';
import { useT } from '../../i18n/index.ts';
import { goToSection } from '../../lib/sections.ts';
import { MAX_SERVICES, type Service } from '../../model/schema.ts';
import { useProject } from '../../store/projectStore.ts';
import { useMayEdit } from '../../store/useMayEdit.ts';
import { useLiveGuests } from '../operation/useLiveGuests.ts';
import { Banner } from '../ui/Banner.tsx';
import { Button } from '../ui/Button.tsx';
import { Field, inputClass } from '../ui/Field.tsx';
import { Fold } from '../ui/Fold.tsx';
import { FormSection } from '../ui/FormSection.tsx';
import { Hints } from './Hints.tsx';
import { LookInside } from './LookInside.tsx';
import { ServiceCard } from './ServiceCard.tsx';
import { StartOrder } from './StartOrder.tsx';
import { useLinkText } from './useLinkText.ts';
import { useSeen, useServices } from './useServices.ts';

/** Two people who add one at the same time must not get the same. */
const newId = () => `s${Date.now().toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`;

/** Which VMs are one thing for those who work with them. */
export function ServicesView() {
  const t = useT().services;
  const canEdit = useMayEdit();
  const views = useServices();
  const services = useMemo(() => views.map((v) => v.service), [views]);
  const setServices = useProject((s) => s.setServices);
  const planned = useProject((s) => s.guests);
  const moves = useProject((s) => s.moves);
  const live = useLiveGuests();
  const [name, setName] = useState('');
  /** Those made on this visit stay open. */
  const [fresh, setFresh] = useState<ReadonlySet<string>>(new Set());
  const [gone, setGone] = useState<{ service: Service; before: Service[] } | null>(null);
  /** Everything there is, as it is on the servers or else as it is planned. */
  const guests = useMemo(() => {
    const there = new Set(live.map((g) => g.id));
    return [
      ...live.map((g) => ({ id: g.id, name: g.name || String(g.id), pool: g.pool })),
      ...planned.filter((g) => !there.has(g.id)),
    ].sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true }) || a.id - b.id);
  }, [live, planned]);
  const seen = useSeen();
  const linkText = useLinkText();
  const ideas = useMemo(
    () => suggest(services, guests, moves, seen),
    [services, guests, moves, seen],
  );
  /** What everybody uses is called by what it does, unless there is one with that name. */
  const nameOf = (x: Suggestion) => {
    const by = x.trade && x.name === '' ? t.suggest.trade[x.trade] : x.name;
    const free = !services.some((s) => s.name.toLowerCase() === by.toLowerCase());
    return (free ? by : guests.find((g) => g.id === x.guests[0])!.name).slice(0, 80);
  };
  const rest = guests.filter((g) => !services.some((s) => s.guests.includes(g.id)));
  const known = services.some((s) => s.name.toLowerCase() === name.trim().toLowerCase());
  const add = (called: string, members: number[]) => {
    const id = newId();
    setServices((all) => [
      ...all,
      { ...{ id, name: called, guests: members, needs: [] }, ...{ contact: '', note: '' } },
    ]);
    setFresh((f) => new Set(f).add(id));
    setGone(null);
    requestAnimationFrame(() => goToSection(`service-${id}`));
  };
  const change = (id: string, patch: Partial<Service>) =>
    setServices((all) => all.map((s) => (s.id === id ? { ...s, ...patch } : s)));
  const remove = (service: Service) => {
    setGone({ service, before: services });
    setServices((all) =>
      all
        .filter((s) => s.id !== service.id)
        .map((s) => ({ ...s, needs: s.needs.filter((n) => n !== service.id) })),
    );
  };
  const undo = () => {
    if (!gone) return;
    const { service, before } = gone;
    const needed = new Set(before.filter((s) => s.needs.includes(service.id)).map((s) => s.id));
    const at = before.findIndex((s) => s.id === service.id);
    // Only this one comes back: what was changed since stays.
    setServices((all) =>
      all
        .map((s) => (needed.has(s.id) ? { ...s, needs: [...s.needs, service.id] } : s))
        .toSpliced(at, 0, service),
    );
    setGone(null);
  };
  return (
    <div className="flex w-full flex-col gap-6">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight">{t.title}</h1>
        <p className="mt-1 max-w-prose text-sm text-slate-600 dark:text-slate-400">{t.intro}</p>
      </header>
      {gone && (
        <Banner tone="info" title={t.removed(gone.service.name)} onDismiss={() => setGone(null)}>
          <Button className="mt-1" icon={<Undo2 className="h-4 w-4" aria-hidden />} onClick={undo}>
            {t.undo}
          </Button>
        </Banner>
      )}
      {services.length === 0 && (
        <Banner tone="info" title={t.begin.title}>
          {t.begin.text}
        </Banner>
      )}
      {canEdit && services.length < MAX_SERVICES && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (name.trim() === '' || known) return;
            add(name.trim(), []);
            setName('');
          }}
        >
          <Field label={t.addName} hint={known ? t.addBad : t.addHint}>
            {(id, describedBy) => (
              <span className="flex flex-wrap items-center gap-2">
                <input
                  id={id}
                  aria-describedby={describedBy}
                  aria-invalid={known || undefined}
                  value={name}
                  maxLength={80}
                  autoComplete="off"
                  onChange={(e) => setName(e.target.value)}
                  className={`${inputClass} max-w-80`}
                />
                <Button
                  type="submit"
                  variant="primary"
                  icon={<Plus className="h-4 w-4" aria-hidden />}
                  disabled={name.trim() === '' || known}
                >
                  {t.add}
                </Button>
              </span>
            )}
          </Field>
        </form>
      )}
      {canEdit && ideas.length > 0 && (
        <FormSection
          id="services-suggest"
          title={t.suggest.title}
          description={t.suggest.text}
          startsFolded={services.length > 2}
        >
          <ul className="flex flex-col divide-y divide-slate-200 text-sm dark:divide-slate-800">
            {ideas.map((x) => (
              <li
                key={`${x.why} ${x.guests.join()}`}
                className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-2"
              >
                <span className="min-w-0 wrap-anywhere">
                  {x.guests.map((id) => guests.find((g) => g.id === id)!.name).join(', ')}{' '}
                  <span className="text-slate-600 dark:text-slate-400">
                    (
                    {x.why === 'talks'
                      ? x.links.slice(0, 3).map(linkText).join('; ')
                      : x.why === 'shared'
                        ? t.suggest.shared(t.suggest.trade[x.trade!], x.users!)
                        : t.suggest.why[x.why]}
                    )
                  </span>
                </span>
                <Button
                  icon={<Plus className="h-4 w-4" aria-hidden />}
                  onClick={() => add(nameOf(x), x.guests)}
                >
                  {t.suggest.take(nameOf(x))}
                </Button>
              </li>
            ))}
          </ul>
        </FormSection>
      )}
      {canEdit && <Hints services={services} guests={guests} seen={seen} onChange={change} />}
      {views.map((v) => (
        <ServiceCard
          key={v.service.id}
          view={v}
          all={services}
          free={guests.filter((g) => !v.service.guests.includes(g.id))}
          canEdit={canEdit}
          startsOpen={fresh.has(v.service.id) || views.length === 1}
          onChange={(patch) => change(v.service.id, patch)}
          onRemove={() => remove(v.service)}
        />
      ))}
      {services.some((s) => s.guests.length > 0) && <StartOrder views={views} />}
      {canEdit && <LookInside />}
      {services.length > 0 && rest.length > 0 && (
        <Fold title={t.rest.title(rest.length)}>
          <p className="text-sm text-slate-600 dark:text-slate-400">{t.rest.text}</p>
          <p className="text-sm wrap-anywhere">
            {rest.map((g) => `${g.name} (${g.id})`).join(', ')}
          </p>
        </Fold>
      )}
    </div>
  );
}
