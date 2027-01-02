// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

/**
 * The logo of StrataProx: stacked layers that form an eye around four tiles. The layers are the
 * stacks an infrastructure is made of, the tiles its many options, and the eye sees them all at a
 * glance. Below about 24 pixels the tiles run together, so the small one has a plain centre. Every
 * file with the logo is made of this (tests/logo.test.ts). Pure.
 */

const LAYERS = [
  '16,3.6 30,11.6 30,15.4 16,7.4 2,15.4 2,11.6',
  '16,28.4 30,20.4 30,16.6 16,24.6 2,16.6 2,20.4',
];
const TILES = [
  '16,9.7 20.9,12.55 16,15.4 11.1,12.55',
  '21.95,13.15 26.85,16 21.95,18.85 17.05,16',
  '10.05,13.15 14.95,16 10.05,18.85 5.15,16',
  '16,16.6 20.9,19.45 16,22.3 11.1,19.45',
];
const CENTRE = ['16,10.2 26,16 16,21.8 6,16'];

/** The polygons of the layers and of the centre, in a square of 32. */
export const logoShapes = (small: boolean) => ({ layers: LAYERS, centre: small ? CENTRE : TILES });

export interface LogoColors {
  layers: string;
  centre: string;
}
/** On white paper, and on a dark ground. */
export const LOGO_ON_LIGHT: LogoColors = { layers: '#2d3a4b', centre: '#d96500' };
export const LOGO_ON_DARK: LogoColors = { layers: '#c9d2de', centre: '#f58a29' };

const draw = (points: readonly string[], paint: string) =>
  points.map((p) => `<polygon ${paint} points="${p}"/>`).join('');
const inside = (small: boolean, c: LogoColors) => {
  const { layers, centre } = logoShapes(small);
  return draw(layers, `fill="${c.layers}"`) + draw(centre, `fill="${c.centre}"`);
};
const SVG = '<svg xmlns="http://www.w3.org/2000/svg"';

/** For one ground. */
export const logoSvg = (c: LogoColors, small = false): string =>
  `${SVG} viewBox="0 0 32 32">${inside(small, c)}</svg>\n`;

/** The small one for the tab of the browser, which can be light or dark. */
export function tabIcon(): string {
  const { layers, centre } = logoShapes(true);
  const [l, d] = [LOGO_ON_LIGHT, LOGO_ON_DARK];
  const style = `<style>.l{fill:${l.layers}}.c{fill:${l.centre}}@media(prefers-color-scheme:dark){.l{fill:${d.layers}}.c{fill:${d.centre}}}</style>`;
  return `${SVG} viewBox="0 0 32 32">${style}${draw(layers, 'class="l"')}${draw(centre, 'class="c"')}</svg>\n`;
}

/** As an installed app: on a ground of its own, with room for a mask of any form. */
export const appIcon = (round: boolean): string =>
  `${SVG} viewBox="0 0 512 512"><rect width="512" height="512"${round ? ' rx="104"' : ''} fill="#1e2835"/>` +
  `<g transform="translate(${round ? '64 64) scale(12' : '96 96) scale(10'})">${inside(false, LOGO_ON_DARK)}</g></svg>\n`;

/** The files under `public/`. */
export const LOGO_FILES: Record<string, () => string> = {
  'favicon.svg': tabIcon,
  'logo.svg': () => logoSvg(LOGO_ON_LIGHT),
  'logo-dark.svg': () => logoSvg(LOGO_ON_DARK),
  'app.svg': () => appIcon(true),
  'icon.svg': () => appIcon(false),
};
