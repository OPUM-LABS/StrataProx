// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { LicenceState } from '../../lib/licence.ts';

/** English texts — namespace "branding" (components/access/BrandingPanel.tsx). */
export const branding = {
  title: 'Your logo on the documents',
  intro:
    'Every function of StrataProx is free and stays free. The documents carry the small mark of StrataProx at their end. With a licence they carry your own logo and colour instead. That pays for the further development.',
  how: 'How to get a licence',
  licence: {
    title: 'Licence',
    none: 'No licence yet. Load the file you got.',
    load: 'Load the licence file',
    replace: 'Load another file',
    remove: 'Remove the licence',
    removeConfirm:
      'Remove the licence? New documents then carry the mark of StrataProx again. Your logo and colour are kept.',
    holder: 'For',
    until: 'Until',
    state: {
      early: 'not valid yet',
      valid: 'valid',
      soon: 'ends soon',
      ended: 'expired',
    } satisfies Record<LicenceState, string>,
    left: (days: number) =>
      days === 0 ? 'It ends today.' : days === 1 ? 'It ends in 1 day.' : `It ends in ${days} days.`,
    ended:
      'New documents carry the mark of StrataProx again. Your logo and colour are kept, and documents you have made stay as they are.',
    checked: 'StrataProx checks the file itself and asks nobody on the internet.',
    added: (holder: string) => `The licence for ${holder} is valid.`,
    removed: 'The licence is removed.',
  },
  look: {
    title: 'Logo and colour',
    locked: 'First the licence',
    logo: 'Logo',
    logoHint:
      'PNG, JPG or SVG. It stands at the top of the first page, at most 6 cm wide. The emergency sheet stays without one.',
    choose: 'Choose a picture',
    other: 'Choose another one',
    noLogo: 'No logo yet.',
    removeLogo: 'Remove the logo',
    color: 'Colour',
    colorHint: 'For titles and lines, such as #1d4f91. Empty = black and grey.',
    colorBad: 'A # and six digits or letters from a to f, such as #1d4f91.',
    pale: 'Too pale to read on paper: only the lines get this colour, the titles stay black.',
    saveColor: 'Save the colour',
    credit: 'Say “Created with StrataProx”',
    creditHint:
      'One small line at the end. It helps others to find StrataProx. The note on the warranty stays until somebody has checked and approved the plan.',
    preview: 'How it looks',
    sampleTitle: 'Technical design',
    sampleText: 'Virtual machines and containers',
    saved: 'Saved. It counts for every document from now on.',
    see: 'See it on a document',
  },
  /** On the page “Documentation”, for administrators. */
  docs: {
    offer: 'Your own logo at the top instead',
    soon: (days: number) =>
      `The licence for your logo ends ${days === 0 ? 'today' : days === 1 ? 'in 1 day' : `in ${days} days`}.`,
    ended: 'The licence for your logo has expired, so the documents carry the mark of StrataProx.',
    open: 'To the settings',
  },
};
