// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { ArrowRight, Award, ExternalLink, ImagePlus, Trash2, Upload } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { inkOf, isColor } from '../../engine/report/brand.ts';
import { useDateLocale, useT } from '../../i18n/index.ts';
import { LICENCE_GUIDE } from '../../lib/appInfo.ts';
import { toHash } from '../../lib/hashNav.ts';
import { daysLeft } from '../../lib/licence.ts';
import { logoPng } from '../../lib/logoPicture.ts';
import { localDay } from '../../lib/routines.ts';
import { addLicence, removeLicence, saveBranding, ServiceFailure } from '../../lib/serviceApi.ts';
import { refreshBranding, useBranding } from '../../store/branding.ts';
import { Banner } from '../ui/Banner.tsx';
import { Button } from '../ui/Button.tsx';
import { Field, inputClass } from '../ui/Field.tsx';
import { FormSection } from '../ui/FormSection.tsx';
import { Toggle } from '../ui/Toggle.tsx';

const link =
  'inline-flex items-center gap-1 text-sm font-medium text-accent-700 underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-accent-500 dark:text-accent-400';
const box =
  'flex flex-col gap-3 rounded-sm border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900';

/** The licence for the own logo on the documents, then the logo and colour themselves. */
export function BrandingPanel() {
  const T = useT();
  const t = T.branding;
  const dates = useDateLocale();
  const state = useBranding();
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [typed, setTyped] = useState<string | null>(null);
  const licenceFile = useRef<HTMLInputElement>(null);
  const logoFile = useRef<HTMLInputElement>(null);
  // It may have ended, or somebody else changed it, since the page was opened.
  useEffect(() => void refreshBranding().catch(() => undefined), []);
  if (!state) return null;

  const { licence, brand } = state;
  const counts = licence?.state === 'valid' || licence?.state === 'soon';
  const run = async (work: () => Promise<unknown>, done: string, isPicture = false) => {
    setBusy(true);
    setNote(null);
    try {
      await work();
      await refreshBranding();
      setNote({ ok: true, text: done });
    } catch (e) {
      // What is no picture fails in the browser already.
      const code = e instanceof ServiceFailure ? e.code : isPicture ? 'logo' : 'offline'; // prettier-ignore
      setNote({ ok: false, text: T.service.failures[code] });
    } finally {
      setBusy(false);
    }
  };
  const loadLicence = async (file: File | undefined) => {
    if (!file) return;
    const text = file.size > 5000 ? '' : await file.text();
    let holder = '';
    try {
      holder = String((JSON.parse(text) as { holder?: unknown }).holder ?? '');
    } catch {
      // The service says that it is none.
    }
    await run(() => addLicence(text), t.licence.added(holder));
  };
  const loadLogo = (file: File | undefined) => {
    if (!file) return;
    void run(async () => saveBranding({ logo: await logoPng(file) }), t.look.saved, true);
  };
  const color = typed ?? brand.color;
  const shown = isColor(color.toLowerCase()) ? color.toLowerCase() : '';
  const bad = color !== '' && shown === '';
  const day = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString(dates, { dateStyle: 'long' }); // prettier-ignore

  return (
    <FormSection id="access-branding" title={t.title} description={t.intro}>
      <a href={LICENCE_GUIDE} target="_blank" rel="noreferrer" className={`w-fit ${link}`}>
        {t.how}
        <ExternalLink className="h-3.5 w-3.5" aria-hidden />
      </a>
      {note && (
        <Banner
          tone={note.ok ? 'success' : 'error'}
          title={note.text}
          onDismiss={() => setNote(null)}
        />
      )}
      <section className={box} aria-labelledby="branding-licence">
        <h3 id="branding-licence" className="text-sm font-semibold">
          1. {t.licence.title}
        </h3>
        {licence ? (
          <>
            <p className="flex items-start gap-2 text-sm">
              <Award
                className={`mt-0.5 h-4 w-4 shrink-0 ${counts ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-600 dark:text-slate-400'}`}
                aria-hidden
              />
              <span>
                {t.licence.holder} <span className="font-medium">{licence.holder}</span>
                {' · '}
                {t.licence.until} {day(licence.until)}
                {' · '}
                <span className="font-medium">{t.licence.state[licence.state]}</span>
              </span>
            </p>
            {licence.state === 'soon' && (
              <p className="text-sm font-medium text-amber-700 dark:text-amber-400">
                {t.licence.left(daysLeft(licence.until, localDay()))}
              </p>
            )}
            {licence.state === 'ended' && <p className="text-sm">{t.licence.ended}</p>}
          </>
        ) : (
          <p className="text-sm">{t.licence.none}</p>
        )}
        <input
          ref={licenceFile}
          type="file"
          accept=".json,application/json"
          className="hidden"
          onChange={(e) => {
            void loadLicence(e.target.files?.[0]);
            e.target.value = '';
          }}
        />
        <span className="flex flex-wrap gap-2">
          <Button
            variant={counts ? 'secondary' : 'primary'}
            icon={<Upload className="h-4 w-4" aria-hidden />}
            disabled={busy}
            onClick={() => licenceFile.current?.click()}
          >
            {licence ? t.licence.replace : t.licence.load}
          </Button>
          {licence && (
            <Button
              variant="danger"
              icon={<Trash2 className="h-4 w-4" aria-hidden />}
              disabled={busy}
              onClick={() =>
                window.confirm(t.licence.removeConfirm) &&
                void run(removeLicence, t.licence.removed)
              }
            >
              {t.licence.remove}
            </Button>
          )}
        </span>
        <p className="text-xs text-slate-600 dark:text-slate-400">{t.licence.checked}</p>
      </section>

      <section className={box} aria-labelledby="branding-look">
        <h3 id="branding-look" className="text-sm font-semibold">
          2. {t.look.title}
          {!counts && (
            <span className="font-normal text-slate-600 dark:text-slate-400">
              {' '}
              · {t.look.locked}
            </span>
          )}
        </h3>
        {counts && (
          <>
            <div className="flex flex-col gap-2">
              <p className="text-sm font-medium">{t.look.logo}</p>
              <input
                ref={logoFile}
                type="file"
                accept="image/png,image/jpeg,image/svg+xml"
                className="hidden"
                onChange={(e) => {
                  loadLogo(e.target.files?.[0]);
                  e.target.value = '';
                }}
              />
              {!brand.logo && <p className="text-sm">{t.look.noLogo}</p>}
              <span className="flex flex-wrap gap-2">
                <Button
                  variant={brand.logo ? 'secondary' : 'primary'}
                  icon={<ImagePlus className="h-4 w-4" aria-hidden />}
                  disabled={busy}
                  onClick={() => logoFile.current?.click()}
                >
                  {brand.logo ? t.look.other : t.look.choose}
                </Button>
                {brand.logo && (
                  <Button
                    variant="danger"
                    icon={<Trash2 className="h-4 w-4" aria-hidden />}
                    disabled={busy}
                    onClick={() => void run(() => saveBranding({ logo: null }), t.look.saved)}
                  >
                    {t.look.removeLogo}
                  </Button>
                )}
              </span>
              <p className="text-xs text-slate-600 dark:text-slate-400">{t.look.logoHint}</p>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!bad)
                  void run(() => saveBranding({ color: shown }), t.look.saved).then(() =>
                    setTyped(null),
                  );
              }}
            >
              <Field label={t.look.color} hint={bad ? t.look.colorBad : t.look.colorHint}>
                {(id, describedBy) => (
                  <span className="flex flex-wrap items-center gap-2">
                    <input
                      type="color"
                      aria-label={t.look.color}
                      value={shown || '#111111'}
                      onChange={(e) => setTyped(e.target.value)}
                      className="h-9 w-12 cursor-pointer rounded-sm border border-slate-300 bg-white p-0.5 dark:border-slate-700 dark:bg-slate-950"
                    />
                    <input
                      id={id}
                      aria-describedby={describedBy}
                      aria-invalid={bad || undefined}
                      value={color}
                      maxLength={7}
                      spellCheck={false}
                      autoComplete="off"
                      onChange={(e) => setTyped(e.target.value.trim())}
                      className={`${inputClass} max-w-32 font-mono`}
                    />
                    <Button type="submit" disabled={busy || bad || shown === brand.color}>
                      {t.look.saveColor}
                    </Button>
                  </span>
                )}
              </Field>
            </form>
            {shown && !inkOf(shown) && <p className="text-sm">{t.look.pale}</p>}
            <Toggle
              label={t.look.credit}
              description={t.look.creditHint}
              checked={brand.credit}
              onChange={(credit) => void run(() => saveBranding({ credit }), t.look.saved)}
            />
            <div className="flex flex-col gap-2">
              <p className="text-sm font-medium">{t.look.preview}</p>
              {/* On paper, whatever the theme. */}
              <div className="max-w-md rounded-sm border border-slate-300 bg-[#ffffff] p-5 text-[#111111]">
                {brand.logo && (
                  <img
                    src={`data:image/png;base64,${brand.logo.png}`}
                    alt={t.look.logo}
                    className="mb-3 max-h-[22mm] max-w-[60mm]"
                  />
                )}
                <p className="text-xl font-semibold" style={{ color: inkOf(shown) || undefined }}>
                  {t.look.sampleTitle}
                </p>
                <p
                  className="mt-3 border-b pb-1 font-semibold"
                  style={{ color: inkOf(shown) || undefined, borderColor: shown || '#c8c8c2' }}
                >
                  {t.look.sampleText}
                </p>
              </div>
              <a href={toHash({ view: 'docs' })} className={`w-fit ${link}`}>
                {t.look.see}
                <ArrowRight className="h-4 w-4" aria-hidden />
              </a>
            </div>
          </>
        )}
      </section>
    </FormSection>
  );
}
