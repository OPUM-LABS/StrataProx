import { UserPlus } from 'lucide-react';
import { useState } from 'react';
import { useDateLocale, useT } from '../../i18n/index.ts';
import {
  addUser,
  inviteUser,
  removeUser,
  setUserRole,
  type Invitation,
} from '../../lib/accessApi.ts';
import { USER_ROLES, type UserInfo, type UserRole } from '../../lib/serviceTypes.ts';
import { Banner } from '../ui/Banner.tsx';
import { Button } from '../ui/Button.tsx';
import { Commands } from '../ui/Commands.tsx';
import { Field, inputClass } from '../ui/Field.tsx';
import { FormSection } from '../ui/FormSection.tsx';
import { ProofForm } from './ProofForm.tsx';

type Doing = { what: 'add' } | { what: 'role' | 'invite' | 'remove'; user: UserInfo };

/** Other people who can sign in, each with a login of their own; for administrators. */
export function UsersSection({
  users,
  me,
  onChanged,
}: {
  users: UserInfo[];
  me: string;
  onChanged: (text: string) => void;
}) {
  const t = useT().service.access.users;
  const dates = useDateLocale();
  const [doing, setDoing] = useState<Doing | null>(null);
  const [invited, setInvited] = useState<(Invitation & { name: string }) | null>(null);
  const [name, setName] = useState('');
  const [role, setRole] = useState<UserRole>('editor');
  const start = (next: Doing) => {
    setInvited(null);
    setDoing(next);
    setName('');
    setRole(next.what === 'add' ? 'editor' : next.user.role);
  };
  const close = () => setDoing(null);
  const roles = (
    <fieldset className="grid gap-2 sm:grid-cols-3">
      <legend className="mb-1 text-sm font-medium">{t.role}</legend>
      {USER_ROLES.map((r) => (
        <label
          key={r}
          className="flex cursor-pointer items-start gap-2.5 rounded-md border border-slate-300 px-3 py-2.5 has-checked:border-accent-500 has-checked:bg-accent-500/10 has-focus-visible:outline-2 has-focus-visible:outline-accent-500 dark:border-slate-700"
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
  );
  const form = doing && (
    <ProofForm
      key={doing.what === 'add' ? 'add' : `${doing.what} ${doing.user.name}`}
      action={doing.what === 'add' ? t.add : t.actions[doing.what]}
      onCancel={close}
      first={
        doing.what === 'add' ? (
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
                  ? t.askInvite(doing.user.name)
                  : t.askRemove(doing.user.name)}
            </p>
            {doing.what === 'role' && roles}
          </>
        )
      }
      onSubmit={async (proof) => {
        if (doing.what === 'add' || doing.what === 'invite') {
          const who = doing.what === 'add' ? name.trim() : doing.user.name;
          const made =
            doing.what === 'add' ? await addUser(proof, who, role) : await inviteUser(proof, who);
          setInvited({ ...made, name: who });
          onChanged(doing.what === 'add' ? t.added(who) : t.invitedAgain(who));
        } else if (doing.what === 'role') {
          await setUserRole(proof, doing.user.name, role);
          onChanged(t.roleChanged(doing.user.name));
        } else {
          await removeUser(proof, doing.user.name);
          onChanged(t.removed(doing.user.name));
        }
        close();
      }}
    />
  );
  return (
    <FormSection id="access-users" title={t.title} description={t.text}>
      {invited && (
        <Banner tone="info" title={t.pass(invited.name)}>
          <p>{t.passText(new Date(invited.until).toLocaleDateString(dates))}</p>
          <Commands
            text={t.message(
              new URL('./join', window.location.href.split('#')[0]).href,
              invited.name,
              invited.code,
            )}
          />
        </Banner>
      )}
      {users.length > 0 && (
        <ul className="flex flex-col divide-y divide-slate-200 dark:divide-slate-800">
          {users.map((u) => (
            <li key={u.name} className="flex flex-col gap-3 py-2">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-medium wrap-anywhere">{u.name}</p>
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    {t.roles[u.role].title}
                    {u.state !== 'ready' && ` · ${t.states[u.state]}`}
                  </p>
                </div>
                {u.name !== me && (
                  <div className="flex flex-wrap gap-2">
                    {(['role', 'invite', 'remove'] as const).map((what) => (
                      <Button key={what} variant="ghost" onClick={() => start({ what, user: u })}>
                        {t.actions[what]}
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
