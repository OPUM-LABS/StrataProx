// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useRef, type FocusEvent, type MouseEvent, type RefObject, type SyntheticEvent } from 'react'; // prettier-ignore
import { useT } from '../../i18n/index.ts';

type Text = HTMLInputElement | HTMLTextAreaElement;
const TEXT = 'textarea, input:not([type="radio"], [type="checkbox"], [type="file"])';

/**
 * For a `<dialog>`: a click beside it closes it, as Escape does. Something typed in it that would
 * be lost is asked about first. Its own buttons close it without a question.
 */
export function useDismiss(dialog: RefObject<HTMLDialogElement | null>) {
  const ask = useT().common.discardTyped;
  /** What stood in each field when somebody first went into it. */
  const before = useRef(new Map<Text, string>());
  const pressed = useRef(false);
  const mayClose = () =>
    ![...before.current].some(([el, text]) => el.isConnected && el.value !== text) ||
    window.confirm(ask);
  return {
    onFocus: (e: FocusEvent<HTMLDialogElement>) => {
      const el = e.target as Element;
      if (el.matches(TEXT) && !before.current.has(el as Text))
        before.current.set(el as Text, (el as Text).value);
    },
    // Not when text was marked from the inside out: then the press began in it.
    onPointerDown: (e: MouseEvent<HTMLDialogElement>) => {
      // The first click beside a card in the dialog closes only that card.
      pressed.current =
        e.target === dialog.current && !dialog.current.querySelector('[data-floating]');
    },
    onClick: (e: MouseEvent<HTMLDialogElement>) => {
      if (pressed.current && e.target === dialog.current && mayClose()) dialog.current.close();
      pressed.current = false;
    },
    onCancel: (e: SyntheticEvent<HTMLDialogElement>) => {
      // A file chooser that is cancelled says so too.
      if (e.target === dialog.current && !mayClose()) e.preventDefault();
    },
  };
}
