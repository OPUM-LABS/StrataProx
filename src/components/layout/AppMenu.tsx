// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { Archive, LogOut, Moon, ScrollText, Settings, Sun } from 'lucide-react';
import {
  LOCALE_LABEL,
  LOCALES,
  setLocale,
  useLocale,
  useT,
  type Locale,
} from '../../i18n/index.ts';
import { toHash } from '../../lib/routes.ts';
import { hasService, isAdmin } from '../../lib/service.ts';
import { signOut, useSigningOut } from '../../store/signOut.ts';
import { setExpert, useExpert, useExpertUnsaved } from '../../lib/expert.ts';
import { useTheme } from '../../lib/theme.ts';
import { Button } from '../ui/Button.tsx';
import { Segmented } from '../ui/Segmented.tsx';
import { Toggle } from '../ui/Toggle.tsx';
import { useMenu } from '../ui/useMenu.ts';

const ITEM =
  'flex w-full cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-accent-500 aria-[current=page]:font-medium dark:hover:bg-slate-800';

/** What is about StrataProx itself and not about the project: language, look, settings. */
export function AppMenu({ onAccess, onSettings }: { onAccess: () => void; onSettings: boolean }) {
  const t = useT();
  const locale = useLocale();
  const [theme, toggleTheme] = useTheme();
  const expert = useExpert();
  const unsaved = useExpertUnsaved();
  const leaving = useSigningOut();
  const { open, close, panel, panelId, toggle } = useMenu();
  const Look = theme === 'dark' ? Sun : Moon;
  return (
    <div className="relative">
      <Button
        {...toggle}
        variant="ghost"
        icon={<Settings className="h-4 w-4" />}
        title={t.app.topBar.menu}
        aria-label={t.app.topBar.menu}
        aria-current={onSettings ? 'page' : undefined}
      />
      {open && (
        <div
          ref={panel}
          id={panelId}
          className="absolute right-0 z-30 mt-1 flex w-72 max-w-[90vw] flex-col gap-1 rounded-xl border border-slate-200 bg-white p-2 dark:border-slate-700 dark:bg-slate-900"
        >
          <div className="px-2 pt-1 pb-2">
            <Segmented
              label={t.common.language}
              size="sm"
              value={locale}
              options={LOCALES.map((l) => ({ value: l, label: LOCALE_LABEL[l], lang: l }))}
              onChange={(l: Locale) => setLocale(l)}
            />
          </div>
          <button type="button" className={ITEM} onClick={toggleTheme}>
            <Look className="h-4 w-4" aria-hidden />
            {theme === 'dark' ? t.app.topBar.lightTheme : t.app.topBar.darkTheme}
          </button>
          <div className="px-2 py-1.5">
            <Toggle
              label={t.app.topBar.expert}
              description={t.app.topBar.expertText}
              checked={expert}
              onChange={(on) => void setExpert(on)}
            />
            {unsaved && (
              <p role="alert" className="mt-1 text-xs text-amber-800 dark:text-amber-300">
                {t.app.topBar.expertUnsaved}
              </p>
            )}
          </div>
          {hasService && (
            <>
              <button
                type="button"
                className={ITEM}
                aria-current={onSettings ? 'page' : undefined}
                onClick={() => {
                  close(false);
                  onAccess();
                }}
              >
                <Settings className="h-4 w-4" aria-hidden />
                {t.service.access.title}
              </button>
              {isAdmin && (
                <a className={ITEM} href={toHash({ view: 'backups' })} onClick={() => close(false)}>
                  <Archive className="h-4 w-4" aria-hidden />
                  {t.selfBackup.title}
                </a>
              )}
              {isAdmin && (
                <a className={ITEM} href={toHash({ view: 'log' })} onClick={() => close(false)}>
                  <ScrollText className="h-4 w-4" aria-hidden />
                  {t.journal.title}
                </a>
              )}
              <button
                type="button"
                className={ITEM}
                disabled={leaving}
                onClick={() => void signOut()}
              >
                <LogOut className="h-4 w-4" aria-hidden />
                {leaving ? t.service.leaving.busy : t.service.signOut}
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
