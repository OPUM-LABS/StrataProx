// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { UserPlus } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useDateLocale, useT } from '../../i18n/index.ts';
import {
  addUser,
  inviteUser,
  removeUser,
  setUserRights,
  type Invitation,
} from '../../lib/accessApi.ts';
import { customers as allCustomers } from '../../lib/customerApi.ts';
import { hasAny, type Rights } from '../../lib/rights.ts';
import { rightsText } from '../../lib/rightsText.ts';
import {
  FIRST_USER,
  shownName,
  USER_ROLES,
  type CustomerState,
  type UserInfo,
  type UserRole,
} from '../../lib/serviceTypes.ts';
import { Banner } from '../ui/Banner.tsx';
import { Button } from '../ui/Button.tsx';
import { Commands } from '../ui/Commands.tsx';
import { Field, inputClass } from '../ui/Field.tsx';
import { FormSection } from '../ui/FormSection.tsx';
import { scrollBehavior } from '../../lib/scroll.ts';
import { RightsPicker } from './RightsPicker.tsx';
import { UnlockedForm, type Unlocking } from './Unlock.tsx';

/** What is shown only once has to be seen: the code of an invitation. */
const intoView = (el: HTMLElement | null) => {
  // Once the form below has closed: until then the page moves by itself.
  if (el) window.setTimeout(() => el.scrollIntoView({ block: 'center', behavior: scrollBehavior() }), 120); // prettier-ignore
};

type Doing = { what: 'add' } | { what: 'role' | 'invite' | 'remove'; user: UserInfo };

/** Other people who can sign in, each with a login of their own; for administrators. */
export function UsersSection({
  users,
  me,
  unlocking,
  onChanged,
}: {
  users: UserInfo[];
  me: string;
  unlocking: Unlocking;
  onChanged: (text: string) => void;
}) {
  const all = useT();
  const t = all.service.access.users;
  const dates = useDateLocale();
  const [doing, setDoing] = useState<Doing | null>(null);
  const [invited, setInvited] = useState<(Invitation & { name: string }) | null>(null);
  const [name, setName] = useState('');
  const [role, setRole] = useState<UserRole>('member');
  const [rights, setRights] = useState<Rights>({});
  /** Whose rights were taken over. */
  const [like, setLike] = useState('');
  const [customers, setCustomers] = useState<CustomerState[]>([]);
  useEffect(() => {
    void allCustomers().then(setCustomers, () => undefined);
  }, []);
  const start = (next: Doing) => {
    // The code of the one before is shown only once: it stays until somebody closes it.
    setDoing(next);
    setName('');
    setRole(next.what === 'add' ? 'member' : next.user.role);
    setRights(next.what === 'add' ? {} : next.user.rights);
    setLike('');
  };
  const close = () => setDoing(null);
  const about = doing && doing.what !== 'add' ? doing.user.name : '';
  const others = users.filter((u) => u.name !== about);
  const roles = (
    <div className="flex flex-col gap-4">
      {others.length > 0 && (
        <Field label={t.rights.copy} hint={like ? t.rights.copied(like) : t.rights.copyHint}>
          {(id, hint) => (
            <select
              id={id}
              aria-describedby={hint}
              value={like}
              onChange={(e) => {
                const from = others.find((u) => u.name === e.target.value);
                setLike(e.target.value);
                if (!from) return;
                setRole(from.role);
                setRights(from.rights);
              }}
              className={`${inputClass} max-w-72`}
            >
              <option value="">–</option>
              {others.map((u) => (
                <option key={u.name} value={u.name}>
                  {shownName(u)}
                </option>
              ))}
            </select>
          )}
        </Field>
      )}
      <fieldset className="grid gap-2 sm:grid-cols-2">
        <legend className="mb-1 text-sm font-medium">{t.role}</legend>
        {USER_ROLES.map((r) => (
          <label
            key={r}
            className="flex cursor-pointer items-start gap-2.5 bg-white dark:bg-slate-900 rounded-md border border-slate-300 px-3 py-2.5 has-checked:border-accent-500 has-checked:bg-accent-500/10 has-focus-visible:outline-2 has-focus-visible:outline-accent-500 dark:border-slate-700"
          >
            <input
              type="radio"
              name="user-role"
              className="mt-1 accent-accent-500"
              checked={role === r}
              onChange={() => setRole(r)}
            />
            <span className="min-w-0">
              <span className="block text-sm font-medium">{t.roles[r].title}</span>
              <span className="mt-0.5 block text-xs text-slate-600 dark:text-slate-400">
                {t.roles[r].text}
              </span>
            </span>
          </label>
        ))}
      </fieldset>
      {role === 'member' && (
        <RightsPicker rights={rights} customers={customers} onChange={setRights} />
      )}
      {role === 'member' && !hasAny(rights) && (
        <p className="text-sm text-amber-800 dark:text-amber-300">{t.rights.needed}</p>
      )}
    </div>
  );
  const form = doing && (
    <UnlockedForm
      unlocking={unlocking}
      key={doing.what === 'add' ? 'add' : `${doing.what} ${doing.user.name}`}
      action={doing.what === 'add' ? t.add : t.actions[doing.what]}
      onCancel={close}
      onSubmit={async () => {
        if (doing.what === 'add' || doing.what === 'invite') {
          const who = doing.what === 'add' ? name.trim() : doing.user.name;
          const made =
            doing.what === 'add' ? await addUser(who, role, rights) : await inviteUser(who);
          setInvited({ ...made, name: who });
          onChanged(doing.what === 'add' ? t.added(who) : t.invitedAgain(who));
        } else if (doing.what === 'role') {
          await setUserRights(doing.user.name, role, rights);
          onChanged(t.roleChanged(doing.user.name));
        } else {
          await removeUser(doing.user.name);
          onChanged(t.removed(doing.user.name));
        }
        close();
      }}
    >
      {doing.what === 'add' ? (
        <>
          <Field label={t.name} hint={t.nameHint}>
            {(id, hint) => (
              <input
                id={id}
                aria-describedby={hint}
                value={name}
                required
                autoFocus
                autoComplete="off"
                maxLength={40}
                onChange={(e) => setName(e.target.value)}
                className={`${inputClass} max-w-72`}
              />
            )}
          </Field>
          {roles}
        </>
      ) : (
        <>
          <p className="text-sm font-medium">
            {doing.what === 'role'
              ? t.askRole(doing.user.name)
              : doing.what === 'invite'
                ? doing.user.name === FIRST_USER
                  ? t.askInviteFirst(shownName(doing.user))
                  : t.askInvite(doing.user.name)
                : t.askRemove(doing.user.name)}
          </p>
          {doing.what === 'role' && roles}
        </>
      )}
    </UnlockedForm>
  );
  return (
    <FormSection id="access-users" title={t.title} description={t.text}>
      {invited && (
        <div ref={intoView} className="scroll-mt-24">
          <Banner tone="info" title={t.pass(invited.name)} onDismiss={() => setInvited(null)}>
            <p>
              {t.passText(
                new Date(invited.until).toLocaleDateString(dates, { dateStyle: 'medium' }),
              )}
            </p>
            <Commands
              text={t.message(
                new URL('./join', window.location.href.split('#')[0]).href,
                invited.name,
                invited.code,
              )}
            />
          </Banner>
        </div>
      )}
      {!users.some((u) => u.role === 'admin' && u.name !== me && u.state === 'ready') && (
        <p className="rounded-md border-l-4 border-accent-500 bg-accent-50 dark:bg-accent-500/10 px-4 py-2 text-sm">
          <span className="font-medium">{t.onlyOne.title}.</span> {t.onlyOne.text}
        </p>
      )}
      {users.length > 0 && (
        <ul className="flex flex-col divide-y divide-slate-200 dark:divide-slate-800">
          {users.map((u) => (
            <li key={u.name} className="flex flex-col gap-3 py-2">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-medium wrap-anywhere">{shownName(u)}</p>
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    {rightsText(u.role, u.rights, customers, all)}
                    {u.state !== 'ready' && ` · ${t.states[u.state]}`}
                  </p>
                </div>
                {u.name !== me && (
                  <div className="flex flex-wrap gap-2">
                    {(u.name === FIRST_USER
                      ? (['invite'] as const)
                      : (['role', 'invite', 'remove'] as const)
                    ).map((what) => (
                      <Button key={what} variant="ghost" onClick={() => start({ what, user: u })}>
                        {u.name === FIRST_USER ? t.actions.handOver : t.actions[what]}
                        <span className="sr-only">: {u.name}</span>
                      </Button>
                    ))}
                  </div>
                )}
              </div>
              {doing && doing.what !== 'add' && doing.user.name === u.name && form}
            </li>
          ))}
        </ul>
      )}
      {doing?.what === 'add' ? (
        form
      ) : (
        <div>
          <Button
            icon={<UserPlus className="h-4 w-4" aria-hidden />}
            onClick={() => start({ what: 'add' })}
          >
            {t.add}
          </Button>
        </div>
      )}
    </FormSection>
  );
}
