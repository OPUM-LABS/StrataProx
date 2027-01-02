// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { createHash } from 'node:crypto';
import { service as de } from '../src/i18n/de/service.ts';
import { service as en } from '../src/i18n/en/service.ts';
import type { Locale } from '../src/i18n/types.ts';
import { PASSWORD_MIN, type LoginError } from './login.ts';
import { qrSvg } from './qr.ts';
import { otpauthUri } from './totp.ts';
import { logoShapes } from '../src/lib/logo.ts';

/**
 * The pages before the login. Plain forms without a script, so nothing can run in them. No form
 * names its address: the browser then sends it to the page it is on and keeps the part behind
 * `#`, so the login leads to where someone wanted to go.
 */

const TEXTS: Record<Locale, typeof en> = { en, de: de as typeof en };

const STYLE = `:root{color-scheme:light dark}
*{box-sizing:border-box}
body{margin:0;min-height:100vh;display:grid;place-items:center;padding:24px;background:light-dark(#edf0f4,#10161f);color:light-dark(#141b24,#e2e8f0);font:15px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif}
main{width:100%;max-width:400px;padding:24px;border:1px solid light-dark(#aab6c4,#475870);border-radius:4px;background:light-dark(#fff,#1e2835)}
h1{margin:0 0 4px;font-size:20px}
h2{margin:0 0 16px;font-size:15px;font-weight:500}
p{margin:0 0 16px}
small{display:block;margin-top:20px;color:light-dark(#42505f,#b3bfce)}
label{display:block;margin-bottom:14px;font-weight:500}
input{display:block;width:100%;margin-top:4px;padding:8px 10px;border:1px solid light-dark(#5b6878,#8493a8);border-radius:3px;background:light-dark(#fff,#10161f);color:inherit;font:inherit}
.code{font-family:ui-monospace,Menlo,Consolas,monospace;overflow-wrap:anywhere}
button{width:100%;padding:9px;border:0;border-radius:3px;background:#a04e00;color:#fff;font:inherit;font-weight:600;cursor:pointer}
:focus-visible{outline:2px solid #e57000;outline-offset:2px}
.error{padding:8px 10px;border:1px solid #dc2626;border-radius:3px;background:light-dark(#fef2f2,#3b1113)}
svg{display:block;margin:0 auto 16px}
.lang{margin-top:20px}
.lang button{width:auto;padding:0;background:none;color:inherit;font-size:13px;font-weight:400;text-decoration:underline}
.open{display:block;margin:0 0 16px;padding:9px;border:1px solid light-dark(#5b6878,#8493a8);border-radius:3px;color:inherit;font-weight:600;text-align:center;text-decoration:none}
@media (hover:hover) and (pointer:fine){.open{display:none}}
header{display:flex;align-items:center;gap:10px;margin-bottom:16px}
header svg{width:32px;height:32px;margin:0}
header h1,header h2{margin:0}
.steps{display:flex;gap:6px;margin:0 0 20px;padding:0;list-style:none;font-size:13px;color:light-dark(#42505f,#b3bfce)}
.steps li{flex:1;padding-top:6px;border-top:3px solid light-dark(#aab6c4,#475870)}
.steps .done{border-color:light-dark(#059669,#10b981)}
.steps [aria-current]{border-color:#e57000;color:inherit;font-weight:600}
.command{display:block;margin:4px 0 12px;padding:8px 10px;border-radius:3px;background:light-dark(#edf0f4,#10161f);font-size:13px;user-select:all}
.hint{margin:-8px 0 14px;font-size:13px;color:light-dark(#42505f,#b3bfce)}
form+.hint{margin-top:14px}
.where{font-size:13px;color:light-dark(#42505f,#b3bfce)}
details{margin-top:20px;font-size:13px}
summary{cursor:pointer}
details p{margin:8px 0}
.instead{margin:0 0 14px}
.instead label{margin:8px 0 0;font-size:15px}
.layers{fill:light-dark(#2d3a4b,#c9d2de)}
.centre{fill:light-dark(#d96500,#f58a29)}
.hidden{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}`;

const SHAPES = logoShapes(false);
const polygons = (points: readonly string[]) =>
  points.map((p) => `<polygon points="${p}"/>`).join('');
const LOGO = `<svg viewBox="0 0 32 32" aria-hidden="true"><g class="layers">${polygons(SHAPES.layers)}</g><g class="centre">${polygons(SHAPES.centre)}</g></svg>`;

/** Nothing but this style and the forms. */
export const PAGE_CSP = `default-src 'none'; style-src 'sha256-${createHash('sha256').update(STYLE).digest('base64')}'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'`;

export const escapeHtml = (text: string) =>
  text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** `fixed`: a page that came from a form and cannot be opened again in the other language. */
function frame(
  locale: Locale,
  title: string,
  body: string,
  error?: LoginError,
  { fixed = false, step, joins = false }: { fixed?: boolean; step?: number; joins?: boolean } = {},
): string {
  const { errors: e, page: t } = TEXTS[locale];
  const message =
    error &&
    (error.error === 'locked'
      ? e.locked(error.minutes)
      : error.error === 'short'
        ? e.short(PASSWORD_MIN)
        : error.error === 'expired' && joins
          ? t.joinExpired
          : e[error.error]);
  const other = locale === 'de' ? 'en' : 'de';
  const steps =
    step === undefined
      ? ''
      : `<ol class="steps">${(joins ? t.joinSteps : t.steps)
          .map((name, i) =>
            i < step
              ? `<li class="done">${name}<span class="hidden">, ${t.done}</span></li>`
              : `<li${i === step ? ' aria-current="step"' : ''}>${name}</li>`,
          )
          .join('')}</ol>`;
  return `<!doctype html>
<html lang="${locale}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title} – StrataProx</title>
<style>${STYLE}</style>
</head>
<body>
<main>
<header>${LOGO}<div><h1>StrataProx</h1><h2>${title}</h2></div></header>
${steps}
${message ? `<p class="error" role="alert">${escapeHtml(message)}</p>` : ''}
${body}
${fixed ? '' : `<form class="lang"><button name="lang" value="${other}" lang="${other}">${other === 'de' ? 'Deutsch' : 'English'}</button></form>`}
</main>
</body>
</html>
`;
}

const form = (fields: string, button: string) =>
  `<form method="post">\n${fields}\n<button>${button}</button>\n</form>`;

const codeField = (label: string, { focus = false, required = true } = {}) =>
  `<label>${label}<input name="code" class="code" inputmode="numeric" autocomplete="one-time-code" maxlength="7"${required ? ' required' : ''}${focus ? ' autofocus' : ''}></label>`;

const hidden = (name: string, value: string) =>
  `<input type="hidden" name="${name}" value="${escapeHtml(value)}">`;
/** Asked for when more than one can sign in; empty stands for the first account, as `hint` says. */
const nameField = (label: string, hint = '') =>
  `<label>${label}<input name="username" autocomplete="username" autocapitalize="none" spellcheck="false" maxlength="40"${hint ? ' aria-describedby="name-hint"' : ' required'} autofocus></label>${hint && `<p id="name-hint" class="hint">${hint}</p>`}`;
/** So that a password manager keeps the password under a name. */
const USER = '<input type="hidden" name="username" value="admin" autocomplete="username">';

/** A command of the service, in its container and with Docker. */
const commands = (locale: Locale, command: 'setup-code' | 'reset-login') => {
  const t = TEXTS[locale].page;
  return `<span class="where">${t.inContainer}</span><code class="code command">strataprox ${command}</code>
<span class="where">${t.withDocker}</span><code class="code command">docker compose exec strataprox node strataprox.mjs ${command}</code>`;
};

export function loginPage(
  locale: Locale,
  several = false,
  error?: LoginError,
  /** Somebody was invited, maybe the first one: they need the way in before anybody has joined. */
  waiting = several,
): string {
  const t = TEXTS[locale].page;
  const fields = `${several ? nameField(t.name, t.nameFirst) : USER}
<label>${t.password}<input name="password" type="password" autocomplete="current-password" required${several ? '' : ' autofocus'}></label>
${codeField(t.code, { required: false })}
<details class="instead"><summary>${t.noCode}</summary><label>${t.recovery}<input name="recovery" class="code" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="24"></label></details>`;
  return frame(
    locale,
    t.login,
    `${form(fields, t.login)}
${several || waiting ? `<p><a href="/join">${t.invited}</a></p>\n` : ''}<details><summary>${t.lost}</summary>${several ? `<p>${t.lostInvited}</p>` : ''}<p>${t.lostText}</p>${commands(locale, 'reset-login')}</details>`,
    error,
  );
}

/** What a form of the setup is about, as it is sent. */
export type SetupStep = 'code' | 'password' | 'factor';

/** First: who sets it up must have access to where it runs. */
export function setupPage(locale: Locale, error?: LoginError): string {
  const t = TEXTS[locale].page;
  const fields = `${hidden('step', 'code' satisfies SetupStep)}
<label>${t.setupCode}<input name="setup" class="code" autocomplete="off" autocapitalize="characters" spellcheck="false" required autofocus></label>`;
  return frame(
    locale,
    t.setup,
    `<p>${t.setupIntro}</p>
${commands(locale, 'setup-code')}
${form(fields, t.next)}
<p class="hint">${t.hadBackup}</p>`,
    error,
    { step: 0 },
  );
}

/** First for someone who was invited: their name and the code they got. */
export function joinPage(locale: Locale, error?: LoginError): string {
  const t = TEXTS[locale].page;
  const fields = `${hidden('step', 'code' satisfies SetupStep)}
${nameField(t.name)}
<label>${t.invitation}<input name="setup" class="code" autocomplete="off" autocapitalize="characters" spellcheck="false" required></label>`;
  return frame(
    locale,
    t.join,
    `<p>${t.joinIntro}</p>\n${form(fields, t.next)}\n<p><a href="/login">${t.joined}</a></p>`,
    error,
    {
      step: 0,
      joins: true,
    },
  );
}

export function passwordPage(
  locale: Locale,
  pending: string,
  joins = false,
  error?: LoginError,
): string {
  const t = TEXTS[locale].page;
  const fields = `${hidden('step', 'password' satisfies SetupStep)}
${hidden('pending', pending)}
${joins ? '' : USER}
<label>${t.newPassword(PASSWORD_MIN)}<input name="password" type="password" autocomplete="new-password" minlength="${PASSWORD_MIN}" required autofocus></label>
<label>${t.repeat}<input name="repeat" type="password" autocomplete="new-password" required></label>`;
  const intro = joins ? t.joinPassword : t.passwordIntro;
  return frame(
    locale,
    joins ? t.join : t.setup,
    `<p>${intro}</p>\n${form(fields, t.next)}`,
    error,
    { fixed: true, step: 1, joins },
  );
}

export function secondFactorPage(
  locale: Locale,
  pending: string,
  secret: string,
  host: string,
  { joins = false, error }: { joins?: boolean; error?: LoginError } = {},
): string {
  const t = TEXTS[locale].page;
  const key = (secret.match(/.{4}/g) ?? []).join(' ');
  const uri = otpauthUri(secret, host);
  const fields = `${hidden('step', 'factor' satisfies SetupStep)}
${hidden('pending', pending)}
${codeField(t.code, { focus: true })}`;
  return frame(
    locale,
    joins ? t.join : t.setup,
    `<p>${t.secondIntro}</p>
${qrSvg(uri, t.qr)}
<a class="open" href="${escapeHtml(uri)}">${t.openApp}</a>
<p>${t.key}: <span class="code">${key}</span></p>
${form(fields, t.finish)}`,
    error,
    { fixed: true, step: 2, joins },
  );
}
