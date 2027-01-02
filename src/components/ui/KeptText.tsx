// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { inputClass } from './Field.tsx';

const PAUSE_MS = 500;

/**
 * A free text that is kept while somebody types it, not only when they leave the field: the telephone
 * rings in the middle of it, and a reload took it away (round 32).
 */
export function KeptText({
  value,
  onSave,
  rows,
  className = inputClass,
  ...rest
}: {
  value: string;
  onSave: (text: string) => void;
  /** So many lines; left out = one. */
  rows?: number;
  maxLength: number;
  id?: string;
  className?: string;
}) {
  const [draft, setDraft] = useState(value);
  const [known, setKnown] = useState(value);
  if (known !== value) {
    setKnown(value);
    // What comes from elsewhere is shown; what this field has just saved is there already.
    if (draft.trim() !== value.trim()) setDraft(value);
  }
  const timer = useRef(0);
  const save = useEffectEvent(() => {
    window.clearTimeout(timer.current);
    if (draft.trim() !== value.trim()) onSave(draft.trim());
  });
  useEffect(() => {
    timer.current = window.setTimeout(save, PAUSE_MS);
    return () => window.clearTimeout(timer.current);
  }, [draft]);
  useEffect(() => {
    const leave = () => save();
    window.addEventListener('pagehide', leave);
    return () => {
      window.removeEventListener('pagehide', leave);
      leave();
    };
  }, []);
  const props = {
    ...rest,
    className,
    value: draft,
    onChange: (e: { target: { value: string } }) => setDraft(e.target.value),
    onBlur: () => {
      if (draft.trim() !== value.trim()) onSave(draft.trim());
    },
  };
  return rows ? <textarea rows={rows} {...props} /> : <input {...props} />;
}
