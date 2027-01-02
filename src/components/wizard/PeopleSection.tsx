// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useDraft } from '../../store/useDraft.ts';
import { Plus } from 'lucide-react';
import { useState } from 'react';
import { roleSubnet } from '../../engine/networkRenderer.ts';
import { useNetworkPlan } from '../../engine/useNetworkPlan.ts';
import { useT } from '../../i18n/index.ts';
import { containsIp } from '../../lib/ipv4.ts';
import { zodParser } from '../../lib/parsers.ts';
import {
  directoriesOf,
  MAX_PEOPLE,
  OWN_REALM,
  peopleOf,
  PERSON_ROLES,
  sourcesOf,
  withoutPerson,
  withoutSource,
  withPerson,
  withPersonAs,
  withSource,
  withSourceName,
  type Person,
  type Source,
} from '../../model/people.ts';
import {
  RealmSchema,
  SecuritySchema,
  SourceNameSchema,
  UserNameSchema,
} from '../../model/schema.ts';
import { useProject } from '../../store/projectStore.ts';
import { Button } from '../ui/Button.tsx';
import { Field, inputClass } from '../ui/Field.tsx';
import { FormSection } from '../ui/FormSection.tsx';
import { Info } from '../ui/Info.tsx';
import { Segmented } from '../ui/Segmented.tsx';
import { PanelRow } from '../ui/SubPanel.tsx';
import { ValidatedInput } from '../ui/ValidatedInput.tsx';
import { ListRow } from './ListRow.tsx';
import { StepHint } from './StepHint.tsx';

const card = 'rounded-sm border border-slate-300 bg-white dark:border-slate-700 dark:bg-slate-900';
const line = 'border-t border-slate-200 px-4 py-3 dark:border-slate-800';
const muted = 'text-[13px] text-slate-600 dark:text-slate-400';
const warn = 'text-[13px] font-medium text-amber-800 dark:text-amber-300';
const wrong = 'text-[13px] text-red-700 dark:text-red-400';

const parseName = zodParser(UserNameSchema);
const parseRealm = zodParser(RealmSchema);
const parseSourceName = zodParser(SourceNameSchema);
const OneSource = SecuritySchema.shape.adminSources.element;

/** Who has access to Proxmox VE, with which rights, and from where. */
export function PeopleSection() {
  const config = useProject((s) => s.config);
  const change = useProject((s) => s.changeAdmin);
  /** By name: when somebody else removes one, the form must not go on with the next person. */
  const [open, setOpen] = useState<string | null>(null);
  const t = useT();
  const a = t.admin.people;
  const b = t.wizard.backup;
  const people = peopleOf(config);
  const directories = directoriesOf(config);
  const running = config.meta.running === true;
  return (
    <FormSection id="admins" title={t.wizard.guide.titles.admins} terms={['realm']}>
      <div className={card} data-field="security.admins">
        {people.length === 0 ? (
          <p className="px-4 py-3 text-sm">{a.none}</p>
        ) : (
          <ul className="divide-y divide-slate-200 dark:divide-slate-800">
            {people.map((p) => (
              <ListRow
                key={p.name}
                of={p.name}
                open={open === p.name}
                onOpen={() => setOpen(open === p.name ? null : p.name)}
                onRemove={() => {
                  change((c) => withoutPerson(c, p.name));
                  setOpen(null);
                }}
                editor={<PersonEditor person={p} onRename={setOpen} />}
              >
                <span className="min-w-28 font-mono font-medium break-all">{p.name}</span>
                <span className="min-w-40">{a.roles[p.role].label}</span>
                <span className={muted}>{p.realm === OWN_REALM ? a.own : a.from(p.realm)}</span>
              </ListRow>
            ))}
          </ul>
        )}
        <div className={`${line} flex flex-col gap-2`}>
          {open !== null && !people.some((p) => p.name === open) && (
            <p role="status" className={warn}>
              {a.goneNow(open)}
            </p>
          )}
          <AddPerson />
          {people.length > 0 && !people.some((p) => p.role === 'all') && (
            <p className={warn}>{a.nobody}</p>
          )}
          {directories.length > 0 && !running && (
            <p className={muted}>{a.directoryFirst(directories.join(', '))}</p>
          )}
          {people.some((p) => p.realm === OWN_REALM) && (
            <StepHint
              field="security.admins"
              text={running ? b.passwordsRunning : b.passwords}
              {...(running ? {} : { step: 'security.admins' })}
            />
          )}
        </div>
      </div>
      <Sources />
    </FormSection>
  );
}

/** One or several names; each is a row at once. */
function AddPerson() {
  const config = useProject((s) => s.config);
  const change = useProject((s) => s.changeAdmin);
  const [text, setText] = useDraft('people');
  const [error, setError] = useState('');
  const a = useT().admin.people;
  const add = () => {
    const names = [...new Set(text.split(/[,;\n]+/).map((n) => n.trim()).filter(Boolean))]; // prettier-ignore
    if (names.length === 0) return;
    // “Ann Example” is one person, and became two with every right.
    const full = names.find((n) => /\s/.test(n));
    if (full) return setError(a.fullName(full, full.toLowerCase().replace(/\s+/g, '.')));
    const bad = names.find((n) => !UserNameSchema.safeParse(n).success);
    const there = names.find((n) => config.security.admins.includes(n));
    if (bad) return setError(a.badName(bad));
    if (there) return setError(a.there(there));
    if (config.security.admins.length + names.length > MAX_PEOPLE) return setError(a.full(MAX_PEOPLE)); // prettier-ignore
    // Like the others: from the same place, with every right.
    change((c) =>
      names.reduce((x, name) => withPerson(x, { name, realm: x.security.realm, role: 'all' }), c),
    );
    setText('');
  };
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        add();
      }}
      className="flex flex-wrap items-center gap-2"
    >
      <input
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          setError('');
        }}
        aria-label={a.nameAria}
        placeholder="alice, bob"
        autoComplete="off"
        className={`${inputClass} w-48! font-mono`}
      />
      <Button type="submit" icon={<Plus className="h-4 w-4" aria-hidden />}>
        {a.add}
      </Button>
      {error && (
        <p role="alert" className={wrong}>
          {error}
        </p>
      )}
    </form>
  );
}

function PersonEditor({
  person: p,
  onRename,
}: {
  person: Person;
  onRename: (name: string) => void;
}) {
  const config = useProject((s) => s.config);
  const change = useProject((s) => s.changeAdmin);
  const t = useT();
  const a = t.admin.people;
  const set = (patch: Partial<Person>) => change((c) => withPersonAs(c, p.name, patch));
  const own = p.realm === OWN_REALM;
  return (
    <>
      <PanelRow cols={1}>
        <Segmented
          label={a.may}
          variant="cards"
          columns={3}
          value={p.role}
          onChange={(role) => set({ role })}
          options={PERSON_ROLES.map((value) => ({ value, ...a.roles[value] }))}
        />
      </PanelRow>
      <PanelRow cols={3}>
        <Field label={a.name}>
          {(id) => (
            <ValidatedInput
              id={id}
              value={p.name}
              parse={(s: string) => {
                const r = parseName(s);
                return r.ok && r.value !== p.name && config.security.admins.includes(r.value)
                  ? { ok: false as const, error: a.there(r.value) }
                  : r;
              }}
              onCommit={(name) => {
                set({ name });
                onRename(name);
              }}
              mono
            />
          )}
        </Field>
        <Segmented
          field="security.realm"
          label={a.signIn}
          hint={a.signInHint}
          value={own ? 'own' : 'directory'}
          onChange={(v) =>
            set({ realm: v === 'own' ? OWN_REALM : (directoriesOf(config)[0] ?? 'corp') })
          }
          options={[
            { value: 'own', label: a.own },
            { value: 'directory', label: a.directory },
          ]}
        />
        {!own && (
          <Field label={t.wizard.backup.realm} hint={a.realmHint}>
            {(id, hint) => (
              <ValidatedInput
                id={id}
                describedBy={hint}
                value={p.realm}
                parse={parseRealm}
                onCommit={(realm) => set({ realm })}
                mono
              />
            )}
          </Field>
        )}
      </PanelRow>
    </>
  );
}

/** The networks that may reach the web interface and SSH. */
function Sources() {
  const config = useProject((s) => s.config);
  const change = useProject((s) => s.changeAdmin);
  const management = roleSubnet(useNetworkPlan(), 'management') ?? '';
  const [cidr, setCidr] = useDraft('people from');
  const [name, setName] = useDraft('people from, name');
  const [error, setError] = useState('');
  const t = useT();
  const a = t.admin.sources;
  const sources = sourcesOf(config);
  const covered =
    !management ||
    sources.length === 0 ||
    sources.some((s) => s.cidr.includes('/') && containsIp(s.cidr, management.split('/')[0]!));
  const add = () => {
    const address = OneSource.safeParse(cidr.trim());
    const called = SourceNameSchema.safeParse(name);
    if (!address.success) return setError(a.bad);
    if (!called.success) return setError(t.common.validationError(called.error.issues[0]!.message));
    change((c) => withSource(c, { cidr: address.data, name: called.data }, management));
    setCidr('');
    setName('');
  };
  const nameOf = (s: Source) => s.name || (s.cidr === management ? a.management : '');
  return (
    <div className={card} data-field="security.adminSources">
      <h3 className="flex items-center gap-1.5 px-4 pt-3 pb-1 text-sm font-medium">
        {a.title}
        <Info of={a.title}>{a.why}</Info>
      </h3>
      <ul className="divide-y divide-slate-200 dark:divide-slate-800">
        {sources.length === 0 && (
          <ListRow of={a.management}>
            <span className="min-w-28">{a.management}</span>
            <span className="font-mono">{management}</span>
          </ListRow>
        )}
        {sources.map((s) => (
          <ListRow
            key={s.cidr}
            of={nameOf(s) || s.cidr}
            onRemove={() => change((c) => withoutSource(c, s.cidr, management))}
          >
            <span className="w-44">
              <ValidatedInput
                aria-label={a.nameAria(s.cidr)}
                value={s.name}
                parse={parseSourceName}
                onCommit={(next) => change((c) => withSourceName(c, s.cidr, next))}
                placeholder={nameOf(s) || a.noName}
              />
            </span>
            <span className="font-mono">{s.cidr}</span>
          </ListRow>
        ))}
      </ul>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          add();
        }}
        className={`${line} flex flex-wrap items-center gap-2`}
      >
        <input
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            setError('');
          }}
          aria-label={a.nameNew}
          placeholder={a.nameExample}
          autoComplete="off"
          className={`${inputClass} w-32!`}
        />
        <input
          value={cidr}
          onChange={(e) => {
            setCidr(e.target.value);
            setError('');
          }}
          aria-label={a.addressNew}
          placeholder="192.0.2.0/28"
          autoComplete="off"
          className={`${inputClass} w-44! font-mono`}
        />
        <Button type="submit" icon={<Plus className="h-4 w-4" aria-hidden />}>
          {a.add}
        </Button>
        {error && (
          <p role="alert" className={wrong}>
            {error}
          </p>
        )}
        {!covered && <p className={`w-full ${warn}`}>{a.notManagement(management)}</p>}
      </form>
    </div>
  );
}
