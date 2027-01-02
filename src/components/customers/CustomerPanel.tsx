// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useDraft } from '../../store/useDraft.ts';
import { ADDRESS } from '../../lib/mailAddress.ts';
import { Recipients } from '../operation/Recipients.tsx';
import { ArrowRight, ImagePlus, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { useLocale, useT } from '../../i18n/index.ts';
import { accessState, noLogin, unlock } from '../../lib/accessApi.ts';
import {
  customerLeaves,
  customers as allCustomers,
  numberCustomer,
  renameCustomer,
  setCustomerLogo,
  setCustomerMail,
} from '../../lib/customerApi.ts';
import { customerRight, projectRight, OWN_CUSTOMER, type Rights } from '../../lib/rights.ts';
import { customerLogo } from '../../lib/logoPicture.ts';
import { isNumber } from '../../lib/ownNumbers.ts';
import { customerName } from '../../lib/rightsText.ts';
import { openPage } from '../../lib/hashNav.ts';
import { goToSection } from '../../lib/sections.ts';
import { mailState, ServiceFailure } from '../../lib/serviceApi.ts';
import { shownName, type CustomerState, type UserInfo } from '../../lib/serviceTypes.ts';
import { useAccess } from '../../store/access.ts';
import { serviceProjects } from '../../store/serviceProjects.ts';
import { ProofForm } from '../access/ProofForm.tsx';
import { Banner } from '../ui/Banner.tsx';
import { CustomerLogo } from './CustomerLogo.tsx';
import { NumberField } from './NumberField.tsx';
import { StartValuesForm } from './StartValuesForm.tsx';
import { Button } from '../ui/Button.tsx';
import { Field, inputClass } from '../ui/Field.tsx';
import { Segmented } from '../ui/Segmented.tsx';

const muted = 'text-xs text-slate-600 dark:text-slate-400';
const NOTHING = {};
/** Without a login there is nobody else. */
const orNone = (e: unknown) => {
  if (noLogin(e)) return null;
  throw e;
};

/** What belongs to one customer besides the projects; for administrators. */
export function CustomerPanel({
  id,
  projects,
  onChanged,
  onLeft,
}: {
  id: string;
  /** Of theirs, by their IDs: with another one, their connections are others too. */
  projects: string;
  onChanged: () => void;
  /** They are gone; on these addresses the key is still there. */
  onLeft: (name: string, keys: string[]) => void;
}) {
  const t = useT();
  const c = t.projects.customers;
  const errors = t.service.failures;
  const access = useAccess();
  const [customer, setCustomer] = useState<CustomerState | null>(null);
  const [users, setUsers] = useState<UserInfo[]>([]);
  const [mailing, setMailing] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const why = useCallback(
    (e: unknown) => {
      const code = e instanceof ServiceFailure ? e.code : 'offline';
      setError(code === 'known' ? c.known : errors[code]);
    },
    [errors, c],
  );
  const load = useCallback(async () => {
    try {
      const [list, access, mail] = await Promise.all([
        allCustomers(),
        accessState().catch(orNone),
        mailState(),
      ]);
      setCustomer(list.find((x) => x.id === id) ?? null);
      setUsers((access?.users ?? []).filter((u) => u.role !== 'admin'));
      setMailing(mail.settings !== null);
    } catch (e) {
      why(e);
    }
  }, [id, why]);
  useEffect(() => {
    // The page asks the service what it knows; nothing is set before it answers.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load, projects]);
  const run = (work: Promise<unknown>) => {
    setError(null);
    setSaved(false);
    void work.then(() => {
      setSaved(true);
      onChanged();
      return load();
    }, why);
  };
  if (!customer) return error ? <Banner tone="error" title={error} /> : null;
  const name = customerName(customer, t);
  const sees = (r: Rights) =>
    customerRight(r, id) ??
    (customer.projects.some((p) => projectRight(r, p.id, id)) ? ('view' as const) : null);
  const people = users.flatMap((u) => {
    const right = sees(u.rights);
    return right ? [{ name: shownName(u), right }] : [];
  });
  return (
    <div className="flex flex-col gap-5">
      {error && <Banner tone="error" title={error} />}
      {saved && (
        <p role="status" className="text-sm text-emerald-700 dark:text-emerald-400">
          {c.saved}
        </p>
      )}
      <Rename
        key={`${customer.name} ${customer.number}`}
        id={id}
        name={customer.name}
        number={customer.number ?? ''}
        onSave={(n, number) =>
          run(
            (async () => {
              if (number !== customer.number) await numberCustomer(id, number);
              if (n !== customer.name) await renameCustomer(id, n);
            })(),
          )
        }
      />
      <Logo customer={customer} name={name} onSave={(p) => run(setCustomerLogo(id, p))} />
      <Part title={t.startValues.customer}>
        <p className={muted}>{t.startValues.customerText}</p>
        <StartValuesForm
          key={id}
          id={id}
          values={customer.start ?? {}}
          company={access.start ?? NOTHING}
        />
      </Part>
      <Part title={c.people}>
        {people.length === 0 ? (
          <p className="text-sm">{c.onlyAdmins}</p>
        ) : (
          <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
            {people.map((p) => (
              <li key={p.name}>
                <span className="font-medium">{p.name}</span>:{' '}
                {t.service.access.users.rights.levels[p.right]}
              </li>
            ))}
          </ul>
        )}
        <p className={muted}>{c.peopleText}</p>
        <Button
          className="w-fit"
          icon={<ArrowRight className="h-4 w-4" aria-hidden />}
          onClick={() => {
            openPage({ view: 'access' });
            window.setTimeout(() => goToSection('access-users'), 400);
          }}
        >
          {c.toPeople}
        </Button>
      </Part>
      <Part title={c.connections}>
        {customer.servers.length === 0 ? (
          <p className="text-sm">{c.noConnections}</p>
        ) : (
          <ul className="text-sm">
            {customer.servers.map((s) => (
              <li key={s.id}>
                {s.name} <span className="font-mono text-xs">{s.address}</span>
              </li>
            ))}
          </ul>
        )}
      </Part>
      <Report
        key={JSON.stringify(customer.mail ?? null)}
        customer={customer}
        mailing={mailing}
        onSave={(mail) => run(setCustomerMail(id, mail ?? null))}
      />
      {id !== OWN_CUSTOMER && (
        <Leave
          customer={customer}
          name={name}
          users={users}
          onLeft={(keys) => onLeft(name, keys)}
        />
      )}
    </div>
  );
}

function Part({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-1.5">
      <h3 className="text-sm font-semibold">{title}</h3>
      {children}
    </section>
  );
}

/** A picture of any size: it is made small here, before it goes to StrataProx. */
function Logo({
  customer,
  name,
  onSave,
}: {
  customer: CustomerState;
  name: string;
  onSave: (picture: string | null) => void;
}) {
  const t = useT();
  const l = t.customers.logo;
  const file = useRef<HTMLInputElement>(null);
  const [bad, setBad] = useState(false);
  const take = (f: File | undefined) => {
    setBad(false);
    if (f) customerLogo(f).then(onSave, () => setBad(true));
  };
  return (
    <Part title={l.title}>
      <div className="flex flex-wrap items-center gap-3">
        <CustomerLogo customer={customer} name={name} />
        <input
          ref={file}
          type="file"
          accept="image/*,.svg"
          aria-label={l.title}
          className="sr-only"
          tabIndex={-1}
          onChange={(e) => {
            take(e.target.files?.[0]);
            // The same file once more is a choice, too.
            e.target.value = '';
          }}
        />
        <Button
          icon={<ImagePlus className="h-4 w-4" aria-hidden />}
          onClick={() => file.current?.click()}
        >
          {customer.logo ? l.other : l.choose}
        </Button>
        {customer.logo && (
          <Button
            variant="ghost"
            icon={<Trash2 className="h-4 w-4" aria-hidden />}
            onClick={() => onSave(null)}
          >
            {l.remove}
          </Button>
        )}
      </div>
      {bad && (
        <p role="alert" className="text-sm text-red-700 dark:text-red-400">
          {t.service.failures.logo}
        </p>
      )}
      <p className={muted}>{l.hint}</p>
    </Part>
  );
}

function Rename({
  id,
  name,
  number,
  onSave,
}: {
  id: string;
  name: string;
  number: string;
  onSave: (name: string, number: string) => void;
}) {
  const c = useT().projects.customers;
  const [draft, setDraft, savedName] = useDraft(`customer ${id} name`, name);
  const [own, setOwn, savedNumber] = useDraft(`customer ${id} number`, number);
  const [wanted, wantedNumber] = [draft.trim(), own.trim()];
  return (
    <form
      className="flex flex-wrap items-end gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        onSave(wanted, wantedNumber);
        savedName();
        savedNumber();
      }}
    >
      <Field label={c.rename} className="w-80 max-w-full">
        {(id) => (
          <input
            id={id}
            value={draft}
            maxLength={80}
            placeholder={c.own}
            onChange={(e) => setDraft(e.target.value)}
            className={inputClass}
          />
        )}
      </Field>
      <NumberField kind="customers" value={own} onChange={setOwn} />
      <Button
        type="submit"
        disabled={
          // The own one needs no name.
          (!wanted && name !== '') ||
          !isNumber(wantedNumber) ||
          (wanted === name && wantedNumber === number)
        }
      >
        {c.save}
      </Button>
    </form>
  );
}

function Report({
  customer: { mail },
  mailing,
  onSave,
}: {
  customer: CustomerState;
  /** A mail server is set up. */
  mailing: boolean;
  onSave: (mail: CustomerState['mail'] | null) => void;
}) {
  const t = useT();
  const m = t.projects.customers.mail;
  const w = t.service.mail;
  const locale = useLocale();
  const [to, setTo] = useState<string[]>(mail?.to ?? []);
  const [when, setWhen] = useState(mail?.when ?? 'new');
  const [lang, setLang] = useState(mail?.locale ?? locale);
  const list = to.filter(Boolean);
  const wrong = !list.every((a) => ADDRESS.test(a));
  return (
    <Part title={m.title}>
      <p className="text-sm">{m.text}</p>
      {!mailing ? (
        <>
          <p className="text-sm text-amber-800 dark:text-amber-300">{m.noServer}</p>
          <Button
            className="w-fit"
            icon={<ArrowRight className="h-4 w-4" aria-hidden />}
            onClick={() => {
              openPage({ view: 'access' });
              window.setTimeout(() => goToSection('op-mail'), 400);
            }}
          >
            {m.toServer}
          </Button>
        </>
      ) : (
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (!wrong) onSave(list.length > 0 ? { to: list, when, locale: lang } : null);
          }}
        >
          <div className="max-w-xl">
            <Recipients label={m.to} value={to} none={m.nobody} onChange={setTo} />
          </div>
          <div className="flex flex-wrap gap-6">
            <Segmented
              label={w.when}
              value={when}
              options={[
                { value: 'new', label: w.whenNew },
                { value: 'always', label: w.whenAlways },
              ]}
              onChange={setWhen}
            />
            <Segmented
              label={m.language}
              value={lang}
              options={[
                { value: 'en', label: 'English' },
                { value: 'de', label: 'Deutsch' },
              ]}
              onChange={setLang}
            />
          </div>
          <Button type="submit" className="w-fit" disabled={wrong}>
            {t.projects.customers.save}
          </Button>
        </form>
      )}
    </Part>
  );
}

/** Everything of a customer goes: what that is first, then their name, then password and code. */
function Leave({
  customer,
  name,
  users,
  onLeft,
}: {
  customer: CustomerState;
  name: string;
  users: UserInfo[];
  onLeft: (keys: string[]) => void;
}) {
  const t = useT();
  const l = t.projects.customers.leave;
  const errors = t.service.failures;
  const [asked, setAsked] = useState(false);
  const [typed, setTyped] = useState('');
  const [proving, setProving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const only = users.filter(
    (u) =>
      !u.rights.all &&
      Object.entries(u.rights.customers ?? {}).every(
        ([c, g]) => c === customer.id || g === 'none',
      ) &&
      Object.entries(u.rights.projects ?? {}).every(
        ([p, g]) => g === 'none' || customer.projects.some((x) => x.id === p),
      ),
  );
  const [people, setPeople] = useState<string[] | null>(null);
  // Nobody by itself: a colleague may only have had nothing else to do yet.
  const gone = people ?? [];
  const go = async () => {
    try {
      // What this browser has not sent yet would come back as a project of its own.
      await serviceProjects()?.pass();
      const r = await customerLeaves(customer.id, gone);
      if ('keys' in r) onLeft(r.keys);
    } catch (e) {
      const code = e instanceof ServiceFailure ? (e.code as string) : 'offline';
      if (code === 'unlock') setProving(true);
      else
        setError(
          code === 'running' ? l.running : errors[e instanceof ServiceFailure ? e.code : 'offline'],
        );
    }
  };
  return (
    <Part title={l.title}>
      <p className="text-sm">{l.text}</p>
      <p className={muted}>{l.handOver}</p>
      {!asked ? (
        <Button
          variant="danger"
          className="w-fit"
          icon={<Trash2 className="h-4 w-4" aria-hidden />}
          onClick={() => setAsked(true)}
        >
          {l.go}
        </Button>
      ) : (
        <div className="flex flex-col gap-3 rounded-md border border-red-500 p-3">
          <p className="text-sm">
            {l.list(
              customer.projects.length,
              customer.deleted,
              customer.servers.length,
              customer.files ?? 0,
              customer.snippets ?? 0,
            )}
          </p>
          {customer.servers.length > 0 && (
            <p className="text-sm font-medium">
              {l.first(customer.servers.map((s) => s.address).join(', '))}
            </p>
          )}
          {only.length > 0 && (
            <fieldset className="flex flex-col gap-1 text-sm">
              <legend>{l.people}</legend>
              {only.map((u) => (
                <label key={u.name} className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    className="accent-accent-500"
                    checked={gone.includes(u.name)}
                    onChange={(e) =>
                      setPeople(
                        e.target.checked ? [...gone, u.name] : gone.filter((n) => n !== u.name),
                      )
                    }
                  />
                  {shownName(u)}
                </label>
              ))}
            </fieldset>
          )}
          <Field label={l.type(name)} className="max-w-sm">
            {(id) => (
              <input
                id={id}
                value={typed}
                autoComplete="off"
                onChange={(e) => setTyped(e.target.value)}
                className={inputClass}
              />
            )}
          </Field>
          {error && (
            <p role="alert" className="text-sm text-red-700 dark:text-red-400">
              {error}
            </p>
          )}
          {proving ? (
            <ProofForm
              action={l.confirm}
              onCancel={() => setProving(false)}
              onSubmit={async (proof) => {
                await unlock(proof);
                setProving(false);
                await go();
              }}
            >
              <p className="text-sm">{t.service.access.unlock.text(5)}</p>
            </ProofForm>
          ) : (
            <div className="flex flex-wrap gap-2">
              <Button variant="danger" disabled={typed.trim() !== name} onClick={() => void go()}>
                {l.confirm}
              </Button>
              <Button onClick={() => setAsked(false)}>{t.projects.customers.cancel}</Button>
            </div>
          )}
        </div>
      )}
    </Part>
  );
}
