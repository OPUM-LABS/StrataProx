import { createHash } from 'node:crypto';
import { service as de } from '../src/i18n/de/service.ts';
import { service as en } from '../src/i18n/en/service.ts';
import type { Locale } from '../src/i18n/types.ts';
import { PASSWORD_MIN, type LoginError } from './login.ts';
import { qrSvg } from './qr.ts';
import { otpauthUri } from './totp.ts';

/** The pages before the login. Plain forms without a script, so nothing can run in them. */

const TEXTS: Record<Locale, typeof en> = { en, de: de as typeof en };

const STYLE = `:root{color-scheme:light dark}
*{box-sizing:border-box}
body{margin:0;min-height:100vh;display:grid;place-items:center;padding:24px;background:light-dark(#f8f8f6,#0d0d0f);color:light-dark(#111,#f4f4f5);font:15px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif}
main{width:100%;max-width:400px;padding:24px;border:1px solid light-dark(#d4d4d8,#26262b);border-radius:4px;background:light-dark(#fff,#141417)}
h1{margin:0 0 4px;font-size:20px}
h2{margin:0 0 16px;font-size:15px;font-weight:500}
p{margin:0 0 16px}
small{display:block;margin-top:20px;color:light-dark(#52525b,#a1a1aa)}
label{display:block;margin-bottom:14px;font-weight:500}
input{display:block;width:100%;margin-top:4px;padding:8px 10px;border:1px solid light-dark(#71717a,#71717a);border-radius:3px;background:light-dark(#fff,#0d0d0f);color:inherit;font:inherit}
.code{font-family:ui-monospace,Menlo,Consolas,monospace;overflow-wrap:anywhere}
button{width:100%;padding:9px;border:0;border-radius:3px;background:#a04e00;color:#fff;font:inherit;font-weight:600;cursor:pointer}
:focus-visible{outline:2px solid #e57000;outline-offset:2px}
.error{padding:8px 10px;border:1px solid #dc2626;border-radius:3px;background:light-dark(#fef2f2,#3b1113)}
svg{display:block;margin:0 auto 16px}
nav{margin-top:20px;font-size:13px}
a{color:inherit}`;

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
  fixed = false,
): string {
  const e = TEXTS[locale].errors;
  const message =
    error &&
    (error.error === 'locked'
      ? e.locked(error.minutes)
      : error.error === 'short'
        ? e.short(PASSWORD_MIN)
        : e[error.error]);
  const other = locale === 'de' ? 'en' : 'de';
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
<h1>StrataProx</h1>
<h2>${title}</h2>
${message ? `<p class="error" role="alert">${escapeHtml(message)}</p>` : ''}
${body}
${fixed ? '' : `<nav><a href="?lang=${other}" lang="${other}">${other === 'de' ? 'Deutsch' : 'English'}</a></nav>`}
</main>
</body>
</html>
`;
}

const form = (locale: Locale, action: string, fields: string, button: string) =>
  `<form method="post" action="${action}?lang=${locale}">\n${fields}\n<button>${button}</button>\n</form>`;

const codeField = (label: string, focus = false) =>
  `<label>${label}<input name="code" class="code" inputmode="numeric" autocomplete="one-time-code" maxlength="7" required${focus ? ' autofocus' : ''}></label>`;

export function loginPage(locale: Locale, error?: LoginError): string {
  const t = TEXTS[locale].page;
  const fields = `<input type="hidden" name="username" value="admin" autocomplete="username">
<label>${t.password}<input name="password" type="password" autocomplete="current-password" required autofocus></label>
${codeField(t.code)}`;
  return frame(
    locale,
    t.login,
    `${form(locale, '/login', fields, t.login)}\n<small>${t.lost}</small>`,
    error,
  );
}

export function setupPage(locale: Locale, error?: LoginError): string {
  const t = TEXTS[locale].page;
  const fields = `<label>${t.setupCode}<input name="setup" class="code" autocomplete="off" required autofocus></label>
<label>${t.newPassword(PASSWORD_MIN)}<input name="password" type="password" autocomplete="new-password" minlength="${PASSWORD_MIN}" required></label>
<label>${t.repeat}<input name="repeat" type="password" autocomplete="new-password" required></label>`;
  return frame(
    locale,
    t.setup,
    `<p>${t.setupIntro}</p>\n${form(locale, '/setup', fields, t.next)}`,
    error,
  );
}

export function secondFactorPage(
  locale: Locale,
  pending: string,
  secret: string,
  host: string,
  error?: LoginError,
): string {
  const t = TEXTS[locale].page;
  const key = (secret.match(/.{4}/g) ?? []).join(' ');
  const fields = `<input type="hidden" name="pending" value="${escapeHtml(pending)}">
${codeField(t.code, true)}`;
  return frame(
    locale,
    t.second,
    `<p>${t.secondIntro}</p>
${qrSvg(otpauthUri(secret, host), t.qr)}
<p>${t.key}: <span class="code">${key}</span></p>
${form(locale, '/setup/code', fields, t.finish)}`,
    error,
    true,
  );
}
