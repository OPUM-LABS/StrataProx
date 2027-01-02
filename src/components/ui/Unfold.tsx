// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { flushSync } from 'react-dom';
import { useLayoutEffect, useRef, useState, type HTMLAttributes } from 'react';
import { fold } from '../../lib/foldMotion.ts';

interface UnfoldProps extends HTMLAttributes<HTMLElement> {
  /** In a list. */
  as?: 'div' | 'li';
  open: boolean;
  /** It stays in the page while it is closed, so that links and findings get to what is in it. */
  keep?: boolean;
}

/** What a button opens below itself: it folds open and closed in a moment (lib/foldMotion.ts). */
export function Unfold({ open, keep = false, as = 'div', children, ...rest }: UnfoldProps) {
  const box = useRef<HTMLElement | null>(null);
  /** Still there while it folds closed. */
  const [there, setThere] = useState(open);
  if (open && !there) setThere(true);
  const was = useRef(open);
  useLayoutEffect(() => {
    if (was.current === open) return;
    was.current = open;
    if (!box.current) return;
    let here = true;
    // Hidden before the motion lets go of it; React would else take its time.
    const close = () => (here ? setThere(false) : flushSync(() => setThere(false)));
    fold(box.current, open, () => !open && close());
    here = false;
  }, [open]);
  if (!there && !keep) return null;
  const Tag = as;
  return (
    <Tag
      {...rest}
      ref={(el: HTMLElement | null) => {
        box.current = el;
      }}
      hidden={!there}
      inert={!open}
    >
      {children}
    </Tag>
  );
}
